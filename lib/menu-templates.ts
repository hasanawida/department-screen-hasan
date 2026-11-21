// תפריטים קבועים — התפריטים שחוזרים על עצמם אצל הדיאטנית (בדרך כלל 4–6). נשמרים תמיד, ומהם משכפלים לשבועות.
//
// איפה הם נשמרים: באותה טבלה של התפריט השבועי (weekly_menus), תחת "שבועות" שמורים בשנת 2000.
// אף מסך ואף עמוד לא מבקש את התאריכים האלה (כולם קוראים לפי השבוע שהם מציגים), ולכן תפריט קבוע
// נטען, נערך, נשמר ומשוכפל באותו קוד בדיוק כמו שבוע רגיל — בלי טבלה חדשה ובלי שינוי במסד.
// שם התפריט נשמר בשורת ה"הערות" של יום שבת (day_index 6); שבוע רגיל משתמש רק בהערות של יום ראשון (0).
//
// שימו לב: מי שמוחק פעם שורות ישנות מ-weekly_menus ("ישן מ-…") חייב להחריג את התאריכים האלה.

import type { SupabaseClient } from "@supabase/supabase-js";
import { MEALS, MENU_NOTES, addDaysISO } from "@/lib/week";

/** כמה תפריטים קבועים אפשר לשמור */
export const TEMPLATE_SLOTS = 8;

/** יום ראשון 2.1.2000 — ה"שבוע" של התפריט הקבוע הראשון; הבאים בשבועות שאחריו */
const FIRST_TEMPLATE_WEEK = "2000-01-02";

export const TEMPLATE_WEEKS: string[] = Array.from({ length: TEMPLATE_SLOTS }, (_, i) => addDaysISO(FIRST_TEMPLATE_WEEK, i * 7));

export const isTemplateWeek = (week: string) => TEMPLATE_WEEKS.includes(week);

/** השורה שבה נשמר שם התפריט הקבוע: ה"הערות" (MENU_NOTES) של היום הזה */
export const TEMPLATE_NAME_DAY = 6;

/** השם של תפריט קבוע כל עוד לא נתנו לו שם אחר: תפריט 1, תפריט 2, … */
export const defaultTemplateName = (slot: number) => `תפריט ${slot + 1}`;

export type MenuTemplate = {
  /** המקום של התפריט (0 עד TEMPLATE_SLOTS-1) */
  slot: number;
  /** ה"שבוע" השמור שבו הוא נשמר */
  week: string;
  name: string;
  /** כמה ארוחות כתובות בו (מתוך 42) */
  meals: number;
};

/** התפריטים הקבועים שקיימים, לפי הסדר. null — הקריאה נכשלה */
export async function loadMenuTemplates(supabase: SupabaseClient): Promise<MenuTemplate[] | null> {
  // לכל היותר 8 תפריטים × 44 שורות — הרבה מתחת למגבלת השורות של שאילתה אחת
  const { data, error } = await supabase.from("weekly_menus").select("week_start, day_index, meal, items").in("week_start", TEMPLATE_WEEKS);
  if (error) return null;
  const bySlot = new Map<number, MenuTemplate>();
  for (const r of data ?? []) {
    const slot = TEMPLATE_WEEKS.indexOf(String(r.week_start));
    if (slot < 0) continue;
    const t = bySlot.get(slot) ?? { slot, week: TEMPLATE_WEEKS[slot], name: "", meals: 0 };
    const items = String(r.items ?? "").trim();
    if (r.meal === MENU_NOTES) {
      if (r.day_index === TEMPLATE_NAME_DAY) t.name = items;
    } else if (items && (MEALS as readonly string[]).includes(r.meal)) {
      t.meals++;
    }
    bySlot.set(slot, t);
  }
  return Array.from(bySlot.values())
    .sort((a, b) => a.slot - b.slot)
    .map(t => ({ ...t, name: t.name || defaultTemplateName(t.slot) }));
}

/** המקום הפנוי הראשון לתפריט קבוע חדש; -1 כשכולם תפוסים */
export function freeTemplateSlot(templates: MenuTemplate[]): number {
  for (let i = 0; i < TEMPLATE_SLOTS; i++) if (!templates.some(t => t.slot === i)) return i;
  return -1;
}
