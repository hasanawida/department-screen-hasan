// מה מותר למי שנכנס בקישור אישי (בלי סיסמה): דיאטנית, פיזיותרפיה, מפעיל/ה, מדריכת תעסוקה במחלקה.
//
// עמודי הקישור האישי לא ניגשים יותר ישירות למסד עם המפתח הציבורי. הבקשות שלהם עוברות דרך השרת
// (‎/api/link/…‎), שבודק את הקישור ואת הבקשה לפי הרשימה כאן, ורק אז מעביר אותה למסד עם מפתח השרת.
// כך המפתח הציבורי (שנמצא בכל דפדפן) לא פותח את המידע האישי, ואת הכתיבה למסד.
//
// הקובץ "טהור" (בלי גישה למסד ובלי Next) — כדי שאפשר יהיה לבדוק אותו לבד.

type LinkWho =
  | { kind: "dietitian" }
  | { kind: "physio" }
  | { kind: "instructor"; name: string }
  | { kind: "department"; departmentId: string; name: string };
/** homeId — בית האבות של הקישור: כל מה שהקישור קורא וכותב הוא של הבית הזה בלבד */
export type LinkPrincipal = LinkWho & { homeId: string | null };
export type LinkKind = LinkWho["kind"];

type Method = "GET" | "POST" | "PATCH" | "DELETE";

export type TablePolicy = {
  /** GET כולל גם HEAD */
  methods: readonly Method[];
  /** העמודות שמותר לקרוא, לסנן ולמיין לפיהן ולכתוב. "*" — כל העמודות של הטבלה */
  columns: "*" | readonly string[];
  /** טבלאות מקושרות שמותר לצרף בבחירה (select), והעמודות שמותר לקחת מהן */
  embeds?: Readonly<Record<string, readonly string[]>>;
  /** קישור של מחלקה: רק השורות של המחלקה (מסנן שנוסף לכל בקשה, ובדיקה של כל שורה שנכתבת) */
  scopeColumn?: string;
};

/** מה שעמודי הקישור צריכים לדעת על מחלקה (בלי הקישורים הסודיים שלה) */
const DEPARTMENT_COLUMNS = ["id", "name", "code", "color"] as const;
/** דיירים — בלי טלפון */
const RESIDENT_COLUMNS = ["id", "name", "room_number", "department_id", "personal_activity", "group_activity", "leisure_activity", "is_active"] as const;

const portal = (scope: boolean): Record<string, TablePolicy> => ({
  activities: { methods: ["GET"], columns: "*", ...(scope ? { scopeColumn: "department_id" } : {}) },
  departments: { methods: ["GET"], columns: DEPARTMENT_COLUMNS },
  residents: { methods: ["GET"], columns: RESIDENT_COLUMNS, embeds: { departments: ["name"] }, ...(scope ? { scopeColumn: "department_id" } : {}) },
  activity_participants: { methods: ["GET"], columns: ["activity_id", "resident_id"] },
  activity_attendance: { methods: ["GET", "POST", "DELETE"], columns: "*", ...(scope ? { scopeColumn: "department_id" } : {}) },
});

export const LINK_POLICIES: Record<LinkKind, Readonly<Record<string, TablePolicy>>> = {
  // עורכת את התפריט ואת התמונות של המנות (שנשמרות בהגדרות המסך של כל המחלקות)
  dietitian: {
    weekly_menus: { methods: ["GET", "POST", "PATCH", "DELETE"], columns: "*" },
    screen_settings: { methods: ["GET", "POST", "PATCH"], columns: "*" },
    departments: { methods: ["GET"], columns: DEPARTMENT_COLUMNS },
  },
  // לוח הפיזיותרפיה, ורשימת הדיירים לבחירה
  physio: {
    physio_appointments: { methods: ["GET", "POST", "PATCH", "DELETE"], columns: "*" },
    departments: { methods: ["GET"], columns: DEPARTMENT_COLUMNS },
    residents: { methods: ["GET"], columns: ["id", "name", "department_id", "is_active"] },
  },
  // סימון נוכחות
  instructor: portal(false),
  department: portal(true),
};

export type CheckResult =
  /** body — גוף הבקשה שיישלח (בכתיבה: עם הבית של הקישור). departments — מחלקות שעדכון מעביר אליהן שורות */
  | { ok: true; params: URLSearchParams; body?: string; departments: string[] }
  | { ok: false; status: number; message: string };

