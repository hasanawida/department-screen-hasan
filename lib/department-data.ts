// טעינת כל מה שמסך מחלקה צריך — בצד השרת

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  activitiesByDay, displaySettings, israelDateISO, menuFromRows, menuNotesFromRows, weekDatesISO, weekStartISO, weeklyBoardSettings,
  type ActivityRow, type MenuRow,
} from "./week";
import { getN12Headlines } from "./news";
import { resolveTopic } from "./topics";
import type { DepartmentDisplayProps } from "@/components/display/department-display";
import { latestIconConfig } from "./icon-config";
import { createServiceClient } from "./supabase/service";
import { HOME_COLUMNS, asHome } from "./homes";

/** אפשרויות: שבוע אחר (להדפסה), ובלי מה שלא מודפס (חדשות, תמונות, פיזיותרפיה) */
export type LoadOptions = { weekStart?: string; forPrint?: boolean };

export async function loadDepartmentDisplay(supabase: SupabaseClient, code: string, opts: LoadOptions = {}): Promise<DepartmentDisplayProps | null> {
  const dep = await supabase.from("departments").select("id, name, code, color, home_id").eq("code", code).maybeSingle();
  // תקלה בקריאה היא לא "אין מחלקה כזו". זורקים — והמסך מציג דף המתנה ומנסה שוב לבד.
  // (פעם זה החזיר null, המסך עבר לדף 404 ונשאר תקוע שם גם אחרי שהתקלה עברה.)
  if (dep.error) throw new Error("departments: " + dep.error.message);
  const department = dep.data;
  if (!department) return null;

  const today = israelDateISO();
  const weekStart = weekStartISO(opts.weekStart && /^\d{4}-\d{2}-\d{2}$/.test(opts.weekStart) ? opts.weekStart : today);
  const weekDates = weekDatesISO(weekStart);
  const print = !!opts.forPrint;

  // מה שמשותף לכל המחלקות (תפריט, תוכנית הנושאים, האייקונים) — של בית האבות של המחלקה בלבד
  const homeId = String(department.home_id);
  const [acts, ss, media, topic, menuRows, physio, allSettings, homeRow] = await Promise.all([
    // הקבועות (בלי תאריך) ושל השבוע הזה בלבד — בלי כל הפעילויות החד-פעמיות מהעבר, שרק מצטברות עם הזמן
    supabase.from("activities").select("*").eq("department_id", department.id).eq("is_active", true)
      .or(`activity_date.is.null,and(activity_date.gte.${weekStart},activity_date.lte.${weekDates[6]})`),
    supabase.from("screen_settings").select("display_settings, media_url, media_type").eq("department_id", department.id).maybeSingle(),
    print ? Promise.resolve({ data: [] as any[], error: null }) :
    supabase.from("department_media").select("media_url, media_type").eq("department_id", department.id).eq("is_active", true).order("display_order", { ascending: true }).limit(10),
    resolveTopic(supabase, department.id, weekStart, homeId),
    supabase.from("weekly_menus").select("week_start, day_index, meal, items").eq("home_id", homeId).eq("week_start", weekStart),
    // מי מהמחלקה מוזמן היום לפיזיותרפיה
    print ? Promise.resolve({ data: [] as any[], error: null }) :
    // (טבלת הפיזיותרפיה סגורה למי שלא מחובר — יש בה מידע אישי. המסך מקבל מהשרת רק את מה שמוצג היום)
    createServiceClient().from("physio_appointments")
      .select("*").eq("appt_date", today).eq("department_id", department.id).order("start_time"),
    // הגדרות האייקונים משותפות לכל המחלקות של הבית — לוקחים את העדכנית ביותר
    supabase.from("screen_settings").select("display_settings").eq("home_id", homeId),
    // השם והלוגו של בית האבות
    supabase.from("homes").select(HOME_COLUMNS).eq("id", homeId).maybeSingle(),
  ]);
  // אותו דבר כאן: עדיף דף המתנה לחצי דקה מאשר לוח ריק ("אין פעילויות היום") שנראה אמיתי
  const failed = acts.error ?? ss.error ?? media.error ?? menuRows.error ?? physio.error ?? allSettings.error ?? homeRow.error;
  if (failed) throw new Error("display data: " + failed.message);

  const settings = displaySettings(ss.data?.display_settings);
  const board = weeklyBoardSettings(settings.weekly_board);

  const mediaList = (media.data ?? []).map((m: any) => ({ url: m.media_url, type: m.media_type || "image" }));
  if (mediaList.length === 0 && ss.data?.media_url) mediaList.push({ url: ss.data.media_url, type: ss.data.media_type || "image" });

  // מחלקה שבחרה בעבר "רק הודעות" — כלומר בלי חדשות, ולכן אין בה שורת רצה
  const news = !print && settings.show_ticker && settings.ticker_source !== "messages" ? (await getN12Headlines()).map(n => n.title) : [];

  return {
    department: { id: department.id, name: department.name, color: department.color },
    weekDates,
    days: activitiesByDay((acts.data ?? []) as ActivityRow[], weekStart),
    settings,
    board,
    topic: topic.topic ? { title: topic.topic.title, description: topic.topic.description ?? "", image_url: topic.topic.image_url } : null,
    menu: menuFromRows((menuRows.data ?? []) as MenuRow[]),
    menuNotes: menuNotesFromRows((menuRows.data ?? []) as MenuRow[]),
    news,
    media: mediaList,
    physio: (physio.data ?? []).map((r: any) => ({
      id: String(r.id),
      time: String(r.start_time).slice(0, 5),
      end: r.end_time ? String(r.end_time).slice(0, 5) : null,
      name: r.resident_name,
      note: r.note,
      attended: r.attended ?? null,
    })),
    iconConfig: latestIconConfig(allSettings.data as { display_settings?: unknown }[] | null),
    home: asHome(homeRow.data),
  };
}

/** התפריט של שבוע (משותף לכל המחלקות של בית האבות), להדפסה */
export async function loadWeekMenu(supabase: SupabaseClient, homeId: string, week?: string) {
  const weekStart = weekStartISO(week && /^\d{4}-\d{2}-\d{2}$/.test(week) ? week : israelDateISO());
  const [menuRows, allSettings] = await Promise.all([
    supabase.from("weekly_menus").select("week_start, day_index, meal, items").eq("home_id", homeId).eq("week_start", weekStart),
    supabase.from("screen_settings").select("display_settings").eq("home_id", homeId),
  ]);
  const failed = menuRows.error ?? allSettings.error;
  if (failed) throw new Error("menu data: " + failed.message);
  return {
    weekStart,
    weekDates: weekDatesISO(weekStart),
    menu: menuFromRows((menuRows.data ?? []) as MenuRow[]),
    menuNotes: menuNotesFromRows((menuRows.data ?? []) as MenuRow[]),
    iconConfig: latestIconConfig(allSettings.data as { display_settings?: unknown }[] | null),
  };
}
