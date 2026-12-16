// אות למסכי הטלוויזיה: "הנתונים השתנו — לרענן". נשלח בשידור (Broadcast) של Supabase Realtime,
// ולכן לא תלוי בהגדרות השידור של הטבלאות במסד. המסך מרענן רק את הנתונים (בלי לטעון מחדש את הדף),
// כך שהשינוי מופיע תוך שנייה-שתיים, והלוח לא מלבין בינתיים.
// (מסך המחלקה מאזין גם לשינויים בטבלת התפריט ובשורת המחלקה עצמה — ראו display-runtime.)

import type { SupabaseClient } from "@supabase/supabase-js";

export const SCREENS_CHANNEL = "screens";
export const SCREENS_REFRESH = "refresh";

/**
 * מה שמגיע עם האות: השבועות של התפריט שהשתנו, הטבלה שהשתנתה (למשל הפיזיותרפיה),
 * או המחלקות שהתוכן שלהן השתנה (פעילויות, הגדרות המסך, נושא השבוע, השם).
 * בלי אף אחד מהם — כל המסכים מתרעננים.
 */
export type ScreensRefreshPayload = { weeks?: string[]; tables?: string[]; departments?: string[]; home?: string };

// בית האבות שבו נעשה השינוי (נקבע בעמוד — HomeBrandProvider). מסכים של בית אחר לא מתרעננים בגללו.
let signalHome: string | null = null;
export function setSignalHome(id: string | null | undefined) {
  signalHome = id || null;
}

/** התיקייה של הבית באחסון: קבצים חדשים נשמרים תחת homes/<הבית>/ (ראו scripts/023_storage_homes.sql) */
export function homeFolder(folder: string): string {
  return signalHome ? `homes/${signalHome}/${folder}` : folder;
}

/** שליחת האות בלי להצטרף לערוץ — בבקשה רגילה לשרת, ומשם לכל המסכים שמאזינים */
function send(supabase: SupabaseClient, base: ScreensRefreshPayload) {
  const payload: ScreensRefreshPayload = signalHome ? { ...base, home: signalHome } : base;
  try {
    const channel = supabase.channel(SCREENS_CHANNEL);
    channel.send({ type: "broadcast", event: SCREENS_REFRESH, payload })
      .catch(() => "error")
      .then(() => supabase.removeChannel(channel))
      .catch(() => undefined);
  } catch {
    /* המסכים יתעדכנו ברענון הקבוע שלהם */
  }
}

// null = שינוי כללי (לא רק תפריט של שבועות מסוימים)
let pendingWeeks: Set<string> | null = new Set();
let timer: ReturnType<typeof setTimeout> | null = null;

/**
 * אחרי שמירה: אות לכל המסכים לרענן את הנתונים. כמה שמירות ברצף (הקלדה) — אות אחד, רגע אחרי האחרונה.
 * weeks — כשהשתנה התפריט של שבועות מסוימים: מסך שמציג שבוע אחר לא מתרענן לחינם.
 */
export function signalScreens(supabase: SupabaseClient, weeks?: string[]) {
  if (!weeks) pendingWeeks = null;
  else if (pendingWeeks) for (const w of weeks) pendingWeeks.add(w);
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    const payload: ScreensRefreshPayload = pendingWeeks ? { weeks: Array.from(pendingWeeks) } : {};
    pendingWeeks = new Set();
    timer = null;
    send(supabase, payload);
  }, 300);
}

let deptTimer: ReturnType<typeof setTimeout> | null = null;
const pendingDepts = new Set<string>();

/**
 * אחרי שינוי בתוכן של מחלקות (פעילויות, הגדרות המסך, נושא השבוע, השם): אות למסכים שלהן.
 * כמה שינויים ברצף — אות אחד.
 */
export function signalDepartments(supabase: SupabaseClient, ids: string[], delayMs = 250) {
  for (const id of ids) if (id) pendingDepts.add(id);
  if (!pendingDepts.size) return;
  if (deptTimer) clearTimeout(deptTimer);
  deptTimer = setTimeout(() => {
    const payload: ScreensRefreshPayload = { departments: Array.from(pendingDepts) };
    pendingDepts.clear();
    deptTimer = null;
    send(supabase, payload);
  }, delayMs);
}

/**
 * לפי סוג השמירה: האם המסך צריך להתרענן. menu — המסך מציג את התפריט; watchTable — טבלה שהמסך מציג;
 * departmentId — המחלקה של המסך.
 */
export function signalConcerns(
  payload: ScreensRefreshPayload | undefined,
  opts: { menu: boolean; watchTable?: string; departmentId?: string; homeId?: string | null; shownWeek: (week: unknown) => boolean },
): boolean {
  // שינוי בבית אבות אחר
  if (payload?.home && opts.homeId && payload.home !== opts.homeId) return false;
  const weeks = payload?.weeks, tables = payload?.tables, departments = payload?.departments;
  if (!Array.isArray(weeks) && !Array.isArray(tables) && !Array.isArray(departments)) return true; // שינוי כללי
  if (Array.isArray(departments) && opts.departmentId && departments.includes(opts.departmentId)) return true;
  if (opts.menu && Array.isArray(weeks) && weeks.some(w => opts.shownWeek(w))) return true;
  // מסך מחלקה מציג גם את המוזמנים לפיזיותרפיה היום
  if (Array.isArray(tables) && tables.some(t => t === opts.watchTable || (opts.menu && t === "physio_appointments"))) return true;
  return false;
}

let tableTimer: ReturnType<typeof setTimeout> | null = null;
const pendingTables = new Set<string>();

/**
 * אחרי שמירה בטבלה שמוצגת במסכים (למשל הפיזיותרפיה): אות למסכים שמציגים אותה.
 * (המסכים לא מקבלים יותר שינויים ישירות מהטבלה — היא סגורה למי שלא מחובר.)
 */
export function signalTable(supabase: SupabaseClient, table: string) {
  pendingTables.add(table);
  if (tableTimer) clearTimeout(tableTimer);
  tableTimer = setTimeout(() => {
    const payload: ScreensRefreshPayload = { tables: Array.from(pendingTables) };
    pendingTables.clear();
    tableTimer = null;
    send(supabase, payload);
  }, 300);
}
