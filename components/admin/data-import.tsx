"use client";

// ייבוא מוכן מראש: מחלקות, לוחות פעילות, נושאי שבוע ותפריט — מקובץ JSON בתיקייה public/imports.
// /admin/import?file=<שם הקובץ בלי .json>. קודם מוצג מה ייעשה, ורק אחרי לחיצה הנתונים נכתבים — עם החיבור של המנהל.
// - פעילות שכבר קיימת (באותו תאריך, שעה ושם — או פעילות קבועה שמופיעה באותו שבוע) לא נוספת שוב.
// - נושא שבוע שכבר מופיע (מהתוכנית השנתית או משינוי למחלקה) לא נשמר שוב.
// - תפריט: זהה לאחד התפריטים הקבועים — משוכפל ממנו; יש הבדל — נכתב מהקובץ, כתפריט חד-פעמי לשבוע.
//   התפריטים הקבועים עצמם לא משתנים.
// - תוכנית נושאים שנתית: נושא לכל שבוע. נושא שכבר היה בתוכנית (בשנה קודמת) מקבל את אותה תמונה.

import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { DAY_CODES, MEALS, MENU_NOTES, addDaysISO, dayCodeIndex, weekStartISO, type Meal } from "@/lib/week";
import { TEMPLATE_WEEKS, loadMenuTemplates, type MenuTemplate } from "@/lib/menu-templates";
import { insertActivities } from "@/lib/activities-db";
import { refreshDepartmentScreens } from "@/lib/screens";
import { signalScreens } from "@/lib/screen-signals";
import { resolveInstructorName } from "@/components/admin/instructor-select";

type ImportActivity = { dept: string; date: string; start: string; end?: string | null; title: string; instructor?: string | null; location?: string | null };
type ImportFile = {
  title?: string;
  departments?: Array<{ code: string; name: string; color?: string }>;
  activities?: ImportActivity[];
  topics?: Array<{ dept: string; week: string; title: string }>;
  menu?: { week: string; days: Record<string, Partial<Record<Meal, string[]>>>; notes?: string[] };
  /** תוכנית הנושאים השנתית (לכל המחלקות) */
  annualTopics?: Array<{ week: string; title: string; description?: string | null }>;
};

type Dept = { id: string; name: string; code: string };
type Row = {
  id: string; department_id: string; title: string; start_time: string | null; day_of_week: string | null;
  activity_date: string | null; is_recurring: boolean | null; is_active: boolean | null; skip_dates: string[] | null;
};
type MenuRowDb = { week_start: string; day_index: number; meal: string; items: string | null };
type PlanRow = { week_start: string; title: string; description: string | null; image_url: string | null };
type AnnualPlan = {
  week: string; title: string; description: string | null; current: PlanRow | null;
  image: string | null; imageFrom: string | null; action: "skip" | "insert" | "update";
};

const DAY_NAMES = ["ראשון", "שני", "שלישי", "רביעי", "חמישי", "שישי", "שבת"];
const MEAL_NAMES: Record<Meal, string> = { wake: "השכמה", breakfast: "בוקר", snack_am: "עשר", lunch: "צהריים", snack_pm: "ארבע", dinner: "ערב" };

