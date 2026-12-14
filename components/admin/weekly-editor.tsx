"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { CalendarDays, ChevronRight, ChevronLeft, Copy, ExternalLink, Loader2, Printer, Repeat, Trash2, Undo2, Users, X, Check, Plus, Minus } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import DepartmentDisplay, { type ViewKind } from "@/components/display/department-display";
import { insertActivities, updateActivity } from "@/lib/activities-db";
import { Field, Toggle, inputCls, usePreviewCu } from "@/components/admin/brand-ui";
import TopicCard from "@/components/admin/topic-card";
import { refreshDepartmentScreens } from "@/lib/screens";
import { createSaveQueue, patchDisplaySettings } from "@/lib/display-settings-db";
import { fetchAll } from "@/lib/reports";
import { cleanName, matchesActivity } from "@/lib/participants";
import InstructorSelect, { resolveInstructorName } from "@/components/admin/instructor-select";
import type { TopicData } from "@/lib/topics";
import { SHABBAT_CITIES, shabbatCity } from "@/lib/jewish-calendar";
import { latestIconConfig, type IconConfig } from "@/lib/icon-config";
import ActivityIconPicker from "@/components/admin/activity-icon-picker";
import { useAdminAccess } from "@/components/admin/access-context";
import { filterDepts } from "@/lib/admin-access";
import {
  DAY_CODES, DAY_NAMES, activitiesByDay, addDaysISO, dayCodeIndex, dayIndexOf, displaySettings, israelDateISO, menuFromRows, menuNotesFromRows, shortDate, toMinutes,
  weekDatesISO, weekStartISO, weeklyBoardSettings, viewStyle, clampScale, gridRows, formatSlots, parseSlots, slotLabel,
  ICON_SCALES, STYLED_VIEWS, TEXT_SCALE_MIN, TEXT_SCALE_STEP,
  type ActivityRow, type BoardActivity, type DisplaySettings, type MenuRow, type ViewStyle, type WeeklyBoardSettings,
} from "@/lib/week";

type Dept = { id: string; name: string; code: string; color: string | null };
/** הפעילות שנערכה נשמרת כאן כשעוברים להוסיף מפעיל/ה, וחוזרת כשחוזרים */
const DRAFT_KEY = "eshkolot-weekly-draft";

type DeptResident = {
  id: string; name: string; room_number: string | null;
  personal_activity: string | null; group_activity: string | null; leisure_activity: string | null;
};
/**
 * סוג הפעילות שנערכת:
 * new — חדשה; recurring — קבועה, חוזרת כל שבוע; weekcopy — שינוי לשבוע אחד של פעילות קבועה;
 * oneoff — רק בתאריך אחד
 */
type DraftKind = "new" | "recurring" | "weekcopy" | "oneoff";
type Draft = {
  id: string | null;            // null = פעילות חדשה
  kind: DraftKind;
  title: string;
  dayIndex: number;
  /** ביום הזה הפעילות הקבועה מתקיימת (לפני השינוי) */
  originalDayIndex: number;
  start: string;
  end: string;
  location: string;
  instructor: string;
  repeat: boolean;              // לחדשה ולחד-פעמית: true = כל שבוע, false = רק בתאריך הזה
  parentId: string | null;
};

// שורת הרצה — לחדשות בלבד
const TICKER_OPTIONS: { value: string; label: string }[] = [
  { value: "news", label: "חדשות N12" },
  { value: "off", label: "בלי שורת רצה" },
];

