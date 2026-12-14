// אות למסכי הטלוויזיה: "הנתונים השתנו — לרענן". נשלח בשידור (Broadcast) של Supabase Realtime,
// ולכן לא תלוי בהגדרות השידור של הטבלאות במסד. המסך מרענן רק את הנתונים (בלי לטעון מחדש את הדף),
// כך שזה מתאים גם לשינויים ששייכים לכל המחלקות יחד — התפריט, התמונות של המנות והפעילויות.
// (מסך המחלקה מאזין גם לשינויים בטבלת התפריט עצמה — ראו display-runtime.)

import type { SupabaseClient } from "@supabase/supabase-js";

export const SCREENS_CHANNEL = "screens";
export const SCREENS_REFRESH = "refresh";

/**
 * מה שמגיע עם האות: השבועות של התפריט שהשתנו, או הטבלה שהשתנתה (למשל הפיזיותרפיה).
 * בלי אף אחד מהם — כל המסכים מתרעננים.
 */
export type ScreensRefreshPayload = { weeks?: string[]; tables?: string[] };

// null = שינוי כללי (לא רק תפריט של שבועות מסוימים)
let pendingWeeks: Set<string> | null = new Set();
let timer: ReturnType<typeof setTimeout> | null = null;

/**
 * אחרי שמירה: אות לכל המסכים לרענן את הנתונים. כמה שמירות ברצף (הקלדה) — אות אחד, שנייה אחרי האחרונה.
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
    try {
      const channel = supabase.channel(SCREENS_CHANNEL);
      // בלי להצטרף לערוץ — האות נשלח בבקשה רגילה לשרת, ומשם לכל המסכים שמאזינים
      channel.send({ type: "broadcast", event: SCREENS_REFRESH, payload })
        .catch(() => "error")
        .then(() => supabase.removeChannel(channel))
        .catch(() => undefined);
    } catch {
      /* המסכים יתעדכנו ברענון הקבוע שלהם */
    }
  }, 1000);
}

/** אות לפי סוג השמירה: האם מסך שמציג את הטבלה watchTable (ואת התפריט, אם menu) צריך להתרענן */
export function signalConcerns(payload: ScreensRefreshPayload | undefined, opts: { menu: boolean; watchTable?: string; shownWeek: (week: unknown) => boolean }): boolean {
  const weeks = payload?.weeks, tables = payload?.tables;
  if (!Array.isArray(weeks) && !Array.isArray(tables)) return true; // שינוי כללי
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
    try {
      const channel = supabase.channel(SCREENS_CHANNEL);
      channel.send({ type: "broadcast", event: SCREENS_REFRESH, payload })
        .catch(() => "error")
        .then(() => supabase.removeChannel(channel))
        .catch(() => undefined);
    } catch {
      /* המסכים יתעדכנו ברענון הקבוע שלהם */
    }
  }, 800);
}