/** שם להשוואה: בלי רווחים כפולים, בלי סימני פיסוק שלא משנים את המשמעות */
const norm = (s: string) => s.replace(/[׳`]/g, "'").replace(/[״״]/g, '"').replace(/[:\-–—]/g, " ")
  .replace(/\s*([/,+])\s*/g, "$1").replace(/\s+/g, " ").trim();
const dayIndexOf = (iso: string) => new Date(iso + "T12:00:00Z").getUTCDay();
const hhmm = (t: string | null | undefined) => String(t ?? "").slice(0, 5);
const shortD = (iso: string) => `${Number(iso.slice(8, 10))}.${Number(iso.slice(5, 7))}`;

/** תוכן תא בתפריט להשוואה */
const cellKey = (lines: string[] | undefined) => (lines ?? []).map(norm).filter(Boolean).join("\n");
/** נושא להשוואה (לתמונה מהתוכנית הקודמת): בלי גרשיים ובלי "חג" בהתחלה */
const topicKey = (s: string) => norm(s).replace(/["']/g, "").replace(/^חג\s+/, "");
const fullD = (iso: string) => `${Number(iso.slice(8, 10))}.${Number(iso.slice(5, 7))}.${iso.slice(2, 4)}`;

type ActPlan = ImportActivity & { status: "new" | "exists"; why?: string };
type TopicPlan = { dept: string; week: string; title: string; current: string | null; action: "skip" | "insert" | "update"; overrideId?: string };
type MenuDiff = { day: number; meal: Meal; file: string; other: string };
type MenuPlan = {
  week: string;
  best: { template: MenuTemplate; diffs: MenuDiff[] } | null;
  currentDiffs: MenuDiff[] | null; // null — אין עדיין תפריט בשבוע
  mode: "template" | "file";
};

export default function DataImport() {
  const supabase = useMemo(() => createClient(), []);
  const search = useSearchParams();
  const fileName = (search.get("file") ?? "").replace(/[^a-zA-Z0-9_.-]/g, "");

  const [file, setFile] = useState<ImportFile | null>(null);
  const [depts, setDepts] = useState<Dept[]>([]);
  const [acts, setActs] = useState<ActPlan[]>([]);
  const [topics, setTopics] = useState<TopicPlan[]>([]);
  const [menu, setMenu] = useState<MenuPlan | null>(null);
  const [annual, setAnnual] = useState<AnnualPlan[]>([]);
  const [templateRows, setTemplateRows] = useState<MenuRowDb[]>([]);
  const [instructors, setInstructors] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [log, setLog] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  /* ── תצוגה מקדימה: מה קיים כבר ומה ייכתב ── */
  useEffect(() => {
    if (!fileName) { setError("חסר שם קובץ: /admin/import?file=..."); return; }
    let alive = true;
    (async () => {
      const res = await fetch(`/imports/${fileName}.json`, { cache: "no-store" });
      if (!res.ok) throw new Error("הקובץ לא נמצא");
      const f = (await res.json()) as ImportFile;

      const { data: deptRows, error: de } = await supabase.from("departments").select("id, name, code");
      if (de) throw new Error("המחלקות לא נטענו: " + de.message);
      const all = (deptRows ?? []) as Dept[];
      const byCode = new Map(all.map(d => [d.code, d]));

      // מפעילים שמורים — כדי שהשמות ייכתבו כמו ברשימת המפעילים
      const { data: inst } = await supabase.from("instructors").select("name, is_active");
      const names = (inst ?? []).filter((i: any) => i.is_active !== false).map((i: any) => String(i.name ?? "").trim()).filter(Boolean);

      // הפעילויות הקיימות במחלקות הקיימות
      const ids = Array.from(new Set((f.activities ?? []).map(a => byCode.get(a.dept)?.id).filter(Boolean))) as string[];
      const existing: Row[] = [];
      for (const id of ids) {
        for (let from = 0; ; from += 1000) {
          const { data, error: ae } = await supabase.from("activities")
            .select("id, department_id, title, start_time, day_of_week, activity_date, is_recurring, is_active, skip_dates")
            .eq("department_id", id).order("id").range(from, from + 999);
          if (ae) throw new Error("הפעילויות לא נטענו: " + ae.message);
          existing.push(...((data ?? []) as Row[]));
          if (!data || data.length < 1000) break;
        }
      }

      const plans: ActPlan[] = (f.activities ?? []).map(a => {
        const dept = byCode.get(a.dept);
        if (!dept) return { ...a, status: "new" };
        const idx = dayIndexOf(a.date);
        const week = weekStartISO(a.date);
        const t = norm(a.title);
        const same = (title: string) => { const e = norm(title); return e === t || e.startsWith(t) || t.startsWith(e); };
        const hit = existing.find(r => r.department_id === dept.id && r.is_active !== false && hhmm(r.start_time) === a.start && same(r.title) && (
          r.activity_date === a.date ||
          (!r.activity_date && r.day_of_week && dayCodeIndex(r.day_of_week) === idx && !(r.skip_dates ?? []).includes(week))
        ));
        return hit ? { ...a, status: "exists", why: hit.activity_date ? "כבר בלוח בתאריך הזה" : "פעילות קבועה שכבר מופיעה" } : { ...a, status: "new" };
      });

      // נושאי השבוע: מה מוצג היום בכל שבוע
      const topicPlans: TopicPlan[] = [];
      for (const tp of f.topics ?? []) {
        const dept = byCode.get(tp.dept);
        const weekEnd = addDaysISO(tp.week, 6);
        const plan = await supabase.from("annual_topics").select("title").gte("week_start", tp.week).lte("week_start", weekEnd).limit(1).maybeSingle();
        const ov = dept
          ? await supabase.from("weekly_topics").select("id, title").eq("department_id", dept.id).eq("is_active", true)
              .gte("week_start", tp.week).lte("week_start", weekEnd).limit(1).maybeSingle()
          : { data: null };
        const current = (ov.data?.title as string | undefined)?.trim() || (plan.data?.title as string | undefined)?.trim() || null;
        const action = current && norm(current) === norm(tp.title) ? "skip" : ov.data ? "update" : "insert";
        topicPlans.push({ ...tp, current, action, overrideId: ov.data ? String(ov.data.id) : undefined });
      }

      // התפריט: מול התפריטים הקבועים ומול מה שכבר יש בשבוע
      let menuPlan: MenuPlan | null = null;
      let tRows: MenuRowDb[] = [];
      if (f.menu) {
        const templates = (await loadMenuTemplates(supabase)) ?? [];
        const { data: tr } = await supabase.from("weekly_menus").select("week_start, day_index, meal, items").in("week_start", TEMPLATE_WEEKS);
        const { data: cr } = await supabase.from("weekly_menus").select("week_start, day_index, meal, items").eq("week_start", f.menu.week);
        tRows = (tr ?? []) as MenuRowDb[];
        const cell = (rows: MenuRowDb[], week: string, d: number, meal: Meal) =>
          cellKey(String(rows.find(r => r.week_start === week && r.day_index === d && r.meal === meal)?.items ?? "").split("\n"));
        const diffsAgainst = (rows: MenuRowDb[], week: string): MenuDiff[] => {
          const out: MenuDiff[] = [];
          for (let d = 0; d < 7; d++) for (const meal of MEALS) {
            const a = cellKey(f.menu!.days[String(d)]?.[meal]);
            const b = cell(rows, week, d, meal);
            if (a !== b) out.push({ day: d, meal, file: a, other: b });
          }
          return out;
        };
        let best: MenuPlan["best"] = null;
        for (const t of templates) {
          const diffs = diffsAgainst(tRows, t.week);
          if (!best || diffs.length < best.diffs.length) best = { template: t, diffs };
        }
        const cur = (cr ?? []) as MenuRowDb[];
        const hasCurrent = cur.some(r => (MEALS as readonly string[]).includes(r.meal) && String(r.items ?? "").trim());
        menuPlan = {
          week: f.menu.week,
          best,
          currentDiffs: hasCurrent ? diffsAgainst(cur, f.menu.week) : null,
          mode: best && best.diffs.length === 0 ? "template" : "file",
        };
      }

      // תוכנית הנושאים השנתית: מה כבר כתוב בכל שבוע, ואיזו תמונה הייתה לאותו נושא קודם
      const annualPlans: AnnualPlan[] = [];
      if (f.annualTopics?.length) {
        const all: PlanRow[] = [];
        for (let from = 0; ; from += 1000) {
          const { data, error: pe } = await supabase.from("annual_topics").select("week_start, title, description, image_url").order("week_start").range(from, from + 999);
          if (pe) throw new Error("התוכנית השנתית לא נטענה: " + pe.message);
          all.push(...((data ?? []) as PlanRow[]));
          if (!data || data.length < 1000) break;
        }
        const byWeek = new Map(all.map(r => [r.week_start, r]));
        // אותו נושא — אותה תמונה (מהשבוע האחרון שבו הנושא הופיע עם תמונה)
        const imageByTopic = new Map<string, { url: string; week: string }>();
        for (const r of all) if (r.image_url && String(r.title ?? "").trim()) imageByTopic.set(topicKey(r.title), { url: r.image_url, week: r.week_start });
        for (const t of f.annualTopics) {
          const week = weekStartISO(t.week);
          const title = t.title.trim();
          const description = t.description?.trim() || null;
          const current = byWeek.get(week) ?? null;
          const sameTitle = !!current && topicKey(current.title) === topicKey(title);
          // שני נושאים באותו שבוע ("יום כיפור וסוכות") — התמונה של הראשון שהיה בתוכנית
          const found = imageByTopic.get(topicKey(title))
            ?? title.split(/\s+ו(?=\S)/).map(part => imageByTopic.get(topicKey(part))).find(Boolean)
            ?? null;
          const keep = sameTitle && current?.image_url ? current.image_url : null;
          const image = keep ?? found?.url ?? null;
          const action: AnnualPlan["action"] = sameTitle && (current!.description ?? null) === description && (keep || !found) ? "skip" : current ? "update" : "insert";
          annualPlans.push({ week, title, description, current, image, imageFrom: keep ? week : found?.week ?? null, action });
        }
      }

      if (!alive) return;
      setFile(f);
      setAnnual(annualPlans);
      setDepts(all);
      setInstructors(names);
      setActs(plans);
      setTopics(topicPlans);
      setMenu(menuPlan);
      setTemplateRows(tRows);
    })().catch(e => { if (alive) setError(e instanceof Error ? e.message : String(e)); });
    return () => { alive = false; };
  }, [supabase, fileName]);

  const byCode = useMemo(() => new Map(depts.map(d => [d.code, d])), [depts]);
  const newActs = acts.filter(a => a.status === "new");

  /* ── כתיבה ── */
  async function run() {
    if (!file || busy) return;
    setBusy(true);
    const out: string[] = [];
    const say = (s: string) => { out.push(s); setLog([...out]); };
    try {
      // מחלקות חדשות (וההגדרות של המסך שלהן)
      const codes = new Map(byCode);
      for (const d of file.departments ?? []) {
        if (codes.has(d.code)) { say(`מחלקה "${d.name}" — כבר קיימת`); continue; }
        const { data, error: e } = await supabase.from("departments").insert({ name: d.name, code: d.code, color: d.color ?? "#3B82F6" }).select("id, name, code").single();
        if (e || !data) throw new Error(`המחלקה "${d.name}" לא נוצרה: ${e?.message ?? ""}`);
        await supabase.from("screen_settings").insert({ department_id: data.id });
        codes.set(d.code, data as Dept);
        say(`נוצרה מחלקה "${d.name}" (קוד ${d.code})`);
      }

      // פעילויות — רק מה שעוד לא קיים
      const rows = newActs.map(a => {
        const dept = codes.get(a.dept);
        if (!dept) throw new Error(`אין מחלקה עם הקוד ${a.dept}`);
        const idx = dayIndexOf(a.date);
        return {
          department_id: dept.id, title: a.title.trim(), start_time: a.start, end_time: a.end || null,
          location: a.location?.trim() || null,
          instructor_name: a.instructor ? resolveInstructorName(a.instructor, instructors) || null : null,
          day_of_week: DAY_CODES[idx], activity_date: a.date, is_recurring: false, is_active: true, source: "manual",
        };
      });
      for (let i = 0; i < rows.length; i += 50) {
        const { error: e } = await insertActivities(supabase, rows.slice(i, i + 50));
        if (e) throw new Error("הפעילויות לא נשמרו: " + e.message);
      }
      if (acts.length) say(`נוספו ${rows.length} פעילויות` + (acts.length - rows.length ? ` (${acts.length - rows.length} כבר היו בלוח)` : ""));

      // תוכנית הנושאים השנתית
      if (annual.length) {
        const now = new Date().toISOString();
        const save = annual.filter(a => a.action !== "skip")
          .map(a => ({ week_start: a.week, title: a.title, description: a.description, image_url: a.image, updated_at: now }));
        for (let i = 0; i < save.length; i += 100) {
          const { error: e } = await supabase.from("annual_topics").upsert(save.slice(i, i + 100), { onConflict: "home_id,week_start" });
          if (e) throw new Error("תוכנית הנושאים לא נשמרה: " + e.message);
        }
        const ins = annual.filter(a => a.action === "insert").length, upd = annual.filter(a => a.action === "update").length;
        say(`תוכנית הנושאים: ${ins} שבועות נוספו` + (upd ? `, ${upd} עודכנו` : "") + (annual.length - ins - upd ? `, ${annual.length - ins - upd} כבר היו` : "")
          + ` · ${annual.filter(a => a.image).length} עם תמונה`);
      }

      // נושאי שבוע
      for (const t of topics) {
        if (t.action === "skip") continue;
        const dept = codes.get(t.dept);
        if (!dept) continue;
        const row = { title: t.title.trim(), description: null, image_url: null, is_active: true };
        const { error: e } = t.action === "update" && t.overrideId
          ? await supabase.from("weekly_topics").update(row).eq("id", t.overrideId)
          : await supabase.from("weekly_topics").insert({ ...row, department_id: dept.id, week_start: t.week });
        if (e) throw new Error("נושא השבוע לא נשמר: " + e.message);
        say(`נושא השבוע ${shortD(t.week)} ב"${dept.name}": ${t.title}`);
      }

      // תפריט
      if (file.menu && menu) {
        const week = file.menu.week;
        const upserts: Array<{ week_start: string; day_index: number; meal: string; items: string; updated_at: string }> = [];
        const now = new Date().toISOString();
        if (menu.mode === "template" && menu.best) {
          const src = menu.best.template.week;
          for (let d = 0; d < 7; d++) {
            for (const meal of MEALS) {
              const items = String(templateRows.find(r => r.week_start === src && r.day_index === d && r.meal === meal)?.items ?? "");
              upserts.push({ week_start: week, day_index: d, meal, items, updated_at: now });
            }
          }
          const notes = templateRows.find(r => r.week_start === src && r.day_index === 0 && r.meal === MENU_NOTES)?.items;
          upserts.push({ week_start: week, day_index: 0, meal: MENU_NOTES, items: String(notes ?? (file.menu.notes ?? []).join("\n")), updated_at: now });
        } else {
          for (let d = 0; d < 7; d++) {
            for (const meal of MEALS) {
              upserts.push({ week_start: week, day_index: d, meal, items: (file.menu.days[String(d)]?.[meal] ?? []).join("\n"), updated_at: now });
            }
          }
          upserts.push({ week_start: week, day_index: 0, meal: MENU_NOTES, items: (file.menu.notes ?? []).join("\n"), updated_at: now });
        }
        const { error: e } = await supabase.from("weekly_menus").upsert(upserts, { onConflict: "home_id,week_start,day_index,meal" });
        if (e) throw new Error("התפריט לא נשמר: " + e.message);
        signalScreens(supabase, [week]);
        say(menu.mode === "template" && menu.best
          ? `התפריט לשבוע ${shortD(week)} שוכפל מהתפריט הקבוע "${menu.best.template.name}" (זהה לקובץ)`
          : `התפריט לשבוע ${shortD(week)} נכתב מהקובץ, כתפריט חד-פעמי לשבוע (התפריטים הקבועים לא השתנו)`);
      }

      // המסכים של המחלקות מתעדכנים מיד
      for (const code of new Set([...(file.activities ?? []).map(a => a.dept), ...(file.topics ?? []).map(t => t.dept)])) {
        refreshDepartmentScreens(supabase, codes.get(code)?.id);
      }
      say("הסתיים בהצלחה ✓");
      setDone(true);
    } catch (e) {
      say("שגיאה: " + (e instanceof Error ? e.message : String(e)));
    } finally {
      setBusy(false);
    }
  }

  if (error) return <main className="p-6 text-lg" dir="rtl">לא נטען: {error}</main>;
  if (!file) return <main className="p-6 text-lg" dir="rtl">טוען…</main>;

  const byDeptWeek = new Map<string, ActPlan[]>();
  for (const a of acts) {
    const k = `${a.dept}|${weekStartISO(a.date)}`;
    byDeptWeek.set(k, [...(byDeptWeek.get(k) ?? []), a]);
  }

  return (
    <main className="mx-auto max-w-4xl space-y-6 p-6 text-[#3F2F2D]" dir="rtl">
      <h1 className="text-2xl font-extrabold">ייבוא: {file.title ?? fileName}</h1>

      {(file.departments ?? []).length > 0 && <section className="rounded-2xl bg-white p-5">
        <h2 className="mb-2 text-lg font-bold">מחלקות</h2>
        <ul className="space-y-1">
          {(file.departments ?? []).map(d => (
            <li key={d.code}>{d.name} (קוד {d.code}) — {byCode.has(d.code) ? "קיימת" : "תיווצר"}</li>
          ))}
        </ul>
      </section>}

      {acts.length > 0 && <section className="rounded-2xl bg-white p-5">
        <h2 className="mb-2 text-lg font-bold">פעילויות: {newActs.length} חדשות, {acts.length - newActs.length} כבר בלוח</h2>
        {Array.from(byDeptWeek.entries()).map(([k, list]) => {
          const [code, week] = k.split("|");
          return (
            <div key={k} className="mb-3">
              <h3 className="font-bold">{byCode.get(code)?.name ?? (file.departments ?? []).find(d => d.code === code)?.name ?? code} — שבוע {shortD(week)}</h3>
              <ul className="ps-4 text-[15px]">
                {list.map((a, i) => (
                  <li key={i} className={a.status === "exists" ? "text-[#3F2F2D]/45" : ""}>
                    {DAY_NAMES[dayIndexOf(a.date)]} {shortD(a.date)} {a.start} — {a.title}
                    {a.instructor ? ` · ${a.instructor}` : ""}{a.location ? ` · ${a.location}` : ""}
                    {a.status === "exists" ? ` (${a.why}, לא תתווסף)` : ""}
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </section>}

      {annual.length > 0 && (
        <section className="rounded-2xl bg-white p-5">
          <h2 className="mb-1 text-lg font-bold">
            תוכנית הנושאים: {annual.filter(a => a.action === "insert").length} חדשים
            {annual.some(a => a.action === "update") && `, ${annual.filter(a => a.action === "update").length} יוחלפו`}
            {annual.some(a => a.action === "skip") && `, ${annual.filter(a => a.action === "skip").length} כבר בתוכנית`}
          </h2>
          <p className="mb-3 text-sm text-[#3F2F2D]/65">{annual.filter(a => a.image).length} עם תמונה של אותו נושא מהתוכנית הקודמת · {annual.filter(a => !a.image).length} בלי תמונה</p>
          <ul className="space-y-1.5 text-[15px]">
            {annual.map(a => (
              <li key={a.week} className={"flex items-center gap-2 " + (a.action === "skip" ? "text-[#3F2F2D]/45" : "")}>
                {a.image ? <img src={a.image} alt="" className="h-8 w-8 shrink-0 rounded-md object-cover" /> : <span className="h-8 w-8 shrink-0 rounded-md bg-[#F6F2EE]" />}
                <span className="w-20 shrink-0 tabular-nums" dir="ltr">{fullD(a.week)}</span>
                <span>
                  <b>{a.title}</b>
                  {a.description ? ` · ${a.description}` : ""}
                  {a.action === "update" && a.current ? ` (במקום: ${a.current.title})` : ""}
                  {a.action === "skip" ? " — כבר בתוכנית" : ""}
                  {!a.image ? " — בלי תמונה" : a.imageFrom && a.imageFrom !== a.week ? ` — התמונה מ-${fullD(a.imageFrom)}` : ""}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {topics.length > 0 && (
        <section className="rounded-2xl bg-white p-5">
          <h2 className="mb-2 text-lg font-bold">נושא השבוע</h2>
          <ul className="space-y-1">
            {topics.map((t, i) => (
              <li key={i}>
                {byCode.get(t.dept)?.name ?? (file.departments ?? []).find(d => d.code === t.dept)?.name ?? t.dept}, שבוע {shortD(t.week)}: {t.title} —{" "}
                {t.action === "skip" ? "כבר מופיע (לא ישתנה)" : `מוצג היום: ${t.current ?? "אין"} → יוחלף לשבוע הזה במחלקה`}
              </li>
            ))}
          </ul>
        </section>
      )}

      {menu && (
        <section className="rounded-2xl bg-white p-5">
          <h2 className="mb-2 text-lg font-bold">תפריט לשבוע {shortD(menu.week)}</h2>
          {menu.best ? (
            <p>
              הכי דומה לתפריט הקבוע &quot;{menu.best.template.name}&quot;: {menu.best.diffs.length === 0 ? "זהה לגמרי" : `${menu.best.diffs.length} תאים שונים`}.
            </p>
          ) : <p>אין תפריטים קבועים.</p>}
          <p className="font-semibold">
            {menu.mode === "template" ? "ישוכפל מהתפריט הקבוע." : "ייכתב מהקובץ, כתפריט חד-פעמי לשבוע הזה."}
          </p>
          {menu.best && menu.best.diffs.length > 0 && (
            <details open className="mt-2">
              <summary className="cursor-pointer font-semibold">ההבדלים מול &quot;{menu.best.template.name}&quot;</summary>
              <ul className="mt-2 space-y-2 text-[14px]">
                {menu.best.diffs.map((d, i) => (
                  <li key={i} className="rounded-lg bg-[#F6F2EE] p-2">
                    <b>{DAY_NAMES[d.day]} · {MEAL_NAMES[d.meal]}</b>
                    <div>בקובץ: {d.file.replace(/\n/g, " | ") || "—"}</div>
                    <div>בתפריט הקבוע: {d.other.replace(/\n/g, " | ") || "—"}</div>
                  </li>
                ))}
              </ul>
            </details>
          )}
          <p className="mt-2 text-[15px]">
            {menu.currentDiffs === null ? "בשבוע הזה עוד אין תפריט." : menu.currentDiffs.length === 0 ? "התפריט שכבר בשבוע הזה זהה לקובץ." : `בשבוע הזה כבר יש תפריט, עם ${menu.currentDiffs.length} תאים שונים מהקובץ — יוחלף.`}
          </p>
        </section>
      )}

      <section className="rounded-2xl bg-white p-5">
        <button type="button" onClick={run} disabled={busy || done}
          className="rounded-full bg-[#3F2F2D] px-6 py-3 text-lg font-bold text-[#F6F2EE] disabled:opacity-50">
          {busy ? "מייבא…" : done ? "יובא" : "ייבוא"}
        </button>
        {log.length > 0 && (
          <ul role="status" className="mt-3 space-y-1 text-[15px]">
            {log.map((l, i) => <li key={i}>{l}</li>)}
          </ul>
        )}
      </section>
    </main>
  );
}