const IDENT = /^[a-z_][a-z0-9_]*$/;
const fail = (message: string, status = 403): CheckResult => ({ ok: false, status, message });

function columnAllowed(p: TablePolicy, c: string): boolean {
  return p.columns === "*" ? IDENT.test(c) : p.columns.includes(c);
}

/** פיצול לפי פסיקים ברמה העליונה (לא בתוך סוגריים או מרכאות). null — סוגריים לא מאוזנים */
export function splitTop(s: string): string[] | null {
  const out: string[] = [];
  let depth = 0, quoted = false, cur = "";
  for (const ch of s) {
    if (ch === '"') quoted = !quoted;
    if (!quoted) {
      if (ch === "(") depth++;
      if (ch === ")") { depth--; if (depth < 0) return null; }
      if (ch === "," && depth === 0) { out.push(cur); cur = ""; continue; }
    }
    cur += ch;
  }
  if (depth !== 0 || quoted) return null;
  out.push(cur);
  return out;
}

/** העמודה עצמה, בלי שם חלופי (alias:), בלי המרה (::text) ובלי נתיב JSON (->) */
function baseColumn(item: string): string {
  return item.replace(/^[A-Za-z_][A-Za-z0-9_]*:(?!:)/, "").replace(/::[A-Za-z0-9_ ]+$/, "").split(/->>?/)[0];
}

function checkSelect(p: TablePolicy, select: string): string | null {
  const items = splitTop(select);
  if (!items) return "בחירה לא תקינה";
  for (const raw of items) {
    const item = raw.trim();
    if (item === "" ) return "בחירה לא תקינה";
    if (item === "*") { if (p.columns !== "*") return "בחירה של כל העמודות לא מותרת כאן"; continue; }
    const open = item.indexOf("(");
    if (open >= 0) {
      // טבלה מקושרת: departments(name), או alias:departments!inner(name)
      if (!item.endsWith(")")) return "בחירה לא תקינה";
      const rel = item.slice(0, open).replace(/^[A-Za-z_][A-Za-z0-9_]*:(?!:)/, "").split("!")[0];
      const allowed = p.embeds?.[rel];
      if (!allowed) return `צירוף של ${rel} לא מותר`;
      const inner = splitTop(item.slice(open + 1, -1));
      if (!inner) return "בחירה לא תקינה";
      for (const sub of inner) {
        if (sub.includes("(")) return "בחירה לא תקינה";
        if (!allowed.includes(baseColumn(sub.trim()))) return `העמודה ${sub} לא מותרת`;
      }
      continue;
    }
    const col = baseColumn(item);
    if (!columnAllowed(p, col)) return `העמודה ${col} לא מותרת`;
  }
  return null;
}

const ORDER_ITEM = /^([a-z_][a-z0-9_]*)(?:->>?[A-Za-z0-9_]+)*(?:\.(?:asc|desc))?(?:\.(?:nullsfirst|nullslast))?$/;

/**
 * בודק בקשה של קישור אישי לטבלה. מחזיר את הפרמטרים שיישלחו למסד (עם הסינון לפי המחלקה, אם צריך),
 * או סירוב. body — גוף הבקשה (JSON) בכתיבה.
 */
