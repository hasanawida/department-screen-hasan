"use client";

// לוח הזמנים של הפיזיותרפיה — מי מוזמן לטיפול, משעה עד שעה.
// מה שנשמר כאן מופיע מיד במסך הפיזיותרפיה, ובמסך של כל מחלקה (מי מהמחלקה מוזמן היום).

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";
import { createLinkClient } from "@/lib/supabase/link-client";
import { signalTable } from "@/lib/screen-signals";
import PhysioBoard, { type PhysioAppt } from "@/components/display/physio-board";
import { Card, Field, ScreenFrame, btnGhost, btnPrimary, inputCls, textareaCls, usePreviewCu } from "@/components/admin/brand-ui";
import { DAY_NAMES, addDaysISO, dayIndexOf, israelDateISO, shortDate, toMinutes } from "@/lib/week";
import { useHomeBrand } from "@/components/brand/home-brand";
import { withParam } from "@/lib/homes";

type Dept = { id: string; name: string; code: string | null; color?: string | null };
/** "" — כל המחלקות; NO_DEPT — בלי מחלקה; אחרת — מזהה מחלקה */
const NO_DEPT = "__none";
type Resident = { id: string; name: string; department_id: string | null };
type Row = {
  id: string; appt_date: string; start_time: string; end_time?: string | null;
  resident_name: string; resident_id: string | null; department_id: string | null; note: string | null;
  /** הגיע/ה לטיפול: true / false, או null — עוד לא סומן */
  attended?: boolean | null;
};
type Form = { id: string | null; start: string; end: string; name: string; department_id: string; note: string };

const EMPTY_FORM: Form = { id: null, start: "", end: "", name: "", department_id: "", note: "" };
const DEFAULT_MINUTES = 30;

const hm = (t: string | null | undefined) => String(t ?? "").slice(0, 5);
const fromMinutes = (m: number) => String(Math.floor(m / 60) % 24).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0");
const range = (start: string, end?: string | null) => (end ? `${start}–${end}` : start);