/** גודל יחידת המסך בתצוגה המקדימה — לפי רוחב המסגרת */
export default function WeeklyEditor() {
  const supabase = useMemo(() => createClient(), []);
  const router = useRouter();
  const search = useSearchParams();
  // מנהל שהוגבל למחלקות מסוימות רואה ועורך רק את הלוחות שלהן
  const access = useAdminAccess();
  const pathname = usePathname();

  const [depts, setDepts] = useState<Dept[]>([]);
  const [deptId, setDeptId] = useState<string | null>(null);
  const [weekOffset, setWeekOffset] = useState(0);
  const [rows, setRows] = useState<ActivityRow[]>([]);
  const [display, setDisplay] = useState<DisplaySettings>(displaySettings({}));
  // ההגדרות כפי שהן שמורות במסד, ולאיזו מחלקה הן נטענו. שומרים רק מה שהשתנה לעומתן,
  // ורק אחרי שההגדרות של המחלקה שעל המסך באמת נטענו (אחרת לחיצה מהירה שומרת הגדרות של מחלקה אחרת, או ברירות מחדל)
  const savedDisplay = useRef<DisplaySettings>(displaySettings({}));
  const [settingsFor, setSettingsFor] = useState<string | null>(null);
  const saveQueue = useRef(createSaveQueue()).current;
  const deptRef = useRef<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [previewTopic, setPreviewTopic] = useState<TopicData | null>(null);
  const [attendance, setAttendance] = useState<{ names: string[]; date: string } | null>(null);
  const [menuRows, setMenuRows] = useState<MenuRow[]>([]);
  const [instructors, setInstructors] = useState<string[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  // דיירי המחלקה, ומי רשום לפעילות שנערכת (בפעילות חדשה — נשמר יחד איתה)
  const [residents, setResidents] = useState<DeptResident[]>([]);
  const [registered, setRegistered] = useState<string[]>([]);
  const [regQuery, setRegQuery] = useState("");
  // שיוך מפעיל/ה (הגיעו מעמוד המפעילים): כל פעילות שנפתחת — עם המפעיל/ה הזה/זו
  const [assignName, setAssignName] = useState<string | null>(null);
  const restoreRef = useRef<{ dept: string; weekOffset: number; draft: Draft; registered: string[]; copyDays: number[]; instructor: string } | null>(null);
  const [copyDays, setCopyDays] = useState<number[]>([]);
  const [view, setView] = useState<ViewKind>("weekly");
  // הלוח בתצוגה המקדימה בדיוק כמו במסך (בלי עריכה) — כדי לראות את גודל הכתב בפועל
  const [asScreen, setAsScreen] = useState(false);
  const [busy, setBusy] = useState(false);
  // אישור למחיקה שאי אפשר להחזיר — בתוך הטופס (בלי חלון קופץ של הדפדפן)
  const [askDelete, setAskDelete] = useState(false);
  useEffect(() => { setAskDelete(false); }, [draft?.id]);
  const [status, setStatus] = useState<string>("");
  const statusTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const today = israelDateISO();
  const weekStart = addDaysISO(weekStartISO(today), weekOffset * 7);
  const weekDates = weekDatesISO(weekStart);
  const dept = depts.find(d => d.id === deptId) ?? null;
  const board = weeklyBoardSettings(display.weekly_board);

  const flash = useCallback((msg: string) => {
    setStatus(msg);
    if (statusTimer.current) clearTimeout(statusTimer.current);
    statusTimer.current = setTimeout(() => setStatus(""), Math.max(2500, msg.length * 80));
  }, []);

  /* ── טעינה ── */
  useEffect(() => {
    supabase.from("departments").select("id, name, code, color").order("name").then(({ data, error }) => {
      if (error) { setLoadError("רשימת המחלקות לא נטענה. בדקו את החיבור ורעננו את העמוד."); return; }
      const list = filterDepts(access, (data ?? []) as Dept[]);
      if (!list.length) setLoadError(access.departments ? "עוד לא נבחרו לך מחלקות. מנהל עם גישה מלאה מוסיף אותן בעמוד ״מנהלי מערכת״." : "עוד אין מחלקות. מוסיפים מחלקה בעמוד ״מחלקות״.");
      setDepts(list);
      const wanted = search.get("dept");
      setDeptId(list.find(d => d.code === wanted)?.id ?? list[0]?.id ?? null);
    });
    // כל המפעילים השמורים (גם מי שעוד לא עבד במחלקה הזו) — לבחירה בהוספת פעילות
    supabase.from("instructors").select("*").order("name").then(({ data }) => {
      setInstructors((data ?? []).filter((i: any) => i.is_active !== false).map((i: any) => String(i.name ?? "").trim()).filter(Boolean));
    });
  }, [supabase, search, access.departments?.join(",")]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ── חזרה מהוספת מפעיל/ה, או שיוך מפעיל/ה מעמוד המפעילים ── */
  useEffect(() => {
    const instructor = cleanName(search.get("instructor") ?? "");
    if (search.get("restore") === "1") {
      try {
        const raw = sessionStorage.getItem(DRAFT_KEY);
        sessionStorage.removeItem(DRAFT_KEY);
        if (raw) {
          const saved = JSON.parse(raw);
          restoreRef.current = { ...saved, instructor };
          setWeekOffset(saved.weekOffset ?? 0);
        }
      } catch { /* אין גישה לאחסון — פשוט פותחים את הלוח */ }
    } else if (instructor) {
      setAssignName(instructor);
    }
  }, [search]);

  deptRef.current = deptId;
  const loadActivities = useCallback(async () => {
    if (!deptId) return;
    try {
      // בדפים של 1000 (המגבלה של שאילתה אחת), בסדר קבוע
      const data = await fetchAll<ActivityRow>((a, b) => supabase.from("activities").select("*").eq("department_id", deptId).order("id").range(a, b));
      if (deptRef.current !== deptId) return; // עברו מחלקה בינתיים — התשובה הזו כבר לא שייכת למסך
      setRows(data);
      setLoadError(null);
    } catch {
      // לוח שלא נטען הוא לא לוח ריק: משאירים מה שעל המסך ומודיעים
      if (deptRef.current === deptId) setLoadError("הפעילויות לא נטענו. בדקו את החיבור ורעננו את העמוד.");
    }
  }, [supabase, deptId]);

  const loadSettings = useCallback(async () => {
    if (!deptId) return;
    const { data, error } = await supabase.from("screen_settings").select("id, display_settings").eq("department_id", deptId).maybeSingle();
    if (deptRef.current !== deptId) return;
    if (error) { setLoadError("הגדרות המסך של המחלקה לא נטענו. בדקו את החיבור ורעננו את העמוד."); return; }
    savedDisplay.current = displaySettings(data?.display_settings);
    setDisplay(savedDisplay.current);
    setSettingsFor(deptId);
  }, [supabase, deptId]);

  useEffect(() => {
    if (!deptId) return;
    setDraft(null);
    setRows([]);
    setSettingsFor(null);
    setLoadError(null);
    loadActivities();
    loadSettings();
    supabase.from("residents").select("id, name, room_number, personal_activity, group_activity, leisure_activity")
      .eq("department_id", deptId).eq("is_active", true).order("name")
      .then(({ data }) => { if (deptRef.current === deptId) setResidents(((data ?? []) as DeptResident[]).sort((a, b) => a.name.localeCompare(b.name, "he"))); });
  }, [supabase, deptId, loadActivities, loadSettings]);

  useEffect(() => {
    if (!deptId) return;
    setDraft(null);
    supabase.from("weekly_menus").select("week_start, day_index, meal, items").eq("week_start", weekStart)
      .then(({ data }) => setMenuRows((data ?? []) as MenuRow[]));
  }, [supabase, deptId, weekStart]);

  // אייקונים ותמונות (נערכים בעמוד "אייקונים ותמונות") — לתצוגה המקדימה
  const [iconConfig, setIconConfig] = useState<IconConfig>({});
  useEffect(() => {
    supabase.from("screen_settings").select("display_settings").then(({ data }) => setIconConfig(latestIconConfig(data as { display_settings?: unknown }[] | null)));
  }, [supabase]);

  const days = useMemo(() => activitiesByDay(rows, weekStart), [rows, weekStart]);
  const visibleRows = rows.filter(r => r.is_active !== false);

  useEffect(() => {
    const r = restoreRef.current;
    if (!r || !dept || dept.code !== r.dept || weekOffset !== (r.weekOffset ?? 0)) return;
    restoreRef.current = null;
    setView("weekly");
    setDraft({ ...r.draft, instructor: r.instructor || r.draft.instructor });
    setRegistered(r.registered ?? []);
    setCopyDays(r.copyDays ?? []);
    if (r.instructor) setInstructors(list => (list.includes(r.instructor) ? list : [...list, r.instructor]));
    router.replace(pathname + "?dept=" + encodeURIComponent(dept.code));
  }, [dept, weekOffset]); // eslint-disable-line react-hooks/exhaustive-deps

  /** "+ מפעיל/ה חדש/ה": שומרים את הפעילות שנערכת ועוברים לעמוד המפעילים */
  const goAddInstructor = () => {
    if (!draft || !dept) return;
    try {
      sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ dept: dept.code, weekOffset, draft, registered, copyDays }));
    } catch { /* בלי אחסון — הפעילות לא תיפתח מחדש, אבל המפעיל/ה יתווסף/תתווסף */ }
    const back = `/admin/weekly?dept=${encodeURIComponent(dept.code)}&restore=1`;
    router.push(`/admin/instructors?add=1&back=${encodeURIComponent(back)}`);
  };

  const endAssign = () => {
    setAssignName(null);
    if (dept) router.replace(pathname + "?dept=" + encodeURIComponent(dept.code));
  };

  /* ── רענון המסכים במחלקה אחרי שינוי ── */
  const refreshScreens = useCallback(() => refreshDepartmentScreens(supabase, deptId), [supabase, deptId]);

  /* ── הגדרות תצוגה (נשמרות מיד) ── */
  const saveDisplay = useCallback(async (next: DisplaySettings) => {
    if (!deptId) return;
    if (settingsFor !== deptId) { flash("ההגדרות של המחלקה עוד לא נטענו. נסו שוב בעוד רגע."); return; }
    const forDept = deptId;
    const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
    // שומרים רק את מה שהשתנה כאן. שאר ההגדרות (המודעה, האייקונים, ומה שנערך בעמוד הגדרות המסך)
    // נקראות מחדש מהמסד בזמן השמירה ולא נדרסות בערך ישן מהעמוד הזה.
    const before = savedDisplay.current as Record<string, unknown>;
    const after = next as Record<string, unknown>;
    const patch: Record<string, unknown> = {};
    for (const k of Object.keys(after)) {
      if (k === "notice" || k === "icons" || k === "weekly_board") continue;
      if (!same(after[k], before[k])) patch[k] = after[k];
    }
    const oldBoard = weeklyBoardSettings(savedDisplay.current.weekly_board) as Record<string, unknown>;
    const newBoard = weeklyBoardSettings(next.weekly_board) as Record<string, unknown>;
    const boardPatch = Object.fromEntries(Object.keys(newBoard).filter(k => !same(newBoard[k], oldBoard[k])).map(k => [k, newBoard[k]]));
    if (Object.keys(boardPatch).length) patch.weekly_board = boardPatch;
    setDisplay(next);
    if (!Object.keys(patch).length) return;
    const res = await saveQueue(() => patchDisplaySettings(supabase, forDept, patch, ["weekly_board"]));
    if (deptRef.current !== forDept) return;
    if (res.error || !res.settings) {
      flash("לא נשמר: " + (res.error ?? "שגיאה"));
      setDisplay(savedDisplay.current); // חוזרים למה ששמור באמת
      return;
    }
    savedDisplay.current = displaySettings(res.settings);
    flash("נשמר");
    refreshScreens();
  }, [supabase, deptId, settingsFor, saveQueue, flash, refreshScreens]);

  const setBoard = (patch: Partial<WeeklyBoardSettings>) => saveDisplay({ ...display, weekly_board: { ...board, ...patch } });

  /* ── עריכת פעילות ── */
  const openActivity = (a: BoardActivity) => {
    setAsScreen(false);
    setView("weekly");
    setCopyDays([]);
    setRegQuery("");
    const kind: DraftKind = a.parentId && !a.recurring ? "weekcopy" : a.recurring ? "recurring" : "oneoff";
    setDraft({
      id: a.id, kind, title: a.title, dayIndex: a.dayIndex, originalDayIndex: a.dayIndex, start: a.start, end: a.end,
      location: a.location, instructor: assignName ?? a.instructor, repeat: kind === "weekcopy" ? true : a.recurring, parentId: a.parentId,
    });
  };
  const openNew = (dayIndex: number, start = "10:00", end = "") => {
    setView("weekly");
    setAsScreen(false);
    setCopyDays([]);
    setRegQuery("");
    setRegistered([]);
    setDraft({ id: null, kind: "new", title: "", dayIndex, originalDayIndex: dayIndex, start, end, location: "", instructor: assignName ?? "", repeat: true, parentId: null });
  };

  /** שם המפעיל לשמירה: בלי רווחים מיותרים, ובכתיב של מפעיל שכבר קיים */
  const instructorChoices = useMemo(
    () => Array.from(new Set([...instructors, ...visibleRows.map(r => cleanName(r.instructor_name ?? "")).filter(Boolean)])).sort((a, b) => a.localeCompare(b, "he")),
    [instructors, visibleRows],
  );
  const resolveInstructor = (raw: string) => resolveInstructorName(raw, instructorChoices);

  /** שורה לשמירה. weekly=true — פעילות קבועה (בלי תאריך), אחרת — בתאריך של היום הזה בשבוע המוצג */
  const rowFromDraft = (d: Draft, dayIndex: number, weekly: boolean) => ({
    title: d.title.trim(),
    start_time: d.start,
    end_time: d.end || null,
    location: d.location.trim() || null,
    instructor_name: resolveInstructor(d.instructor) || null,
    day_of_week: DAY_CODES[dayIndex],
    activity_date: weekly ? null : weekDates[dayIndex],
    is_recurring: weekly,
    is_active: true,
  });

  /** הוספת השבוע (יום ראשון) לרשימת השבועות שבהם פעילות קבועה לא מוצגת */
  const skipWeek = async (row: ActivityRow | undefined, date: string, remove = false) => {
    if (!row) return "הפעילות לא נמצאה";
    const cur = (row.skip_dates ?? []).filter(Boolean);
    const next = remove ? cur.filter(d => d !== date) : Array.from(new Set([...cur, date])).sort();
    const res = await supabase.from("activities").update({ skip_dates: next }).eq("id", row.id);
    return res.error?.message ?? null;
  };

  /** mode: "week" — רק לשבוע המוצג, "all" — לכל השבועות (לפעילות קבועה) */
  const saveDraft = async (mode: "week" | "all" = "all") => {
    if (!draft || !deptId) return;
    if (!draft.title.trim()) { flash("צריך שם לפעילות"); return; }
    if (!/^\d{2}:\d{2}$/.test(draft.start)) { flash("צריך שעת התחלה"); return; }
    if (draft.end && toMinutes(draft.end) <= toMinutes(draft.start)) { flash("שעת הסיום צריכה להיות אחרי שעת ההתחלה"); return; }
    setBusy(true);
    const original = draft.id ? rows.find(r => String(r.id) === draft.id) : undefined;
    let error: string | null = null;
    // האם הפעילות (והעתקים לימים נוספים) נשמרת כקבועה
    let weekly = draft.repeat;
    // פעילויות חדשות שנוצרו עכשיו — הרשומים נשמרים גם אצלן
    const createdIds: string[] = [];

    if (draft.kind === "new") {
      const res = await insertActivities(supabase, [{ ...rowFromDraft(draft, draft.dayIndex, weekly), department_id: deptId, source: "manual" }]);
      error = res.error?.message ?? null;
      createdIds.push(...(res.data ?? []).map((r: any) => String(r.id)));
    } else if (draft.kind === "recurring" && !draft.repeat) {
      // פעילות קבועה שהיא בעצם חד-פעמית: נשארת רק בתאריך של היום הזה בשבוע המוצג, ויוצאת מכל שאר השבועות.
      // גם שינויים ל"שבוע אחד" שנעשו לה בשבועות הבאים נמחקים (מה שכבר עבר נשאר בהיסטוריה)
      weekly = false;
      const date = weekDates[draft.dayIndex];
      const res = await updateActivity(supabase, draft.id!, { ...rowFromDraft(draft, draft.dayIndex, false), skip_dates: [] });
      error = res.error?.message ?? (res.data?.length ? null : "הפעילות כבר לא קיימת (אולי נמחקה ממקום אחר). רעננו את העמוד.");
      if (!error) {
        const del = await supabase.from("activities").delete().eq("parent_id", draft.id!).gte("activity_date", today).neq("activity_date", date);
        if (del.error) error = "הפעילות נשמרה כחד-פעמית, אבל שינויים שלה בשבועות אחרים לא נמחקו: " + del.error.message;
      }
    } else if (draft.kind === "weekcopy" && !draft.repeat && draft.parentId) {
      // שינוי לשבוע אחד של פעילות קבועה, והפעילות בעצם חד-פעמית: הקבועה עצמה הופכת לפעילות בתאריך הזה בלבד
      // (עם הפרטים של השבוע הזה), והשינוי השבועי נמחק — כך נשארים הדיירים הרשומים וההיסטוריה של הפעילות.
      weekly = false;
      const parentId = draft.parentId;
      const res = await updateActivity(supabase, parentId, { ...rowFromDraft(draft, draft.dayIndex, false), skip_dates: [] });
      error = res.error?.message ?? (res.data?.length ? null : "הפעילות הקבועה כבר לא קיימת (אולי נמחקה ממקום אחר). רעננו את העמוד.");
      if (!error) {
        // נוכחות שכבר סומנה בשינוי השבועי עוברת לפעילות (אם יש)
        await supabase.from("activity_attendance").update({ activity_id: parentId }).eq("activity_id", draft.id!);
        const del = await supabase.from("activities").delete().eq("id", draft.id!);
        const later = del.error ? del : await supabase.from("activities").delete().eq("parent_id", parentId).gte("activity_date", today);
        if (later.error) error = "הפעילות נשמרה כחד-פעמית, אבל שינויים שלה בשבועות אחרים לא נמחקו: " + later.error.message;
      }
    } else if (draft.kind === "recurring" && mode === "week") {
      // שינוי רק לשבוע הזה: הקבועה לא מוצגת השבוע, ובמקומה העתק עם התאריך של השבוע
      weekly = false;
      error = await skipWeek(original, weekStart);
      if (!error) {
        const res = await supabase.from("activities").insert({
          ...rowFromDraft(draft, draft.dayIndex, false), department_id: deptId, source: "manual", parent_id: draft.id,
        });
        error = res.error?.message ?? null;
        // ההעתק לא נשמר — מחזירים את הפעילות הקבועה לשבוע הזה
        if (error) await skipWeek({ ...original!, skip_dates: [...(original?.skip_dates ?? []), weekStart] }, weekStart, true);
      }
    } else {
      if (draft.kind === "recurring") weekly = true;
      if (draft.kind === "weekcopy") weekly = false;
      const res = await updateActivity(supabase, draft.id!, { ...rowFromDraft(draft, draft.dayIndex, weekly) });
      error = res.error?.message ?? (res.data?.length ? null : "הפעילות כבר לא קיימת (אולי נמחקה ממקום אחר). רעננו את העמוד.");
    }
    if (error) { setBusy(false); flash("לא נשמר: " + error); return; }

    // מכאן הפעילות עצמה כבר שמורה. אם אחד מהשלבים הבאים נכשל — מודיעים, אבל סוגרים את הטופס וטוענים מחדש,
    // כדי שלחיצה נוספת על "שמירה" לא תיצור את אותה פעילות פעם שנייה.
    let warning: string | null = null;
    if (copyDays.length) {
      const copies = copyDays.filter(i => i !== draft.dayIndex).map(i => ({ ...rowFromDraft(draft, i, weekly), department_id: deptId, source: "manual" }));
      if (copies.length) {
        const res = await insertActivities(supabase, copies);
        if (res.error) warning = "ההעתקה לימים הנוספים לא הצליחה (" + res.error.message + ")";
        createdIds.push(...(res.data ?? []).map((r: any) => String(r.id)));
      }
    }
    if (createdIds.length && registered.length) {
      const res = await supabase.from("activity_participants").upsert(
        createdIds.flatMap(activity_id => registered.map(resident_id => ({ activity_id, resident_id }))), { onConflict: "activity_id,resident_id" },
      );
      if (res.error) warning = (warning ? warning + ", וגם " : "") + "הרישום של הדיירים לא נשמר (" + res.error.message + ")";
    }
    // רשומה וקישור אישי למפעיל/ה נוצרים במסד עצמו כשהפעילות נשמרת
    const instructorName = resolveInstructor(draft.instructor);
    if (instructorName && !instructors.includes(instructorName)) setInstructors(list => [...list, instructorName]);
    setBusy(false);
    flash(
      warning ? "הפעילות נשמרה, אבל " + warning + ". פותחים את הפעילות ומשלימים."
      : assignName && instructorName === assignName ? `${assignName} שויך/ה לפעילות. אפשר לבחור עוד פעילות, או ״סיום השיוך״.`
      : (draft.kind === "recurring" || draft.kind === "weekcopy") && !draft.repeat ? `עכשיו זו פעילות חד-פעמית — מופיעה רק ב-${shortDate(weekDates[draft.dayIndex])}`
      : mode === "week" && draft.kind === "recurring" ? "נשמר לשבוע הזה בלבד" : copyDays.length ? "נשמר והועתק" : "נשמר"
    );
    setDraft(null);
    await loadActivities();
    refreshScreens();
  };

  /** mode: "week" — רק השבוע, "all" — מכל השבועות, "restore" — ביטול שינוי שבועי וחזרה לפעילות הקבועה */
  const deleteDraft = async (mode: "week" | "all" | "restore" = "all", confirmed = false) => {
    if (!draft?.id) return;
    // מחיקה שאי אפשר להחזיר — רק אחרי אישור בטופס (ביטול לשבוע אחד וחזרה לקבוע אפשר לבטל, ולכן בלי שאלה)
    if (mode === "all" && draft.kind !== "weekcopy" && !confirmed) { setAskDelete(true); return; }
    setAskDelete(false);
    setBusy(true);
    const original = rows.find(r => String(r.id) === draft.id);
    let error: string | null = null;
    if (draft.kind === "recurring" && mode === "week") {
      error = await skipWeek(original, weekStart);
    } else if (draft.kind === "weekcopy" && mode === "restore") {
      const parent = rows.find(r => String(r.id) === draft.parentId);
      error = (await supabase.from("activities").delete().eq("id", draft.id)).error?.message ?? null;
      if (!error && parent) error = await skipWeek(parent, weekStart, true);
    } else if (draft.kind === "recurring" && mode === "all") {
      // מחיקה מכל השבועות: גם השינויים לשבועות הבאים נמחקים (מה שכבר עבר נשאר בהיסטוריה)
      error = (await supabase.from("activities").delete().eq("parent_id", draft.id).gte("activity_date", today)).error?.message ?? null;
      if (!error) error = (await supabase.from("activities").delete().eq("id", draft.id)).error?.message ?? null;
    } else {
      error = (await supabase.from("activities").delete().eq("id", draft.id)).error?.message ?? null;
    }
    setBusy(false);
    if (error) { flash("לא נמחק: " + error); return; }
    flash(mode === "restore" ? "חזרה לפעילות הקבועה" : mode === "week" || draft.kind === "weekcopy" ? "בוטל לשבוע הזה" : "נמחק");
    setDraft(null);
    await loadActivities();
    refreshScreens();
  };

  /* ── דיירים רשומים לפעילות שנערכת ── */
  // הרישום נשמר על הפעילות הקבועה; שינוי לשבוע אחד משתמש ברשומים שלה
  const regHome = draft?.id ? (draft.kind === "weekcopy" && draft.parentId ? draft.parentId : draft.id) : null;
  useEffect(() => {
    if (!draft?.id) return;
    const ids = [draft.id, draft.parentId].filter(Boolean) as string[];
    let alive = true;
    setRegistered([]);
    supabase.from("activity_participants").select("resident_id").in("activity_id", ids)
      .then(({ data }) => { if (alive) setRegistered(Array.from(new Set((data ?? []).map((p: any) => String(p.resident_id))))); });
    return () => { alive = false; };
  }, [supabase, draft?.id, draft?.parentId]); // eslint-disable-line react-hooks/exhaustive-deps

  const setRegistration = async (residentIds: string[], on: boolean) => {
    if (!draft || !residentIds.length) return;
    const before = registered;
    setRegistered(on ? Array.from(new Set([...registered, ...residentIds])) : registered.filter(id => !residentIds.includes(id)));
    setRegQuery("");
    if (!regHome) return; // פעילות חדשה — נשמר כשלוחצים "שמירה"
    const res = on
      ? await supabase.from("activity_participants").upsert(residentIds.map(resident_id => ({ activity_id: regHome, resident_id })), { onConflict: "activity_id,resident_id" })
      : await supabase.from("activity_participants").delete().in("activity_id", [draft.id, draft.parentId].filter(Boolean) as string[]).in("resident_id", residentIds);
    if (res.error) { setRegistered(before); flash("הרישום לא נשמר: " + res.error.message); }
    else flash(on ? (residentIds.length > 1 ? `נרשמו ${residentIds.length} דיירים` : "נרשם/ה") : "הוסר/ה מהרישום");
  };

  /* ── נוכחות בפעילות שנבחרה ── */
  useEffect(() => {
    setAttendance(null);
    if (!draft?.id || draft.kind === "new") return;
    const row = rows.find(r => String(r.id) === draft.id);
    const date = draft.kind === "recurring" ? weekDates[draft.originalDayIndex] : row?.activity_date ?? weekDates[draft.dayIndex];
    if (!date || date > today) return;
    let alive = true;
    supabase.from("activity_attendance").select("resident_name").eq("activity_id", draft.id).eq("occurrence_date", date)
      .then(({ data, error }) => { if (alive && !error) setAttendance({ date, names: (data ?? []).map((r: any) => r.resident_name).sort((a: string, b: string) => a.localeCompare(b, "he")) }); });
    return () => { alive = false; };
  }, [supabase, draft?.id, draft?.kind, draft?.originalDayIndex, weekStart, today]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ── שבוע ריק: הפעילויות נשמרו פעם לשבוע אחד ── */
  const dated = useMemo(() => visibleRows.filter(r => r.activity_date && !r.external_uid && !r.parent_id), [visibleRows]);
  const emptyWeek = days.every(d => d.length === 0);
  const templateWeek = useMemo(() => {
    const past = dated.filter(r => r.activity_date! < weekStart);
    if (!emptyWeek || past.length === 0) return null;
    const latest = past.map(r => r.activity_date!).sort().pop()!;
    const ws = weekStartISO(latest);
    const list = past.filter(r => weekStartISO(r.activity_date!) === ws);
    return { weekStart: ws, rows: list };
  }, [emptyWeek, dated, weekStart]);

  /* ── פעילויות קבועות שבוטלו לשבוע הזה (בלי שינוי במקומן) ── */
  const cancelledThisWeek = useMemo(() => visibleRows.filter(r => {
    if (r.activity_date || !r.day_of_week) return false;
    if (dayCodeIndex(r.day_of_week) < 0 || !(r.skip_dates ?? []).includes(weekStart)) return false;
    return !visibleRows.some(c => c.parent_id === r.id && c.activity_date && c.activity_date >= weekDates[0] && c.activity_date <= weekDates[6]);
  }), [visibleRows, weekDates, weekStart]);

  const restoreCancelled = async (r: ActivityRow) => {
    setBusy(true);
    const error = await skipWeek(r, weekStart, true);
    setBusy(false);
    if (error) { flash("לא הוחזר: " + error); return; }
    flash("הפעילות חזרה לשבוע הזה");
    await loadActivities();
    refreshScreens();
  };

  const makeRecurring = async () => {
    if (!templateWeek) return;
    setBusy(true);
    let error: string | null = null;
    for (const r of templateWeek.rows) {
      const res = await supabase.from("activities").update({
        activity_date: null, is_recurring: true, day_of_week: DAY_CODES[dayIndexOf(r.activity_date!)],
      }).eq("id", r.id);
      if (res.error) { error = res.error.message; break; }
    }
    setBusy(false);
    if (error) { flash("לא הצליח: " + error); return; }
    flash("הלוח חוזר מעכשיו כל שבוע");
    await loadActivities();
    refreshScreens();
  };

  const copyTemplateHere = async () => {
    if (!templateWeek || !deptId) return;
    setBusy(true);
    const copies = templateWeek.rows.map(r => {
      const idx = dayIndexOf(r.activity_date!);
      return {
        department_id: deptId, title: r.title, start_time: r.start_time, end_time: r.end_time, location: r.location ?? null,
        instructor_name: r.instructor_name ?? null, day_of_week: DAY_CODES[idx], activity_date: weekDates[idx],
        is_recurring: false, is_active: true, source: "manual",
      };
    });
    const res = await insertActivities(supabase, copies);
    setBusy(false);
    if (res.error) { flash("לא הועתק: " + res.error.message); return; }
    flash("הועתק לשבוע הזה");
    await loadActivities();
    refreshScreens();
  };

  /* ── תצוגה מקדימה ── */
  const [cu, frameRef] = usePreviewCu();
  const previewDays = useMemo(() => {
    if (!draft) return days;
    // הפעילות שנערכת מוצגת כבר במיקום החדש
    const copy = days.map(d => d.filter(a => a.id !== draft.id));
    if (draft.title.trim() || !draft.id) {
      copy[draft.dayIndex] = [...copy[draft.dayIndex], {
        id: draft.id ?? "__draft", title: draft.title || "פעילות חדשה", start: draft.start, end: draft.end,
        location: draft.location, instructor: draft.instructor, dayIndex: draft.dayIndex as BoardActivity["dayIndex"],
        date: draft.repeat && draft.kind !== "weekcopy" ? null : weekDates[draft.dayIndex], recurring: draft.repeat && draft.kind !== "weekcopy", parentId: draft.parentId,
      }].sort((a, b) => a.start.localeCompare(b.start));
    }
    return copy;
  }, [days, draft, weekDates]);

  // "רק הודעות" מפעם = בלי חדשות
  const tickerValue = display.show_ticker && display.ticker_source !== "messages" ? "news" : "off";
  const calendarCount = visibleRows.filter(r => r.external_uid && r.activity_date && r.activity_date >= weekDates[0] && r.activity_date <= weekDates[6]).length;

  if (!dept) {
    if (loadError) return <div dir="rtl" className="m-10 rounded-2xl border border-[#B56262]/40 bg-[#FDE8E1] p-5 text-lg text-[#7a2e22]" role="alert">{loadError}</div>;
    return <div dir="rtl" className="p-10 text-lg text-slate-500">{depts.length ? "בוחרים מחלקה…" : "טוען…"}</div>;
  }

  return (
    <div dir="rtl" className="min-h-screen bg-[#F6F2EE] text-[#3F2F2D]">
      {/* סרגל עליון */}
      <div className="sticky top-0 z-20 flex flex-wrap items-center gap-3 border-b border-[#3F2F2D]/10 bg-[#F6F2EE]/95 px-6 py-3 backdrop-blur">
        <h1 className="text-2xl font-extrabold">לוח שבועי</h1>
        <div className="flex flex-wrap gap-1 rounded-full bg-white p-1">
          {depts.map(d => (
            <button key={d.id} onClick={() => { setDeptId(d.id); router.replace("/admin/weekly?dept=" + encodeURIComponent(d.code)); }}
              className={"rounded-full px-3 py-1.5 text-sm font-semibold transition-colors " + (d.id === deptId ? "bg-[#3F2F2D] text-[#F6F2EE]" : "text-[#3F2F2D]/70 hover:bg-[#E3ECE7]")}>
              {d.name}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1 rounded-full bg-white p-1 text-sm font-semibold">
          <button aria-label="שבוע קודם" onClick={() => setWeekOffset(w => w - 1)} className="rounded-full p-1.5 hover:bg-[#E3ECE7]"><ChevronRight className="h-4 w-4" /></button>
          <span className="min-w-[9.5rem] text-center">
            {weekOffset === 0 ? "השבוע" : weekOffset === 1 ? "שבוע הבא" : weekOffset === -1 ? "שבוע שעבר" : "שבוע"}, {shortDate(weekDates[0])}–{shortDate(weekDates[6])}
          </span>
          <button aria-label="שבוע הבא" onClick={() => setWeekOffset(w => w + 1)} className="rounded-full p-1.5 hover:bg-[#E3ECE7]"><ChevronLeft className="h-4 w-4" /></button>
        </div>

        <div className="ms-auto flex items-center gap-2">
          {loadError && <span className="max-w-[34rem] rounded-full bg-[#FDE8E1] px-3 py-1.5 text-sm font-semibold text-[#7a2e22]" role="alert">{loadError}</span>}
          {status && <span className="max-w-[40rem] rounded-full bg-[#E3ECE7] px-3 py-1.5 text-sm font-semibold text-[#3F2F2D]" role="status" title={status}>{status}</span>}
          <Link href="/admin/calendar"
            className="inline-flex items-center gap-2 rounded-full border border-[#5A826F]/40 bg-white px-4 py-2 text-sm font-semibold text-[#5A826F] hover:bg-[#E3ECE7]">
            <CalendarDays className="h-4 w-4" /> יומן
          </Link>
          {/* הלוח של השבוע שמוצג כאן על דף A4: הדפסה, הורדה (PDF/תמונה), שליחה בוואטסאפ ובמייל */}
          <a href={`/print/board/${encodeURIComponent(dept.code)}?week=${weekStart}`} target="_blank" rel="noopener"
            className="inline-flex items-center gap-2 rounded-full border border-[#5A826F]/40 bg-white px-4 py-2 text-sm font-semibold text-[#5A826F] hover:bg-[#E3ECE7]">
            <Printer className="h-4 w-4" /> הדפסה ושליחה
          </a>
          <Link href={"/display/" + dept.code} target="_blank"
            className="inline-flex items-center gap-2 rounded-full bg-[#3F2F2D] px-4 py-2 text-sm font-semibold text-[#F6F2EE] hover:bg-[#3F2F2D]/90">
            <ExternalLink className="h-4 w-4" /> פתיחת המסך
          </Link>
        </div>
      </div>

      <div className="grid gap-6 p-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        {/* תצוגה מקדימה — בדיוק כמו בטלוויזיה */}
        <div className="min-w-0">
          <div className="mb-3 flex items-center gap-2 text-sm">
            {(["weekly", "daily", "menuToday", "menu"] as ViewKind[]).map(k => (
              <button key={k} onClick={() => setView(k)}
                className={"rounded-full px-3 py-1.5 font-semibold " + (view === k ? "bg-[#3F2F2D] text-[#F6F2EE]" : "bg-white text-[#3F2F2D]/70 hover:bg-[#E3ECE7]")}>
                {k === "weekly" ? "לוח שבועי" : k === "daily" ? "היום" : k === "menuToday" ? "תפריט היום" : "תפריט שבועי"}
              </button>
            ))}
            {view === "weekly" && (
              <button type="button" onClick={() => setAsScreen(v => !v)} aria-pressed={asScreen}
                className={"rounded-full px-3 py-1.5 font-semibold ring-1 ring-[#3F2F2D]/15 " + (asScreen ? "bg-[#FAB822] text-[#3F2F2D]" : "bg-white text-[#3F2F2D]/70 hover:bg-[#FDF0CC]")}>
                {asScreen ? "חזרה לעריכה" : "כמו במסך (בלי עריכה)"}
              </button>
            )}
            <span className="ms-auto text-[#3F2F2D]/60">
              {view === "weekly" && !asScreen ? "לוחצים על פעילות כדי לערוך, או על ״+ הוספה״" : "כך זה ייראה במסך במחלקה"}
              {calendarCount > 0 && <span className="ms-3 whitespace-nowrap"><CalendarDays className="inline h-4 w-4 align-[-3px] text-[#5A826F]" /> {calendarCount} מהיומן</span>}
            </span>
          </div>
          {assignName && (
            <div className="mb-3 flex flex-wrap items-center gap-3 rounded-2xl bg-[#E3ECE7] p-4 text-[15px]" role="status">
              <Users className="h-5 w-5 shrink-0 text-[#5A826F]" />
              <span className="min-w-0 flex-1">
                משייכים את <b>{assignName}</b>: לוחצים על פעילות בלוח, או על ״+ הוספה״ לפעילות חדשה. בפעילות בוחרים גם אילו דיירים רשומים, ושומרים.
              </span>
              <button onClick={endAssign} className="rounded-xl bg-[#3F2F2D] px-3.5 py-2 text-sm font-semibold text-[#F6F2EE] hover:bg-[#3F2F2D]/90">סיום השיוך</button>
            </div>
          )}
          {templateWeek && (
            <div className="mb-3 flex flex-wrap items-center gap-3 rounded-2xl bg-[#FDF0CC] p-4 text-[15px]">
              <span className="min-w-0 flex-1">
                בשבוע הזה אין פעילויות בלוח. בשבוע של {shortDate(templateWeek.weekStart)} נשמרו {templateWeek.rows.length} פעילויות לשבוע אחד בלבד.
              </span>
              <button onClick={makeRecurring} disabled={busy}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#3F2F2D] px-3.5 py-2 text-sm font-semibold text-[#F6F2EE] hover:bg-[#3F2F2D]/90 disabled:opacity-60">
                <Repeat className="h-4 w-4" /> להפוך ללוח קבוע שחוזר כל שבוע
              </button>
              <button onClick={copyTemplateHere} disabled={busy}
                className="rounded-xl border border-[#3F2F2D]/20 bg-white px-3.5 py-2 text-sm font-semibold hover:bg-[#F6F2EE] disabled:opacity-60">
                להעתיק רק לשבוע הזה
              </button>
            </div>
          )}
          <div ref={frameRef} className="relative w-full overflow-hidden rounded-2xl shadow-[0_10px_40px_rgba(63,47,45,0.15)] ring-1 ring-[#3F2F2D]/10" style={{ aspectRatio: "16 / 9" }}>
            <DepartmentDisplay
              department={{ id: dept.id, name: dept.name, color: dept.color }}
              weekDates={weekDates}
              days={previewDays}
              settings={display}
              board={board}
              topic={previewTopic}
              menu={menuFromRows(menuRows)}
              menuNotes={menuNotesFromRows(menuRows)}
              news={["כאן יופיעו כותרות החדשות של N12"]}
              media={[]}
              embeddedCu={cu}
              iconConfig={iconConfig}
              fixedView={view}
              editor={view === "weekly" && !asScreen ? { selectedId: draft?.id ?? (draft ? "__draft" : null), onSelect: openActivity, onAdd: openNew } : undefined}
            />
          </div>

          {cancelledThisWeek.length > 0 && (
            <div className="mt-3 rounded-2xl bg-white p-4 text-sm shadow-sm">
              <div className="mb-2 font-bold">פעילויות קבועות שבוטלו השבוע</div>
              <ul className="space-y-1.5">
                {cancelledThisWeek.map(r => (
                  <li key={r.id} className="flex items-center justify-between gap-3">
                    <span className="min-w-0 truncate">
                      <span className="font-semibold">{r.title}</span>
                      <span className="text-[#3F2F2D]/60">, יום {DAY_NAMES[dayCodeIndex(r.day_of_week!)]} {String(r.start_time ?? "").slice(0, 5)}</span>
                    </span>
                    <button onClick={() => restoreCancelled(r)} disabled={busy}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1 font-semibold text-[#5A826F] hover:bg-[#E3ECE7] disabled:opacity-60">
                      <Undo2 className="h-4 w-4" /> החזרה
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        {/* לוח צד */}
        <aside className="space-y-4">
          {draft ? (
            <section className="rounded-2xl bg-white p-5 shadow-sm">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-lg font-bold">{draft.id ? "עריכת פעילות" : "פעילות חדשה"}</h2>
                <button onClick={() => setDraft(null)} aria-label="סגירה" className="rounded-full p-1.5 hover:bg-[#E3ECE7]"><X className="h-4 w-4" /></button>
              </div>

              {draft.kind === "recurring" && (
                <p className="mb-4 rounded-xl bg-[#F6F2EE] p-3 text-sm leading-relaxed">
                  <Repeat className="me-1 inline h-4 w-4 align-[-3px] text-[#5A826F]" />
                  פעילות קבועה — חוזרת כל שבוע. אפשר לשנות רק לשבוע הזה, או לכל השבועות. אם היא בעצם חד-פעמית — בוחרים ב״חזרה״ למטה את התאריך שלה.
                </p>
              )}
              {draft.kind === "weekcopy" && (
                <p className="mb-4 rounded-xl bg-[#FDF0CC] p-3 text-sm leading-relaxed">
                  שינוי לשבוע הזה בלבד. בשבוע הבא חוזרת הפעילות הקבועה. אם היא בעצם חד-פעמית — בוחרים ב״חזרה״ למטה את התאריך שלה.
                </p>
              )}

              <div className="space-y-3">
                <Field label="שם הפעילות">
                  <input autoFocus value={draft.title} onChange={e => setDraft({ ...draft, title: e.target.value })} className={inputCls} placeholder="למשל: ערב שירה" />
                </Field>
                {viewStyle(display, board, "weekly").icons > 0 && draft.title.trim() && (
                  <Field label="אייקון">
                    <ActivityIconPicker supabase={supabase} title={draft.title} config={iconConfig} onSaved={setIconConfig} />
                  </Field>
                )}
                <Field label="יום">
                  <div className="grid grid-cols-7 gap-1">
                    {DAY_NAMES.map((n, i) => (
                      <button key={i} type="button" onClick={() => setDraft({ ...draft, dayIndex: i })}
                        className={"rounded-lg py-1.5 text-sm font-semibold " + (draft.dayIndex === i ? "bg-[#3F2F2D] text-[#F6F2EE]" : "bg-[#F6F2EE] hover:bg-[#E3ECE7]")}>
                        {DAY_CODES[i]}
                      </button>
                    ))}
                  </div>
                </Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="שעת התחלה"><input type="time" aria-label="שעת התחלה" value={draft.start} onChange={e => setDraft({ ...draft, start: e.target.value })} className={inputCls} /></Field>
                  <Field label="שעת סיום (לא חובה)"><input type="time" aria-label="שעת סיום" value={draft.end} onChange={e => setDraft({ ...draft, end: e.target.value })} className={inputCls} /></Field>
                </div>
                <Field label="מקום">
                  <input value={draft.location} onChange={e => setDraft({ ...draft, location: e.target.value })} className={inputCls} placeholder="למשל: לובי מרכזי" list="weekly-locations" />
                  <datalist id="weekly-locations">
                    {Array.from(new Set(visibleRows.map(r => r.location).filter(Boolean))).map(l => <option key={l!} value={l!} />)}
                  </datalist>
                </Field>
                <Field label="מפעיל/ה">
                  <InstructorSelect value={draft.instructor} choices={instructorChoices}
                    onChange={v => setDraft({ ...draft, instructor: v })} onAddNew={goAddInstructor} />
                  {assignName && cleanName(draft.instructor) === assignName && draft.id && (
                    <p className="mt-1 text-xs font-semibold text-[#5A826F]">שומרים כדי לשייך את {assignName} לפעילות הזו.</p>
                  )}
                </Field>
                {(draft.kind === "new" || draft.kind === "oneoff" || draft.kind === "recurring" || (draft.kind === "weekcopy" && !!draft.parentId)) && <Field label="חזרה">
                  <div className="grid grid-cols-2 gap-1 rounded-xl bg-[#F6F2EE] p-1 text-sm font-semibold">
                    <button type="button" onClick={() => setDraft({ ...draft, repeat: true })} className={"rounded-lg py-2 " + (draft.repeat ? "bg-white shadow-sm" : "text-[#3F2F2D]/60")}>כל שבוע</button>
                    <button type="button" onClick={() => setDraft({ ...draft, repeat: false })} className={"rounded-lg py-2 " + (!draft.repeat ? "bg-white shadow-sm" : "text-[#3F2F2D]/60")}>רק ב-{shortDate(weekDates[draft.dayIndex])}</button>
                  </div>
                </Field>}
                <Field label="להעתיק גם לימים">
                  <div className="grid grid-cols-7 gap-1">
                    {DAY_NAMES.map((n, i) => (
                      <button key={i} type="button" disabled={i === draft.dayIndex}
                        onClick={() => setCopyDays(c => c.includes(i) ? c.filter(x => x !== i) : [...c, i])}
                        className={"rounded-lg py-1.5 text-sm font-semibold disabled:opacity-30 " + (copyDays.includes(i) ? "bg-[#5A826F] text-white" : "bg-[#F6F2EE] hover:bg-[#E3ECE7]")}>
                        {DAY_CODES[i]}
                      </button>
                    ))}
                  </div>
                </Field>
              </div>

              <ResidentsField
                title={draft.title}
                instructor={draft.instructor}
                residents={residents}
                registered={registered}
                query={regQuery}
                onQuery={setRegQuery}
                isNew={!draft.id}
                sharedWithRecurring={draft.kind === "weekcopy" || draft.kind === "recurring"}
                onChange={setRegistration}
              />

              {attendance && (
                <div className="mt-4 rounded-xl bg-[#E3ECE7] p-3 text-sm">
                  <div className="mb-1 flex items-center gap-1.5 font-bold text-[#375044]">
                    <Users className="h-4 w-4" />
                    {attendance.names.length ? `השתתפו ב-${shortDate(attendance.date)}: ${attendance.names.length}` : `עוד לא סומנה נוכחות ל-${shortDate(attendance.date)}`}
                  </div>
                  {attendance.names.length > 0 && <p className="leading-relaxed">{attendance.names.join(", ")}</p>}
                  {!attendance.names.length && <p className="text-[#3F2F2D]/65">המפעיל/ה מסמן/ת מי השתתף בעמוד האישי שלו/ה.</p>}
                </div>
              )}

              {(draft.kind === "recurring" || draft.kind === "weekcopy") && !draft.repeat ? (
                <div className="mt-5 space-y-2">
                  <p className="rounded-xl bg-[#FDF0CC] p-3 text-sm leading-relaxed">
                    הפעילות תופיע רק ב-{shortDate(weekDates[draft.dayIndex])}, ותצא מכל שאר השבועות.
                  </p>
                  <button onClick={() => saveDraft()} disabled={busy}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#3F2F2D] py-2.5 font-semibold text-[#F6F2EE] hover:bg-[#3F2F2D]/90 disabled:opacity-60">
                    {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />} שמירה כפעילות חד-פעמית
                  </button>
                </div>
              ) : draft.kind === "recurring" ? (
                <div className="mt-5 space-y-2">
                  <div className="grid grid-cols-2 gap-2">
                    <button onClick={() => saveDraft("week")} disabled={busy}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#3F2F2D] py-2.5 text-sm font-semibold text-[#F6F2EE] hover:bg-[#3F2F2D]/90 disabled:opacity-60">
                      {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />} שמירה לשבוע הזה
                    </button>
                    <button onClick={() => saveDraft("all")} disabled={busy}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#5A826F] py-2.5 text-sm font-semibold text-white hover:bg-[#5A826F]/90 disabled:opacity-60">
                      <Repeat className="h-4 w-4" /> שמירה לכל השבועות
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button onClick={() => deleteDraft("week")} disabled={busy}
                      className="inline-flex items-center justify-center gap-1 rounded-xl border border-[#B56262]/30 py-2 text-sm font-semibold text-[#9e4f4f] hover:bg-[#FDE8E1] disabled:opacity-60">
                      <X className="h-4 w-4" /> ביטול השבוע
                    </button>
                    <button onClick={() => deleteDraft("all")} disabled={busy}
                      className="inline-flex items-center justify-center gap-1 rounded-xl border border-[#B56262]/30 py-2 text-sm font-semibold text-[#9e4f4f] hover:bg-[#FDE8E1] disabled:opacity-60">
                      <Trash2 className="h-4 w-4" /> מחיקה מכל השבועות
                    </button>
                  </div>
                </div>
              ) : (
                <div className="mt-5 flex flex-wrap items-center gap-2">
                  <button onClick={() => saveDraft()} disabled={busy}
                    className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#3F2F2D] py-2.5 font-semibold text-[#F6F2EE] hover:bg-[#3F2F2D]/90 disabled:opacity-60">
                    {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : copyDays.length ? <Copy className="h-4 w-4" /> : <Check className="h-4 w-4" />}
                    {copyDays.length ? `שמירה והעתקה ל-${copyDays.length} ימים` : "שמירה"}
                  </button>
                  {draft.kind === "weekcopy" && (
                    <button onClick={() => deleteDraft("restore")} disabled={busy}
                      className="inline-flex items-center gap-1 rounded-xl border border-[#3F2F2D]/15 px-3 py-2.5 text-sm font-semibold hover:bg-[#F6F2EE] disabled:opacity-60">
                      <Undo2 className="h-4 w-4" /> חזרה לקבוע
                    </button>
                  )}
                  {draft.id && (
                    <button onClick={() => deleteDraft()} disabled={busy}
                      className="inline-flex items-center gap-1 rounded-xl border border-[#B56262]/30 px-3 py-2.5 text-sm font-semibold text-[#9e4f4f] hover:bg-[#FDE8E1] disabled:opacity-60">
                      <Trash2 className="h-4 w-4" /> {draft.kind === "weekcopy" ? "ביטול השבוע" : "מחיקה"}
                    </button>
                  )}
                </div>
              )}
              {askDelete && draft.id && (
                <div role="alertdialog" aria-label="אישור מחיקה" className="mt-3 rounded-xl border border-[#B56262]/30 bg-[#FDE8E1] p-3 text-sm">
                  <p className="mb-2 font-semibold text-[#7a2e22]">
                    {draft.kind === "recurring"
                      ? `למחוק את «${draft.title}» מכל השבועות? הרישום של הדיירים לפעילות יימחק יחד איתה.`
                      : `למחוק את «${draft.title}»?`}
                  </p>
                  <div className="flex gap-2">
                    <button onClick={() => deleteDraft("all", true)} disabled={busy}
                      className="rounded-xl bg-[#9e4f4f] px-4 py-2 font-semibold text-white hover:bg-[#9e4f4f]/90 disabled:opacity-60">כן, למחוק</button>
                    <button onClick={() => setAskDelete(false)} disabled={busy}
                      className="rounded-xl border border-[#3F2F2D]/15 bg-white px-4 py-2 font-semibold hover:bg-[#F6F2EE] disabled:opacity-60">ביטול</button>
                  </div>
                </div>
              )}
            </section>
          ) : (
            <>
              <TopicCard supabase={supabase} deptId={dept.id} weekStart={weekStart} onPreview={setPreviewTopic} />

              <section className="rounded-2xl bg-white p-5 shadow-sm">
                <h2 className="mb-1 text-lg font-bold">מה רואים בלוח</h2>
                <p className="mb-3 text-sm text-[#3F2F2D]/60">כל שינוי נשמר מיד ומופיע במסך.</p>
                <Field label="סגנון הלוח">
                  <div className="grid grid-cols-2 gap-1 rounded-xl bg-[#F6F2EE] p-1 text-sm font-semibold" role="radiogroup" aria-label="סגנון הלוח">
                    {([["columns", "עמודה לכל יום", "כל הפעילויות של היום ברשימה"], ["grid", "טבלה לפי שעות", "שורות של שעות, מנוחת צהריים באמצע"]] as const).map(([v, label, hint]) => {
                      const on = (board.layout ?? "columns") === v;
                      return (
                        <button key={v} type="button" role="radio" aria-checked={on}
                          onClick={() => { setBoard({ layout: v }); setView("weekly"); setAsScreen(false); }}
                          className={"rounded-lg px-2 py-2 text-start " + (on ? "bg-white shadow-sm" : "text-[#3F2F2D]/60 hover:bg-white/60")}>
                          <span className="block">{label}</span>
                          <span className="block text-xs font-normal text-[#3F2F2D]/55">{hint}</span>
                        </button>
                      );
                    })}
                  </div>
                </Field>
                {board.layout === "grid" && (() => {
                  // השורות שהלוח מחשב לבד מהפעילויות של השבוע — מוצגות כהצעה
                  const auto = gridRows(previewDays.flat(), { ...board, grid_slots: "", grid_afternoon: "" });
                  return (
                    <div className="mt-3 grid gap-3 sm:grid-cols-2">
                      <Field label="שעות השורות בבוקר">
                        <input key={"slots-" + (board.grid_slots ?? "")} className={inputCls} dir="ltr" defaultValue={board.grid_slots ?? ""}
                          placeholder={formatSlots(auto.morning) || "09:30-10:30, 11:00-12:00"}
                          onBlur={e => { const v = e.target.value.trim(); setBoard({ grid_slots: v ? formatSlots(parseSlots(v)) : "" }); }} />
                      </Field>
                      <Field label="שעות אחר הצהריים">
                        <input key={"pm-" + (board.grid_afternoon ?? "")} className={inputCls} dir="ltr" defaultValue={board.grid_afternoon ?? ""}
                          placeholder={auto.afternoon ? slotLabel(auto.afternoon) : "16:00-18:00"}
                          onBlur={e => { const v = e.target.value.trim(); const s = parseSlots(v)[0]; setBoard({ grid_afternoon: s ? slotLabel(s) : "" }); }} />
                      </Field>
                      <p className="text-xs text-[#3F2F2D]/55 sm:col-span-2">ריק = לפי הפעילויות (מוצג באפור). כל פעילות נכנסת לשורה של השעה שלה; פעילות שמתחילה בשעה אחרת — השעה שלה כתובה בקטן. כש״שעת סיום״ מסומנת למטה — על כל פעילות עם שעת סיום כתובות השעות שלה.</p>
                      <p className="text-xs text-[#3F2F2D]/55 sm:col-span-2">בתצוגה המקדימה: לחיצה על פעילות פותחת את העריכה שלה (שם, מי, איפה, מתי), ו־״+ הוספה״ בכל משבצת מוסיף פעילות ביום ובשעה של המשבצת.</p>
                    </div>
                  );
                })()}
                <Field label="ימים">
                  <div className="grid grid-cols-7 gap-1">
                    {DAY_NAMES.map((n, i) => {
                      const on = board.days.includes(i);
                      return (
                        <button key={i} type="button" aria-pressed={on}
                          onClick={() => setBoard({ days: on ? board.days.filter(x => x !== i) : [...board.days, i].sort() })}
                          className={"rounded-lg py-1.5 text-sm font-semibold " + (on ? "bg-[#3F2F2D] text-[#F6F2EE]" : "bg-[#F6F2EE] text-[#3F2F2D]/50")}>
                          {DAY_CODES[i]}
                        </button>
                      );
                    })}
                  </div>
                </Field>
                <div className="mt-3 divide-y divide-[#3F2F2D]/10">
                  <Toggle label="מקום הפעילות" on={board.show_location} onChange={v => setBoard({ show_location: v })} />
                  <Toggle label="שם המפעיל/ה" on={board.show_instructor} onChange={v => setBoard({ show_instructor: v })} />
                  <Toggle label="שעת סיום" on={board.show_end_time} onChange={v => setBoard({ show_end_time: v })} />
                  <Toggle label="נושא השבוע" on={board.show_topic} onChange={v => setBoard({ show_topic: v })} />
                  <Toggle label="ימים שעברו בצבע חלש" on={board.dim_past_days} onChange={v => setBoard({ dim_past_days: v })} />
                  <Toggle label="להסתיר ימים בלי פעילויות" on={board.hide_empty_days} onChange={v => setBoard({ hide_empty_days: v })} />
                  <Toggle label="חגים וערבי חג (בלי פעילויות קבועות)" on={board.show_holidays !== false} onChange={v => setBoard({ show_holidays: v })} />
                  <Toggle label="כניסת שבת וצאת שבת" on={board.show_shabbat_times !== false} onChange={v => setBoard({ show_shabbat_times: v })} />
                </div>
                {board.show_holidays !== false && (
                  <p className="mt-2 text-xs text-[#3F2F2D]/55">בחג ובערב חג הפעילויות הקבועות לא מוצגות במסך. פעילות שתוסיפו לתאריך עצמו, או שמגיעה מהיומן — תוצג.</p>
                )}
                {board.show_shabbat_times !== false && (
                  <Field label="זמני שבת לפי העיר" className="mt-3">
                    <select value={shabbatCity(board.shabbat_city).id} className={inputCls}
                      onChange={e => setBoard({ shabbat_city: e.target.value })}>
                      {SHABBAT_CITIES.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                  </Field>
                )}
              </section>

              {/* גודל כתב ואייקונים — לכל תצוגה בנפרד */}
              <section className="rounded-2xl bg-white p-5 shadow-sm">
                <h2 className="mb-1 text-lg font-bold">גודל כתב ואייקונים</h2>
                <p className="mb-3 text-sm text-[#3F2F2D]/60">לכל תצוגה בנפרד. לחיצה על שם התצוגה מראה אותה בתצוגה המקדימה.</p>
                <div className="space-y-3">
                  {STYLED_VIEWS.map(({ key: k, label, max }) => {
                    const cur = viewStyle(display, board, k);
                    const setLook = (patch: ViewStyle) => saveDisplay({ ...display, view_style: { ...display.view_style, [k]: { ...cur, ...display.view_style?.[k], ...patch } } });
                    const isDefault = !display.view_style?.[k];
                    return (
                      <div key={k} className={"rounded-xl p-3 " + (view === k ? "bg-[#E3ECE7]" : "bg-[#F6F2EE]")}>
                        <div className="mb-2 flex items-center justify-between gap-2">
                          <button type="button" onClick={() => setView(k as ViewKind)} className="font-bold hover:underline">{label}</button>
                          {!isDefault && (
                            <button type="button" onClick={() => saveDisplay({ ...display, view_style: Object.fromEntries(Object.entries(display.view_style ?? {}).filter(([x]) => x !== k)) as DisplaySettings["view_style"] })}
                              className="text-xs font-semibold text-[#5A826F] hover:underline">חזרה לרגיל</button>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                          <div className="flex items-center gap-1.5" role="group" aria-label={`גודל הכתב — ${label}`}>
                            <span className="me-1 text-sm text-[#3F2F2D]/65">כתב</span>
                            <button type="button" aria-label="הקטנת הכתב" disabled={cur.text <= TEXT_SCALE_MIN}
                              onClick={() => { setView(k as ViewKind); setLook({ text: clampScale(cur.text - TEXT_SCALE_STEP, max) }); }}
                              className="grid h-8 w-8 place-items-center rounded-lg bg-white shadow-sm hover:bg-[#E3ECE7] disabled:opacity-40"><Minus className="h-4 w-4" /></button>
                            <span className="w-12 text-center text-sm font-bold tabular-nums">{Math.round(cur.text * 100)}%</span>
                            <button type="button" aria-label="הגדלת הכתב" disabled={cur.text >= max}
                              onClick={() => { setView(k as ViewKind); setLook({ text: clampScale(cur.text + TEXT_SCALE_STEP, max) }); }}
                              className="grid h-8 w-8 place-items-center rounded-lg bg-white shadow-sm hover:bg-[#E3ECE7] disabled:opacity-40"><Plus className="h-4 w-4" /></button>
                            <button type="button" disabled={cur.text >= max}
                              onClick={() => { setView(k as ViewKind); setLook({ text: max }); }}
                              className="ms-1 rounded-lg bg-[#3F2F2D] px-2.5 py-1.5 text-xs font-semibold text-[#F6F2EE] hover:bg-[#3F2F2D]/90 disabled:opacity-40">הכי גדול</button>
                          </div>
                          <div className="flex items-center gap-1.5" role="group" aria-label={`גודל האייקונים — ${label}`}>
                            <span className="me-1 text-sm text-[#3F2F2D]/65">אייקונים</span>
                            <div className="flex gap-0.5 rounded-lg bg-white/70 p-0.5 text-xs font-semibold">
                              {ICON_SCALES.map(o => (
                                <button key={o.value} type="button" aria-pressed={cur.icons === o.value}
                                  onClick={() => { setView(k as ViewKind); setLook({ icons: o.value }); }}
                                  className={"rounded-md px-2 py-1.5 " + (cur.icons === o.value ? "bg-[#3F2F2D] text-[#F6F2EE]" : "text-[#3F2F2D]/70 hover:bg-white")}>
                                  {o.label}
                                </button>
                              ))}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
                <p className="mt-3 text-xs text-[#3F2F2D]/55">
                  הכתב ממלא את המסך לבד. כל צעד מעל 100% מפנה לו עוד מקום — רווחים קטנים יותר, כותרות ימים צרות, האייקון בצד ויום בלי פעילויות צר — בלי להסתיר ימים או פרטים.
                  {" "}<Link href="/admin/icons" className="font-semibold text-[#5A826F] hover:underline">עריכת האייקונים והתמונות</Link>
                </p>
              </section>

              <section className="rounded-2xl bg-white p-5 shadow-sm">
                <h2 className="mb-3 text-lg font-bold">סבב המסך</h2>
                <div className="divide-y divide-[#3F2F2D]/10">
                  <Toggle label="1. לוח שבועי" on={display.show_weekly} onChange={v => saveDisplay({ ...display, show_weekly: v })} />
                  <Toggle label="2. היום (עכשיו ובהמשך)" on={display.show_daily} onChange={v => saveDisplay({ ...display, show_daily: v })} />
                  <Toggle label="3. מודעה (כתב ותמונות מתחלפות)" on={display.show_notice !== false} onChange={v => saveDisplay({ ...display, show_notice: v })} />
                  <Toggle label="4. פיזיותרפיה (מי מוזמן היום)" on={display.show_physio !== false} onChange={v => saveDisplay({ ...display, show_physio: v })} />
                  <Toggle label="5. תפריט היום" on={display.show_menu_today !== false} onChange={v => saveDisplay({ ...display, show_menu_today: v })} />
                  <Toggle label="6. תפריט שבועי" on={display.show_menu} onChange={v => saveDisplay({ ...display, show_menu: v })} />
                  <Toggle label="7. תמונות וקבצים" on={display.show_media} onChange={v => saveDisplay({ ...display, show_media: v })} />
                </div>
                <div className="mt-3 grid grid-cols-2 gap-3">
                  <Field label="כל תצוגה (שניות)">
                    <input type="number" min={5} max={120} value={display.view_interval_seconds}
                      onChange={e => setDisplay({ ...display, view_interval_seconds: Number(e.target.value) })}
                      onBlur={() => saveDisplay({ ...display, view_interval_seconds: Math.max(5, Math.min(120, Number(display.view_interval_seconds) || 20)) })}
                      className={inputCls} />
                  </Field>
                  <Field label="שורת רצה">
                    <select value={tickerValue} className={inputCls}
                      onChange={e => {
                        const v = e.target.value;
                        saveDisplay(v === "off" ? { ...display, show_ticker: false } : { ...display, show_ticker: true, ticker_source: "news" });
                      }}>
                      {TICKER_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                    </select>
                  </Field>
                </div>
                <p className="mt-3 text-xs text-[#3F2F2D]/55">
                  המודעה והתמונות — ב<Link className="underline" href={"/admin/display-settings/" + dept.code}>הגדרות מחלקה</Link>.
                  כותרות קשות מ-N12 מסוננות אוטומטית.
                </p>
              </section>
            </>
          )}
        </aside>
      </div>
    </div>
  );
}

/** דיירים רשומים לפעילות: הסרה, הוספה בחיפוש, והצעות לפי כרטיס הדייר */
function ResidentsField({ title, instructor, residents, registered, query, onQuery, isNew, sharedWithRecurring, onChange }: {
  title: string;
  instructor: string;
  residents: DeptResident[];
  registered: string[];
  query: string;
  onQuery: (v: string) => void;
  isNew: boolean;
  sharedWithRecurring: boolean;
  onChange: (residentIds: string[], on: boolean) => void;
}) {
  const reg = residents.filter(r => registered.includes(r.id));
  const suggested = cleanName(title).length >= 2 || cleanName(instructor)
    ? residents.filter(r => !registered.includes(r.id) && matchesActivity(title, r, instructor))
    : [];
  const q = cleanName(query);
  const found = q ? residents.filter(r => !registered.includes(r.id) && (r.name.includes(q) || (r.room_number ?? "") === q)).slice(0, 8) : [];

  return (
    <section className="mt-4 rounded-xl border border-[#3F2F2D]/10 p-3" aria-label="דיירים רשומים">
      <h3 className="mb-2 flex items-center gap-1.5 font-bold">
        <Users className="h-4 w-4 text-[#5A826F]" /> דיירים רשומים
        {reg.length > 0 && <span className="font-semibold text-[#3F2F2D]/55">({reg.length})</span>}
      </h3>

      {residents.length === 0 ? (
        <p className="text-sm text-[#3F2F2D]/60">
          אין עדיין דיירים במחלקה. מוסיפים ב<Link href="/admin/residents" className="font-semibold text-[#5A826F] underline">דיירים</Link>.
        </p>
      ) : (
        <>
          {reg.length ? (
            <ul className="mb-2 flex flex-wrap gap-1.5">
              {reg.map(r => (
                <li key={r.id} className="inline-flex items-center gap-1 rounded-full bg-[#E3ECE7] py-1 pe-1 ps-2.5 text-sm">
                  {r.name}
                  <button type="button" aria-label={"הסרת " + r.name + " מהרישום"} onClick={() => onChange([r.id], false)}
                    className="rounded-full p-0.5 text-[#3F2F2D]/60 hover:bg-white hover:text-[#9e4f4f]">
                    <X className="h-3.5 w-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mb-2 text-sm text-[#3F2F2D]/60">עוד אין רשומים. בסימון הנוכחות יופיעו כל דיירי המחלקה.</p>
          )}

          {suggested.length > 0 && (
            <div className="mb-2 rounded-lg bg-[#FDF0CC] p-2.5 text-sm">
              <div className="mb-1.5">לפי כרטיס הדייר, מתאימים לפעילות הזו:</div>
              <div className="flex flex-wrap gap-1.5">
                {suggested.map(r => (
                  <button key={r.id} type="button" onClick={() => onChange([r.id], true)}
                    className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 font-semibold hover:bg-[#E3ECE7]">
                    <Plus className="h-3.5 w-3.5" /> {r.name}
                  </button>
                ))}
              </div>
              {suggested.length > 1 && (
                <button type="button" onClick={() => onChange(suggested.map(r => r.id), true)}
                  className="mt-2 font-semibold text-[#5A826F] hover:underline">
                  לרשום את כל ה-{suggested.length}
                </button>
              )}
            </div>
          )}

          <input value={query} onChange={e => onQuery(e.target.value)} className={inputCls}
            placeholder="הוספת דייר/ת: שם או מספר חדר" aria-label="חיפוש דייר/ת להוספה" />
          {found.length > 0 && (
            <ul className="mt-1 overflow-hidden rounded-xl border border-[#3F2F2D]/10">
              {found.map(r => (
                <li key={r.id}>
                  <button type="button" onClick={() => onChange([r.id], true)}
                    className="flex w-full items-center justify-between gap-2 px-3 py-2 text-right text-sm hover:bg-[#E3ECE7]">
                    <span className="font-semibold">{r.name}</span>
                    {r.room_number && <span className="text-[#3F2F2D]/55">חדר {r.room_number}</span>}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {q && found.length === 0 && <p className="mt-1 text-sm text-[#3F2F2D]/55">לא נמצא/ה דייר/ת כזה/זו במחלקה, או שכבר רשום/ה.</p>}
          <p className="mt-2 text-xs text-[#3F2F2D]/55">
            {isNew ? "הרשומים יישמרו יחד עם הפעילות." : sharedWithRecurring ? "נשמר מיד, ומשותף לכל השבועות של הפעילות." : "נשמר מיד."}
            {" "}הרשומים מופיעים ראשונים אצל המפעיל/ה בסימון הנוכחות.
          </p>
        </>
      )}
    </section>
  );
}