export function checkLinkRequest(principal: LinkPrincipal, table: string, method: string, query: URLSearchParams, body?: string | null): CheckResult {
  const policy = LINK_POLICIES[principal.kind][table];
  if (!IDENT.test(table) || !policy) return fail("לקישור הזה אין גישה לנתונים האלה");
  const m = (method === "HEAD" ? "GET" : method) as Method;
  if (!policy.methods.includes(m)) return fail("לקישור הזה אין הרשאה לפעולה הזו");

  // בלי select המסד מחזיר את כל העמודות — כמו "*"
  if (!query.has("select")) {
    const err = checkSelect(policy, "*");
    if (err) return fail(err);
  }
  const params = new URLSearchParams();
  for (const [key, value] of Array.from(query.entries())) {
    if (key === "select") {
      const err = checkSelect(policy, value || "*");
      if (err) return fail(err);
    } else if (key === "order") {
      for (const item of value.split(",")) {
        const mm = ORDER_ITEM.exec(item.trim());
        if (!mm || !columnAllowed(policy, mm[1])) return fail("מיון לא מותר");
      }
    } else if (key === "limit" || key === "offset") {
      if (!/^\d{1,7}$/.test(value)) return fail("בקשה לא תקינה", 400);
    } else if (key === "on_conflict" || key === "columns") {
      for (const c of value.split(",")) if (!columnAllowed(policy, c.trim().replace(/^"|"$/g, ""))) return fail("עמודה לא מותרת");
    } else if (key === "or" || key === "and" || key === "not.or" || key === "not.and") {
      // תנאים מורכבים — רק בטבלאות שכל העמודות שלהן מותרות (וצירופים כבר נבדקו בבחירה)
      if (policy.columns !== "*") return fail("סינון לא מותר");
    } else {
      // סינון לפי עמודה (status=eq.x). סינון לפי טבלה מקושרת (rel.col) — לא מותר
      if (!columnAllowed(policy, key)) return fail("סינון לא מותר");
    }
    params.append(key, value);
  }

  if (principal.kind === "department" && policy.scopeColumn) {
    const scope = policy.scopeColumn;
    if (m === "POST" || m === "PATCH") {
      let rows: unknown;
      try { rows = JSON.parse(body || "null"); } catch { return fail("בקשה לא תקינה", 400); }
      const list = Array.isArray(rows) ? rows : [rows];
      if (!list.length || list.some(r => !r || typeof r !== "object" || (r as Record<string, unknown>)[scope] !== principal.departmentId)) {
        return fail("אפשר לשמור רק במחלקה של הקישור");
      }
    }
    if (m !== "POST") params.append(scope, "eq." + principal.departmentId);
  }

  // בית האבות של הקישור: קריאה, עדכון ומחיקה — רק השורות של הבית; שורה חדשה — נשמרת בבית
  let out = body ?? undefined;
  const departments: string[] = [];
  if (principal.homeId) {
    const home = principal.homeId;
    if (m === "POST" || m === "PATCH") {
      let rows: unknown;
      try { rows = JSON.parse(body || "null"); } catch { return fail("בקשה לא תקינה", 400); }
      const list = Array.isArray(rows) ? rows : [rows];
      if (!list.length || list.some(r => !r || typeof r !== "object" || Array.isArray(r))) return fail("בקשה לא תקינה", 400);
      for (const r of list as Record<string, unknown>[]) {
        if (r.home_id !== undefined && r.home_id !== null && r.home_id !== home) return fail("אפשר לשמור רק בבית האבות של הקישור");
        if (m === "POST") r.home_id = home;
        if (m === "PATCH" && typeof r.department_id === "string") departments.push(r.department_id);
      }
      if (m === "POST") {
        out = JSON.stringify(Array.isArray(rows) ? list : list[0]);
        // בהוספה של כמה שורות הספרייה שולחת את רשימת העמודות — גם הבית צריך להיות בה
        const cols = params.get("columns");
        if (cols !== null && !cols.split(",").some(c => c.trim().replace(/^"|"$/g, "") === "home_id")) params.set("columns", cols + ',"home_id"');
      }
    }
    if (m !== "POST") params.append("home_id", "eq." + home);
  }
  return { ok: true, params, body: out, departments };
}

/** העלאת תמונה מקישור אישי: רק הדיאטנית, רק לתיקיית התמונות של המנות, ורק קובץ תמונה */
export function uploadPathAllowed(principal: LinkPrincipal, objectPath: string): string | null {
  if (principal.kind !== "dietitian") return null;
  // בתיקייה של בית האבות של הקישור (homes/<הבית>/icons), או בתיקייה הישנה (icons)
  const m = /^department-media\/(?:homes\/([0-9a-f-]{36})\/)?icons\/([A-Za-z0-9_-]{1,100}\.(?:jpe?g|png|webp|gif|avif|bmp))$/i.exec(objectPath);
  if (!m) return null;
  if (m[1] && m[1] !== principal.homeId) return null;
  // הנתיב נשאר כמו שהדפדפן ביקש (הוא בונה ממנו את הכתובת של התמונה)
  return (m[1] ? `homes/${m[1]}/` : "") + "icons/" + m[2];
}
