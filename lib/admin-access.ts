// הרשאות של מנהלי המערכת: גישה מלאה, או רק לחלקים נבחרים — ואפשר גם רק למחלקות נבחרות.
// נשמר בחשבון של המנהל (app_metadata.admin_access). את זה רק השרת יכול לשנות, לא המשתמש עצמו.
// מנהל שלא הוגדרו לו הרשאות — גישה מלאה (כמו שהיה עד עכשיו).
// הקובץ משותף לשרת, לדפדפן ול-middleware, ולכן בלי ייבוא של שרת.

export type SectionKey =
  | "weekly" | "calendar" | "display" | "orientation" | "menu" | "physio"
  | "topics" | "icons" | "menu_icons"
  | "departments" | "residents" | "instructors" | "occupation"
  | "report_occupation" | "report_instructors" | "report_physio";

export type Section = {
  key: SectionKey;
  label: string;
  group: string;
  href: string;
  /** כתובות העמודים של החלק (כולל כל מה שמתחתיהן) */
  paths: string[];
  /** חלק שמחולק לפי מחלקות — כאן חלה ההגבלה למחלקות נבחרות */
  perDept?: boolean;
};

export const SECTION_GROUPS = ["מסכים", "תוכן", "אנשים ומחלקות", "נוכחות"] as const;

export const SECTIONS: Section[] = [
  { key: "weekly", label: "לוח שבועי", group: "מסכים", href: "/admin/weekly", paths: ["/admin/weekly", "/admin/activities"], perDept: true },
  { key: "calendar", label: "יומן", group: "מסכים", href: "/admin/calendar", paths: ["/admin/calendar"] },
  { key: "display", label: "מסכי מחלקות", group: "מסכים", href: "/admin/display", paths: ["/admin/display", "/admin/display-settings"], perDept: true },
  { key: "orientation", label: "מסכי התמצאות", group: "מסכים", href: "/admin/orientation", paths: ["/admin/orientation"], perDept: true },
  { key: "menu", label: "תפריט שבועי", group: "מסכים", href: "/admin/menu", paths: ["/admin/menu"] },
  { key: "physio", label: "פיזיותרפיה", group: "מסכים", href: "/admin/physio", paths: ["/admin/physio"] },
  { key: "topics", label: "תוכנית נושאים", group: "תוכן", href: "/admin/topics", paths: ["/admin/topics"] },
  { key: "icons", label: "אייקונים ותמונות", group: "תוכן", href: "/admin/icons", paths: ["/admin/icons"] },
  // רק החלק של המנות בעמוד האייקונים (למשל לדיאטנית). "אייקונים ותמונות" כולל גם אותו
  { key: "menu_icons", label: "תמונות המנות", group: "תוכן", href: "/admin/icons", paths: ["/admin/icons"] },
  { key: "departments", label: "מחלקות", group: "אנשים ומחלקות", href: "/admin/departments", paths: ["/admin/departments"], perDept: true },
  { key: "residents", label: "דיירים", group: "אנשים ומחלקות", href: "/admin/residents", paths: ["/admin/residents"], perDept: true },
  { key: "instructors", label: "מפעילים", group: "אנשים ומחלקות", href: "/admin/instructors", paths: ["/admin/instructors"] },
  { key: "occupation", label: "מדריכות תעסוקה", group: "אנשים ומחלקות", href: "/admin/occupation", paths: ["/admin/occupation"], perDept: true },
  { key: "report_occupation", label: "נוכחות תעסוקה", group: "נוכחות", href: "/admin/reports/occupation", paths: ["/admin/reports/occupation"], perDept: true },
  { key: "report_instructors", label: "נוכחות מפעילים", group: "נוכחות", href: "/admin/reports/instructors", paths: ["/admin/reports/instructors"], perDept: true },
  { key: "report_physio", label: "נוכחות פיזיותרפיה", group: "נוכחות", href: "/admin/reports/physio", paths: ["/admin/reports/physio"], perDept: true },
];

const SECTION_KEYS = new Set<string>(SECTIONS.map(s => s.key));
const isSectionKey = (v: unknown): v is SectionKey => typeof v === "string" && SECTION_KEYS.has(v);

/** אורך מינימלי לסיסמה של מנהל */
export const MIN_PASSWORD = 8;

/** עמודים שכל מנהל נכנס אליהם (גם עם גישה חלקית) */
const ALWAYS_OPEN = ["/admin/account"];

/** עמודים שרק מנהל עם גישה מלאה נכנס אליהם */
const FULL_ONLY = ["/admin/users", "/admin/import", "/admin/homes"];

export type AdminAccess = {
  /** גישה מלאה: כל החלקים, כל המחלקות, ניהול המנהלים ומחיקת מחלקות */
  full: boolean;
  /** החלקים שמותרים (בגישה מלאה — כולם) */
  sections: SectionKey[];
  /** המחלקות שמותרות; null — כל המחלקות */
  departments: string[] | null;
};