function normalize(s: string) {
  return s.replace(/["'׳״`]/g, "").replace(/\s+/g, " ").trim();
}

function pad(h: string, m: string) {
  return String(Number(h)).padStart(2, "0") + ":" + m;
}

/** "08:30-09:15 שרה כהן, כיאן" או "08:30 שרה כהן" ← שורה אחת ברשימה מודבקת */
function parseLine(line: string, depts: Dept[], isResident: (name: string) => boolean = () => false) {
  const r = line.match(/(\d{1,2})[:.](\d{2})\s*(?:[-–—]|עד)\s*(\d{1,2})[:.](\d{2})/);
  const s = r ?? line.match(/(\d{1,2})[:.](\d{2})/);
  if (!s) return null;
  if (Number(s[1]) > 23 || Number(s[2]) > 59) return null;
  const start = pad(s[1], s[2]);
  let end = "";
  if (r) {
    if (Number(r[3]) > 23 || Number(r[4]) > 59) return null;
    end = pad(r[3], r[4]);
    if (toMinutes(end) <= toMinutes(start)) end = "";
  }
  let rest = (line.slice(0, s.index) + " " + line.slice((s.index ?? 0) + s[0].length)).trim();
  const tidy = (t: string) => normalize(t.replace(/^[\s\-–—,:|.]+|[\s\-–—,:|.]+$/g, ""));
  let department_id = "";
  // שם שמופיע ברשימת הדיירים כמו שהוא — לא מפרקים אותו. המחלקה מזוהה רק בסוף השורה ("שרה כהן, כיאן"):
  // פעם היא זוהתה בכל מקום, ודיירת בשם "יסמין לוי" נרשמה כ"לוי" במחלקת יסמין.
  if (!isResident(tidy(rest))) {
    for (const d of [...depts].sort((a, b) => b.name.length - a.name.length)) {
      const at = rest.lastIndexOf(d.name);
      if (at <= 0 || tidy(rest.slice(at + d.name.length))) continue; // לא בסוף השורה
      const before = rest.slice(0, at).replace(/(מחלקת|מחלקה)\s*$/, "");
      if (!/[\s,|\-–—]$/.test(before) || !tidy(before)) continue;   // חלק ממילה אחרת, או שלא נשאר שם
      department_id = d.id;
      rest = before;
      break;
    }
  }
  const name = tidy(rest);
  if (!name) return null;
  return { start, end, name, department_id };
}

/** כתיבה שעובדת גם לפני שנוספה עמודת end_time (שומרת בלי שעת סיום) */
async function writeAppointments(
  supabase: SupabaseClient,
  op: { insert: Record<string, unknown>[] } | { update: Record<string, unknown>; id: string },
) {
  const run = (strip: boolean) => {
    const clean = (r: Record<string, unknown>) => { if (!strip) return r; const { end_time, ...rest } = r; return rest; };
    return "insert" in op
      ? supabase.from("physio_appointments").insert(op.insert.map(clean))
      : supabase.from("physio_appointments").update(clean(op.update)).eq("id", op.id);
  };
  let res = await run(false);
  let endTimeMissing = false;
  if (res.error && /end_time/.test(res.error.message)) { endTimeMissing = true; res = await run(true); }
  // מסך הפיזיותרפיה ומסכי המחלקות מתעדכנים תוך שניות
  if (!res.error) signalTable(supabase, "physio_appointments");
  return { error: res.error, endTimeMissing };
}

const NOT_LOADED = "הרשימה של היום לא נטענה. בדקו את החיבור ולחצו \"ניסיון נוסף\" לפני שמוסיפים טיפולים.";

/** linkToken — כשהעמוד נפתח בקישור האישי של הפיזיותרפיה: הנתונים עוברים דרך השרת (lib/supabase/link-client) */
export default function PhysioEditor({ screenUrl, linkToken }: { screenUrl?: string; linkToken?: string }) {
  // הלוח של בית האבות הזה (‎/physio?home=…‎)
  const home = useHomeBrand();
  const screenBase = screenUrl ? withParam(screenUrl, "home", home?.code) : null;
  const supabase = useMemo<SupabaseClient>(() => (linkToken ? createLinkClient(linkToken) : createClient()), [linkToken]);
  const today = israelDateISO();
  const [date, setDate] = useState(today);
  const [rows, setRows] = useState<Row[]>([]);
  const [depts, setDepts] = useState<Dept[]>([]);
  const [residents, setResidents] = useState<Resident[]>([]);
  // הרשימה של היום לא נטענה (תקלת חיבור): לא מוסיפים ולא מעתיקים על "יום ריק" — כך נוצרו טיפולים כפולים
  const [loadFailed, setLoadFailed] = useState(false);
  const [form, setForm] = useState<Form>(EMPTY_FORM);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [paste, setPaste] = useState("");
  const [showPaste, setShowPaste] = useState(false);
  const [deptFilter, setDeptFilter] = useState("");
  const [copied, setCopied] = useState("");
  // זימון לטיפולים, או סימון נוכחות (מי הגיע) — הנוכחות לא מוצגת במסך
  const [tab, setTab] = useState<"summons" | "attendance">("summons");
  // שם שלא ברשימת הדיירים (נכתב ידנית)
  const [otherName, setOtherName] = useState(false);
  const [cu, frameRef] = usePreviewCu();

  // המחלקות והדיירים. אם לא נטענו — לא עורכים (בלי רשימת הדיירים, טיפול נשמר בלי דייר/ת ובלי מחלקה)
  const [baseFailed, setBaseFailed] = useState(false);
  const loadBase = useCallback(async () => {
    const [d, r] = await Promise.all([
      supabase.from("departments").select("id, name, code, color").order("name"),
      supabase.from("residents").select("id, name, department_id").eq("is_active", true).order("name").limit(5000),
    ]);
    if (d.error || r.error) { setBaseFailed(true); return; }
    setBaseFailed(false);
    setDepts((d.data ?? []) as Dept[]);
    setResidents((r.data ?? []) as Resident[]);
  }, [supabase]);
  useEffect(() => { loadBase(); }, [loadBase]);

  const loadId = useRef(0);
  const load = useCallback(async () => {
    const id = ++loadId.current;
    const { data, error } = await supabase.from("physio_appointments").select("*").eq("appt_date", date).order("start_time");
    if (id !== loadId.current) return; // החליפו תאריך בינתיים
    if (error) { setLoadFailed(true); setRows([]); return; }
    setLoadFailed(false);
    setRows((data ?? []) as Row[]);
  }, [supabase, date]);

  useEffect(() => { load(); setForm({ ...EMPTY_FORM, department_id: deptFilter && deptFilter !== NO_DEPT ? deptFilter : "" }); }, [load]); // eslint-disable-line react-hooks/exhaustive-deps

  /** מעבר בין מחלקות: טיפול חדש נרשם למחלקה שנבחרה */
  function chooseDept(id: string) {
    setDeptFilter(id);
    // כמו בחירת מחלקה בטופס: דייר/ה ממחלקה אחרת יורד/ת מהבחירה
    if (!form.id) pickDept(id && id !== NO_DEPT ? id : "");
  }
  const notLoaded = loadFailed || baseFailed;
  const inFilter = (deptId: string | null) => !deptFilter || (deptFilter === NO_DEPT ? !deptId : deptId === deptFilter);

  const deptName = (id: string | null) => (id ? depts.find(d => d.id === id)?.name ?? null : null);
  /** הדייר לפי השם — קודם במחלקה שנבחרה */
  const findResident = (name: string, dept?: string | null) =>
    (dept ? residents.find(r => normalize(r.name) === normalize(name) && r.department_id === dept) : undefined)
    ?? residents.find(r => normalize(r.name) === normalize(name)) ?? null;

  /** בחירת דייר מהרשימה (לפי המחלקה שנבחרה) */
  function pickResident(value: string) {
    if (value === "__other") { setOtherName(true); setForm(f => ({ ...f, name: "" })); return; }
    setOtherName(false);
    const r = residents.find(x => x.id === value);
    setForm(f => ({ ...f, name: r?.name ?? "", department_id: r?.department_id ?? f.department_id }));
  }
  /** החלפת מחלקה בטופס: דייר שלא במחלקה החדשה יורד מהבחירה */
  function pickDept(id: string) {
    setForm(f => {
      const r = findResident(f.name);
      const keep = otherName || !f.name || !r || !id || r.department_id === id;
      return { ...f, department_id: id, name: keep ? f.name : "" };
    });
  }
  /** פתיחת טיפול קיים לעריכה */
  function openRow(r: Row) {
    // המחלקה — זו שהדייר/ת נמצא/ת בה עכשיו (אם עבר/ה מחלקה מאז שהטיפול נרשם, השמירה מתקנת גם את הטיפול)
    const resident = residents.find(x => x.id === r.resident_id) ?? findResident(r.resident_name);
    setForm({ id: r.id, start: hm(r.start_time), end: r.end_time ? hm(r.end_time) : "", name: r.resident_name, department_id: resident?.department_id ?? r.department_id ?? "", note: r.note ?? "" });
    setOtherName(!resident);
  }

  /** שינוי שעת ההתחלה מזיז גם את שעת הסיום, ושומר על משך הטיפול */
  function setStart(start: string) {
    setForm(f => {
      if (!start) return { ...f, start };
      const duration = f.start && f.end ? toMinutes(f.end) - toMinutes(f.start) : DEFAULT_MINUTES;
      return { ...f, start, end: fromMinutes(toMinutes(start) + (duration > 0 ? duration : DEFAULT_MINUTES)) };
    });
  }

  async function save() {
    setError(""); setNotice("");
    if (!form.name.trim()) { setError("בוחרים דייר/ה מהרשימה (או כותבים שם)"); return; }
    if (!form.start) { setError("צריך שעת התחלה"); return; }
    if (form.end && toMinutes(form.end) <= toMinutes(form.start)) { setError("שעת הסיום צריכה להיות אחרי שעת ההתחלה"); return; }
    if (notLoaded) { setError(NOT_LOADED); return; }
    setBusy(true);
    const r = otherName ? null : findResident(form.name, form.department_id) ?? findResident(form.name);
    const row = {
      appt_date: date,
      start_time: form.start,
      end_time: form.end || null,
      resident_name: form.name.trim(),
      resident_id: r?.id ?? null,
      // דייר/ת מהרשימה — תמיד במחלקה שלו/ה (כך הטיפול מופיע במסך של המחלקה הנכונה)
      department_id: r?.department_id || form.department_id || null,
      note: form.note.trim() || null,
    };
    const res = await writeAppointments(supabase, form.id ? { update: row, id: form.id } : { insert: [row] });
    setBusy(false);
    if (res.error) { setError("לא נשמר: " + res.error.message); return; }
    if (res.endTimeMissing) setNotice("נשמר בלי שעת הסיום — צריך להריץ את scripts/011_physio_end_time.sql ב-Supabase.");
    // הוספה רצופה: הטיפול הבא מתחיל כשהקודם נגמר, באותו משך ובאותה מחלקה
    setOtherName(false);
    if (form.id) { setForm({ ...EMPTY_FORM, department_id: deptFilter && deptFilter !== NO_DEPT ? deptFilter : "" }); }
    else {
      const startM = toMinutes(form.start);
      const endM = form.end ? toMinutes(form.end) : startM + DEFAULT_MINUTES;
      setForm({ ...EMPTY_FORM, department_id: form.department_id, start: fromMinutes(endM), end: fromMinutes(endM + (endM - startM)) });
    }
    load();
  }

  /** סימון הגעה. לחיצה נוספת על אותו כפתור מבטלת את הסימון */
  async function setArrival(r: Row, v: boolean) {
    const next = r.attended === v ? null : v;
    setRows(rs => rs.map(x => (x.id === r.id ? { ...x, attended: next } : x)));
    const { error } = await supabase.from("physio_appointments").update({ attended: next }).eq("id", r.id);
    if (!error) signalTable(supabase, "physio_appointments");
    if (error) {
      setRows(rs => rs.map(x => (x.id === r.id ? { ...x, attended: r.attended ?? null } : x)));
      setError(/attended/.test(error.message)
        ? "כדי לסמן הגעה צריך להריץ פעם אחת את scripts/014_physio_attendance.sql ב-Supabase."
        : "הסימון לא נשמר: " + error.message);
    }
  }

  async function remove(row: Row) {
    if (!window.confirm(`למחוק את הטיפול של ${row.resident_name} בשעה ${hm(row.start_time)}?`)) return;
    setError(""); setNotice("");
    const { error } = await supabase.from("physio_appointments").delete().eq("id", row.id);
    if (!error) signalTable(supabase, "physio_appointments");
    if (error) { setError("המחיקה לא הצליחה: " + error.message); return; }
    if (form.id === row.id) setForm(EMPTY_FORM);
    load();
  }

  const parsed = useMemo(() => paste.split(/\r?\n/).map(l => l.trim()).filter(Boolean).map(l => ({ line: l, p: parseLine(l, depts, n => !!findResident(n)) })), [paste, depts, residents]); // eslint-disable-line react-hooks/exhaustive-deps
  const good = parsed.filter(x => x.p);

  async function addPasted() {
    if (!good.length) return;
    if (notLoaded) { setError(NOT_LOADED); return; }
    setBusy(true); setError(""); setNotice("");
    const rowsToAdd = good.map(({ p }) => {
      const r = findResident(p!.name);
      return {
        appt_date: date, start_time: p!.start, end_time: p!.end || null, resident_name: p!.name,
        resident_id: r?.id ?? null, department_id: p!.department_id || r?.department_id || (deptFilter && deptFilter !== NO_DEPT ? deptFilter : null), note: null,
      };
    });
    const res = await writeAppointments(supabase, { insert: rowsToAdd });
    setBusy(false);
    if (res.error) { setError("לא נשמר: " + res.error.message); return; }
    if (res.endTimeMissing) setNotice("נשמר בלי שעות הסיום — צריך להריץ את scripts/011_physio_end_time.sql ב-Supabase.");
    setPaste(""); setShowPaste(false);
    load();
  }

  async function copyLastWeek() {
    setError(""); setNotice("");
    if (notLoaded) { setError(NOT_LOADED); return; }
    const { data, error } = await supabase.from("physio_appointments").select("*").eq("appt_date", addDaysISO(date, -7));
    if (error) { setError("ההעתקה לא הצליחה: " + error.message); return; }
    if (!data?.length) { setError("לא היו טיפולים באותו יום בשבוע שעבר"); return; }
    const have = new Set(rows.map(r => hm(r.start_time) + "|" + normalize(r.resident_name)));
    let gone = 0;
    const add: Record<string, unknown>[] = [];
    for (const r of data as Row[]) {
      if (have.has(hm(r.start_time) + "|" + normalize(r.resident_name))) continue;
      // דייר/ת מהרשימה: לפי המצב של היום — במחלקה הנוכחית שלו/ה; מי שכבר לא ברשימת הדיירים לא מוזמן/ת שוב
      const resident = r.resident_id ? residents.find(x => x.id === r.resident_id) : undefined;
      if (r.resident_id && !resident) { gone++; continue; }
      add.push({
        appt_date: date, start_time: hm(r.start_time), end_time: r.end_time ? hm(r.end_time) : null,
        resident_name: resident?.name ?? r.resident_name, resident_id: resident?.id ?? null,
        department_id: resident ? resident.department_id : r.department_id, note: r.note,
      });
    }
    if (add.length) {
      const res = await writeAppointments(supabase, { insert: add });
      if (res.error) { setError("ההעתקה לא הצליחה: " + res.error.message); return; }
    }
    setNotice(
      (add.length ? (add.length === 1 ? "הועתק טיפול אחד." : `הועתקו ${add.length} טיפולים.`) : "כל הטיפולים מהשבוע שעבר כבר ברשימה.") +
      (gone ? ` ${gone === 1 ? "טיפול אחד לא הועתק, כי הדייר/ת כבר לא ברשימת הדיירים." : `${gone} טיפולים לא הועתקו, כי הדיירים כבר לא ברשימת הדיירים.`}` : ""),
    );
    load();
  }

  const deptColor = (id: string | null) => (id ? depts.find(d => d.id === id)?.color ?? null : null);
  const shown = rows.filter(r => inFilter(r.department_id));
  const counts = new Map<string, number>();
  for (const r of rows) counts.set(r.department_id || NO_DEPT, (counts.get(r.department_id || NO_DEPT) ?? 0) + 1);
  const deptsToday = depts.filter(d => counts.get(d.id));
  const chosen = deptFilter && deptFilter !== NO_DEPT ? depts.find(d => d.id === deptFilter) ?? null : null;

  const appts: PhysioAppt[] = shown.map(r => ({
    id: r.id, time: hm(r.start_time), end: r.end_time ? hm(r.end_time) : null,
    name: r.resident_name, department: deptName(r.department_id), departmentColor: deptColor(r.department_id), note: r.note, attended: r.attended ?? null,
  }));
  if (form.name.trim() && form.start && !form.id && inFilter(form.department_id || null)) {
    appts.push({ id: "__draft", time: form.start, end: form.end || null, name: form.name.trim(), department: deptName(form.department_id), departmentColor: deptColor(form.department_id), note: form.note || null });
  }
  if (form.id) {
    const i = appts.findIndex(a => a.id === form.id);
    if (i >= 0) appts[i] = { id: form.id, time: form.start || appts[i].time, end: form.end || null, name: form.name || appts[i].name, department: deptName(form.department_id), departmentColor: deptColor(form.department_id), note: form.note || null };
  }
  const screenHref = screenBase ? withParam(screenBase, "dept", chosen?.code) : null;

  function copyLink(path: string) {
    navigator.clipboard.writeText(window.location.origin + path);
    setCopied(path);
    setTimeout(() => setCopied(c => (c === path ? "" : c)), 2000);
  }

  const dayLabel = date === today ? "היום" : date === addDaysISO(today, 1) ? "מחר" : date === addDaysISO(today, -1) ? "אתמול" : "יום " + DAY_NAMES[dayIndexOf(date)];

  return (
    <div className="space-y-5">
      {notLoaded && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#B56262]/40 bg-[#FDE8E1] p-4 text-[15px] text-[#7a2e22]" role="alert">
          <span>הרשימה לא נטענה. בדקו את החיבור לאינטרנט. עד שהיא תיטען אי אפשר להוסיף טיפולים — כדי שלא ייווצרו כפילויות.</span>
          <button type="button" className="rounded-xl bg-white px-4 py-2 font-semibold text-[#7a2e22] ring-1 ring-[#B56262]/40" onClick={() => { loadBase(); load(); }}>ניסיון נוסף</button>
        </div>
      )}

      {/* יום */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 rounded-2xl bg-white p-1 shadow-[0_1px_2px_rgba(63,47,45,0.06)]">
          <button type="button" aria-label="יום קודם" className="h-10 w-10 rounded-xl text-lg hover:bg-[#E3ECE7]" onClick={() => setDate(d => addDaysISO(d, -1))}>›</button>
          <div className="min-w-[150px] px-2 text-center">
            <div className="text-[15px] font-bold">{dayLabel}</div>
            <div className="text-xs text-[#3F2F2D]/60">{date === today || date === addDaysISO(today, 1) ? "יום " + DAY_NAMES[dayIndexOf(date)] + ", " : ""}{shortDate(date)}</div>
          </div>
          <button type="button" aria-label="יום הבא" className="h-10 w-10 rounded-xl text-lg hover:bg-[#E3ECE7]" onClick={() => setDate(d => addDaysISO(d, 1))}>‹</button>
        </div>
        <div className="flex flex-wrap gap-2">
          {date !== today && <button type="button" className={btnGhost} onClick={() => setDate(today)}>חזרה להיום</button>}
          {tab === "summons" && <>
            <button type="button" className={btnGhost} onClick={copyLastWeek} disabled={notLoaded}>העתקה מהשבוע שעבר</button>
            <button type="button" className={btnGhost} onClick={() => setShowPaste(v => !v)} disabled={notLoaded}>{showPaste ? "סגירת ההדבקה" : "הדבקת רשימה"}</button>
          </>}
          {screenHref && <a className={btnGhost} href={screenHref} target="_blank" rel="noreferrer">{chosen ? "פתיחת המסך של " + chosen.name : "פתיחת המסך"}</a>}
        </div>
      </div>

      {/* זימון לטיפולים / נוכחות */}
      <div className="inline-flex rounded-2xl bg-white p-1 shadow-[0_1px_2px_rgba(63,47,45,0.06)]" role="tablist" aria-label="מה עושים">
        {([["summons", "זימון לטיפולים"], ["attendance", "נוכחות — מי הגיע"]] as const).map(([k, label]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => { setTab(k); if (k === "attendance") { setForm(EMPTY_FORM); setOtherName(false); } }}
            className={"rounded-xl px-4 py-2 text-[15px] font-semibold transition-colors " + (tab === k ? "bg-[#5A826F] text-white" : "hover:bg-[#E3ECE7]")}>
            {label}
          </button>
        ))}
      </div>

      {/* לפי מחלקה */}
      <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="מחלקה">
        {[{ id: "", name: "כל המחלקות", n: rows.length }, ...depts.map(d => ({ id: d.id, name: d.name, n: counts.get(d.id) ?? 0 })),
          ...(counts.get(NO_DEPT) ? [{ id: NO_DEPT, name: "בלי מחלקה", n: counts.get(NO_DEPT)! }] : [])].map(t => (
          <button key={t.id || "all"} type="button" role="tab" aria-selected={deptFilter === t.id} onClick={() => chooseDept(t.id)}
            className={"rounded-full px-3.5 py-1.5 text-sm font-semibold transition-colors " + (deptFilter === t.id ? "bg-[#3F2F2D] text-[#F6F2EE]" : "bg-white hover:bg-[#E3ECE7]")}>
            {t.name} <span className={deptFilter === t.id ? "text-[#F6F2EE]/70" : "text-[#3F2F2D]/50"}>{t.n}</span>
          </button>
        ))}
      </div>

      {rows.length > 0 && !deptFilter && (
        <p className="text-[15px] text-[#3F2F2D]/75">
          {dayLabel}: <b>{rows.length}</b> מוזמנים לטיפול
          {deptsToday.length > 0 && <>, מ-{deptsToday.length === 1 ? "מחלקה אחת" : `${deptsToday.length} מחלקות`}</>}
          , משעה <b dir="ltr">{hm(rows[0].start_time)}</b> עד <b dir="ltr">{(() => { const last = rows[rows.length - 1]; return last.end_time ? hm(last.end_time) : hm(last.start_time); })()}</b>.
        </p>
      )}

      {error && <div role="alert" className="rounded-2xl bg-[#FDE8E1] p-3 text-[15px] text-[#7a2e22]">{error}</div>}
      {notice && <div role="status" className="rounded-2xl bg-[#FDF0CC] p-3 text-[15px]">{notice}</div>}

      {showPaste && tab === "summons" && (
        <Card title="הדבקת רשימה">
          <p className="mb-2 text-sm text-[#3F2F2D]/65">שורה לכל דייר: שעה (או משעה עד שעה) ושם מלא. אפשר להוסיף את שם המחלקה.</p>
          <textarea className={textareaCls + " min-h-[140px]"} value={paste} onChange={e => setPaste(e.target.value)}
            placeholder={"08:30-09:00 שרה כהן\n09:00-09:45 משה לוי, יסמין\n10:00 רחל אברהם"} />
          {parsed.length > 0 && (
            <div className="mt-2 text-sm">
              {good.length} מוכנים להוספה
              {parsed.length > good.length && <span className="text-[#B56262]">. {parsed.length - good.length} שורות בלי שעה לא ייכנסו</span>}
            </div>
          )}
          <button type="button" className={btnPrimary + " mt-3"} disabled={!good.length || busy} onClick={addPasted}>
            {good.length ? `הוספת ${good.length} טיפולים` : "הוספה"}
          </button>
        </Card>
      )}

      <div className={"grid gap-5 " + (tab === "summons" ? "lg:grid-cols-[1fr_380px]" : "")}>
        {/* רשימת היום */}
        <Card title={(tab === "attendance" ? "נוכחות: " : "") + (shown.length
          ? `${shown.length} מוזמנים ל${dayLabel}${chosen ? " מ" + chosen.name : deptFilter === NO_DEPT ? " בלי מחלקה" : ""}`
          : `אין עדיין טיפולים ל${dayLabel}${chosen ? " מ" + chosen.name : ""}`)}
          aside={tab === "attendance" && shown.length > 0 && date <= today ? (
            <span className="text-sm text-[#3F2F2D]/65">
              הגיעו {shown.filter(r => r.attended === true).length}
              {shown.some(r => r.attended === false) && <>, לא הגיעו {shown.filter(r => r.attended === false).length}</>}
              {shown.some(r => r.attended == null) && <>, לא סומנו {shown.filter(r => r.attended == null).length}</>}
            </span>
          ) : undefined}>
          {tab === "attendance" && date > today && shown.length > 0 && (
            <p className="mb-2 rounded-xl bg-[#FDF0CC] px-3 py-2 text-sm">מסמנים מי הגיע ביום הטיפול עצמו (או אחריו).</p>
          )}
          {shown.length === 0 ? (
            <p className="text-[15px] text-[#3F2F2D]/65">{tab === "summons" ? "מוסיפים דייר בטופס, או מדביקים רשימה שלמה." : "אין מוזמנים ביום הזה."}</p>
          ) : (
            <ul className="divide-y divide-[#3F2F2D]/10">
              {shown.map(r => (
                <li key={r.id} className={"flex items-center gap-4 py-3 " + (form.id === r.id ? "rounded-xl bg-[#E3ECE7] px-2" : "")}>
                  <span className="w-[124px] shrink-0 whitespace-nowrap text-right text-lg font-bold tabular-nums text-[#5A826F]" dir="ltr">{range(hm(r.start_time), r.end_time ? hm(r.end_time) : null)}</span>
                  <button type="button" className="min-w-0 flex-1 text-right" onClick={() => (tab === "summons" ? openRow(r) : undefined)} disabled={tab !== "summons"}>
                    <div className="truncate text-[17px] font-bold">{r.resident_name}</div>
                    <div className="truncate text-sm text-[#3F2F2D]/60">{[deptFilter ? null : deptName(r.department_id), r.note].filter(Boolean).join(", ") || " "}</div>
                  </button>
                  {tab === "attendance" && date <= today && (
                    <span className="flex shrink-0 gap-1" role="group" aria-label={"הגעה של " + r.resident_name}>
                      <button type="button" onClick={() => setArrival(r, true)} aria-pressed={r.attended === true}
                        className={"rounded-lg px-2.5 py-1.5 text-sm font-semibold " + (r.attended === true ? "bg-[#5A826F] text-white" : "bg-[#F6F2EE] text-[#3F2F2D]/70 hover:bg-[#E3ECE7]")}>
                        הגיע/ה
                      </button>
                      <button type="button" onClick={() => setArrival(r, false)} aria-pressed={r.attended === false}
                        className={"rounded-lg px-2.5 py-1.5 text-sm font-semibold " + (r.attended === false ? "bg-[#B56262] text-white" : "bg-[#F6F2EE] text-[#3F2F2D]/70 hover:bg-[#FDE8E1]")}>
                        לא הגיע/ה
                      </button>
                    </span>
                  )}
                  {tab === "summons" && (
                    <button type="button" aria-label={"מחיקת " + r.resident_name} className="h-9 w-9 shrink-0 rounded-xl text-xl text-[#B56262] hover:bg-[#FDE8E1]" onClick={() => remove(r)}>×</button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Card>

        {/* טופס: מחלקה ← דייר/ה מהרשימה ← שעה */}
        {tab === "summons" && (
        <Card title={form.id ? "עריכת טיפול" : "הוספת דייר לטיפול"} className="order-first h-fit lg:order-none">
          <div className="space-y-4">
            <Field label="מחלקה">
              <select className={inputCls} value={form.department_id} onChange={e => pickDept(e.target.value)}>
                <option value="">בלי מחלקה (כל הדיירים)</option>
                {depts.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            </Field>
            <Field label="שם הדייר/ה" hint="מתוך רשימת הדיירים (מייבוא אקסל או מהוספה ידנית בעמוד הדיירים)">
              {(() => {
                const list = residents.filter(r => !form.department_id || r.department_id === form.department_id);
                const current = !otherName && form.name ? findResident(form.name, form.department_id) : null;
                return (
                  <>
                    <select className={inputCls} value={otherName ? "__other" : current?.id ?? ""} onChange={e => pickResident(e.target.value)}>
                      <option value="">{list.length ? "בחירת דייר/ה…" : "אין דיירים ברשימה של המחלקה"}</option>
                      {list.map(r => (
                        <option key={r.id} value={r.id}>{r.name}{!form.department_id && deptName(r.department_id) ? " · " + deptName(r.department_id) : ""}</option>
                      ))}
                      <option value="__other">שם שלא ברשימה…</option>
                    </select>
                    {otherName && (
                      <input className={inputCls + " mt-2"} value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="שם מלא" autoFocus />
                    )}
                  </>
                );
              })()}
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="משעה">
                <input type="time" step={300} className={inputCls + " text-center"} dir="ltr" value={form.start} onChange={e => setStart(e.target.value)} />
              </Field>
              <Field label="עד שעה">
                <input type="time" step={300} className={inputCls + " text-center"} dir="ltr" value={form.end} onChange={e => setForm({ ...form, end: e.target.value })} />
              </Field>
            </div>
            <Field label="הערה" hint="לא חובה. למשל: טיפול בחדר, להביא הליכון">
              <input className={inputCls} value={form.note} onChange={e => setForm({ ...form, note: e.target.value })} />
            </Field>
            <div className="flex gap-2">
              <button type="button" className={btnPrimary + " flex-1"} disabled={busy || notLoaded} onClick={save}>
                {busy ? "שומר…" : form.id ? "שמירת השינויים" : "הוספה ללוח"}
              </button>
              {form.id && <button type="button" className={btnGhost} onClick={() => { setForm(EMPTY_FORM); setOtherName(false); }}>ביטול</button>}
            </div>
          </div>
        </Card>
        )}
      </div>

      {tab === "summons" && <div>
        <h2 className="mb-2 text-lg font-bold">{chosen ? `כך זה ייראה במסך של ${chosen.name}` : "כך זה ייראה במסך בחדר הפיזיותרפיה"}</h2>
        <ScreenFrame frameRef={frameRef}>
          <PhysioBoard appts={appts} dateISO={date} embeddedCu={cu} title={chosen ? "פיזיותרפיה, " + chosen.name : "פיזיותרפיה"} showDepartments={!chosen} />
        </ScreenFrame>
      </div>}

      {screenBase && (
        <Card title="מסכים וקישורים">
          <p className="mb-3 text-[15px] text-[#3F2F2D]/70">
            במסך של כל מחלקה מופיע בסבב מי מהמחלקה מוזמן היום, ומתי. אפשר לשלוח לרכז/ת המחלקה גם קישור למסך של המחלקה בלבד.
          </p>
          <ul className="divide-y divide-[#3F2F2D]/10">
            {[{ key: "all", name: "חדר הפיזיותרפיה (כל המחלקות)", path: screenBase }, ...depts.filter(d => d.code).map(d => ({ key: d.id, name: "רכז/ת " + d.name, path: withParam(screenBase, "dept", d.code) }))].map(l => (
              <li key={l.key} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <span className="font-semibold">{l.name}</span>
                <span className="flex items-center gap-1.5">
                  <a href={l.path} target="_blank" rel="noreferrer" className="rounded-lg px-2.5 py-1.5 text-sm font-semibold text-[#5A826F] hover:bg-[#E3ECE7]">פתיחה</a>
                  <button type="button" onClick={() => copyLink(l.path)} className="rounded-lg px-2.5 py-1.5 text-sm font-semibold text-[#5A826F] hover:bg-[#E3ECE7]">
                    {copied === l.path ? "הקישור הועתק" : "העתקת קישור"}
                  </button>
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