/** כך זה נשמר בחשבון. null — גישה מלאה */
export type StoredAccess = { sections: "all" | SectionKey[]; departments: "all" | string[] };

export const FULL_ACCESS: AdminAccess = { full: true, sections: SECTIONS.map(s => s.key), departments: null };

export function parseAccess(raw: unknown): AdminAccess {
  if (!raw || typeof raw !== "object") return FULL_ACCESS;
  const r = raw as { sections?: unknown; departments?: unknown };
  const allSections = r.sections === "all";
  const sections = allSections ? SECTIONS.map(s => s.key) : Array.isArray(r.sections) ? Array.from(new Set(r.sections.filter(isSectionKey))) : [];
  const departments = Array.isArray(r.departments) ? Array.from(new Set(r.departments.map(String).filter(Boolean))) : null;
  return { full: allSections && departments === null, sections, departments };
}

/** הצורה לשמירה (ובדיקה של מה שהגיע מהדפדפן). null — גישה מלאה */
export function toStored(a: { full: boolean; sections: readonly string[]; departments: readonly string[] | null } | null | undefined): StoredAccess | null {
  if (!a || typeof a !== "object" || a.full) return null;
  const sections = Array.from(new Set((Array.isArray(a.sections) ? a.sections : []).filter(isSectionKey)));
  const departments = Array.isArray(a.departments) ? Array.from(new Set(a.departments.map(String).filter(Boolean))) : "all";
  if (sections.length === SECTIONS.length && departments === "all") return null;
  return { sections: sections.length === SECTIONS.length ? "all" : sections, departments };
}

export const canSection = (a: AdminAccess, key: SectionKey) => a.full || a.sections.includes(key);
export const canDept = (a: AdminAccess, id: string | null | undefined) => a.departments === null || (!!id && a.departments.includes(id));
export function filterDepts<T extends { id: string }>(a: AdminAccess, list: T[]): T[] {
  const allowed = a.departments;
  return allowed === null ? list : list.filter(d => allowed.includes(d.id));
}

export type PathRule =
  | { kind: "open" }
  | { kind: "full" }
  | { kind: "section"; section: Section }
  | { kind: "any"; sections: Section[] };

const under = (pathname: string, p: string) => pathname === p || pathname.startsWith(p + "/");

/** איזו הרשאה צריך כדי לפתוח עמוד בניהול */
export function ruleForPath(pathname: string): PathRule {
  if (pathname === "/admin" || pathname === "/admin/" || ALWAYS_OPEN.some(p => under(pathname, p))) return { kind: "open" };
  if (FULL_ONLY.some(p => under(pathname, p))) return { kind: "full" };
  // עמוד של כמה חלקים (עמוד האייקונים: הכל, או רק המנות) — מספיק אחד מהם
  const matching = SECTIONS.filter(s => s.paths.some(p => under(pathname, p)));
  if (matching.length === 1) return { kind: "section", section: matching[0] };
  if (matching.length > 1) return { kind: "any", sections: matching };
  // עמוד הנוכחות הכללי מפנה לאחד הדוחות
  if (pathname === "/admin/reports") return { kind: "any", sections: SECTIONS.filter(s => s.group === "נוכחות") };
  // עמוד חדש שעוד לא שויך לחלק — רק בגישה מלאה
  return { kind: "full" };
}

export function canOpen(a: AdminAccess, pathname: string): boolean {
  if (a.full) return true;
  const rule = ruleForPath(pathname);
  if (rule.kind === "open") return true;
  if (rule.kind === "full") return false;
  if (rule.kind === "section") return canSection(a, rule.section.key);
  return rule.sections.some(s => canSection(a, s.key));
}

/** קוד המחלקה שבכתובת (בעמודים של מחלקה אחת), אם יש */
export function deptCodeInUrl(pathname: string, search: URLSearchParams): string | null {
  const m = pathname.match(/^\/admin\/display-settings\/([^/]+)/);
  if (m) return decodeURIComponent(m[1]);
  if (under(pathname, "/admin/weekly")) return search.get("dept");
  return null;
}

/** תיאור קצר של ההרשאות, לרשימת המנהלים */
export function accessSummary(a: AdminAccess, deptName: (id: string) => string | undefined): string {
  if (a.full) return "גישה מלאה";
  const parts = a.sections.length === SECTIONS.length ? "כל החלקים"
    : a.sections.length ? SECTIONS.filter(s => a.sections.includes(s.key)).map(s => s.label).join(", ")
    : "בלי חלקים";
  if (a.departments === null) return parts;
  const names = a.departments.map(deptName).filter(Boolean) as string[];
  return `${parts} · מחלקות: ${names.length ? names.join(", ") : "אף מחלקה"}`;
}
