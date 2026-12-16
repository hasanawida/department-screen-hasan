"use client";

// בתי האבות במערכת (רק לבעלים של אוטריקס): מה יש בכל בית, מעבר ביניהם, עריכה ולוגו, והוספת בית חדש.

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Hotel, Loader2, Pencil, Plus, Trash2, Upload } from "lucide-react";
import { Card, Field, PageShell, btnGhost, btnPrimary, inputCls } from "@/components/admin/brand-ui";
import { HomeLogo } from "@/components/brand/home-brand";
import { MIN_PASSWORD } from "@/lib/admin-access";
import type { HomeBrand } from "@/lib/homes";

export type HomeRow = HomeBrand & { departments: number; admins: string[]; screensOnline: number };
type Msg = { ok: boolean; text: string } | null;

async function post(url: string, body: unknown): Promise<{ ok: boolean; data: Record<string, unknown> }> {
  try {
    const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const data = ((await res.json().catch(() => ({}))) ?? {}) as Record<string, unknown>;
    return { ok: res.ok, data };
  } catch {
    return { ok: false, data: { error: "אין חיבור. בודקים את האינטרנט ומנסים שוב." } };
  }
}

const errorOf = (d: Record<string, unknown>, fallback: string) => (typeof d.error === "string" && d.error ? d.error : fallback);

export default function HomesManager({ homes, currentId, ready }: { homes: HomeRow[]; currentId: string | null; ready: boolean }) {
  const router = useRouter();
  const [switching, setSwitching] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [msg, setMsg] = useState<Msg>(null);
  // הבית הראשון של המערכת (אשכולות) — לא נמחק מכאן
  const firstId = homes[0]?.id ?? null;

  const switchTo = async (id: string) => {
    setSwitching(id);
    setMsg(null);
    const r = await post("/api/homes/switch", { id });
    if (!r.ok) {
      setSwitching(null);
      setMsg({ ok: false, text: errorOf(r.data, "המעבר לא הצליח") });
      return;
    }
    // טעינה מלאה: כל הניהול (התפריט, הלוגו, הנתונים) של הבית שנבחר
    window.location.assign("/admin");
  };

  return (
    <PageShell
      title="בתי האבות"
      subtitle="בוחרים בית כדי להיכנס לניהול שלו, או מוסיפים בית חדש. כל בית רואה רק את הנתונים שלו."
    >
      {!ready && (
        <p className="mb-5 rounded-2xl bg-[#FFF4D6] p-4 text-[15px] leading-relaxed">
          כדי להוסיף בית אבות שני, מריצים פעם אחת ב-Supabase את הקובץ <span dir="ltr">scripts/022_homes_finish.sql</span>.
          הוא פותח את התפריט, הנושאים, המפעילים וקישורי הצוות כך שיהיו נפרדים לכל בית.
        </p>
      )}
      {msg && (
        <p role={msg.ok ? "status" : "alert"} className={"mb-5 rounded-2xl p-4 text-[15px] " + (msg.ok ? "bg-[#E3ECE7] text-[#2F5544]" : "bg-[#FDE8E1] text-[#7a2e22]")}>
          {msg.text}
        </p>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        {homes.map(h => (
          <Card key={h.id}>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                {h.builtin_logo || h.logo_url ? (
                  <HomeLogo home={h} className="h-12 w-auto max-w-[220px]" />
                ) : (
                  <div className="inline-flex h-12 items-center rounded-xl border border-dashed border-[#3F2F2D]/20 px-3 text-xs text-[#3F2F2D]/50">
                    בלי לוגו — במסכים מוצג השם בכתב
                  </div>
                )}
                <div className="mt-3 text-xl font-extrabold">{h.name}</div>
                {h.tagline && <div className="text-sm text-[#3F2F2D]/60">{h.tagline}</div>}
                <div className="mt-1 text-xs text-[#3F2F2D]/50">
                  קוד: <span dir="ltr">{h.code}</span>{h.city ? " · " + h.city : ""}
                </div>
              </div>
              {h.id === currentId && (
                <span className="shrink-0 rounded-full bg-[#E3ECE7] px-3 py-1 text-xs font-semibold text-[#2F5544]">הבית האחרון שנכנסת אליו</span>
              )}
            </div>

            <div className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-sm">
              <span>מחלקות: <b>{h.departments}</b></span>
              <span>מנהלים: <b>{h.admins.length}</b></span>
              <span>מסכים דולקים: <b>{h.screensOnline}</b></span>
            </div>
            {h.admins.length > 0 && (
              <div className="mt-2 truncate text-xs text-[#3F2F2D]/55" dir="ltr" title={h.admins.join(", ")}>{h.admins.join(", ")}</div>
            )}

            <div className="mt-4 flex flex-wrap gap-2">
              {h.id === currentId ? (
                <a className={btnPrimary} href="/admin">
                  <Hotel className="h-4 w-4" />
                  כניסה לבית
                </a>
              ) : (
                <button type="button" className={btnPrimary} disabled={!!switching} onClick={() => switchTo(h.id)}>
                  {switching === h.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Hotel className="h-4 w-4" />}
                  כניסה לבית
                </button>
              )}
              <button type="button" className={btnGhost} onClick={() => { setDeleting(null); setEditing(editing === h.id ? null : h.id); }}>
                <Pencil className="h-4 w-4" />
                עריכה
              </button>
              {h.id !== firstId && (
                <button type="button" className={btnGhost + " text-[#9b2c2c]"} onClick={() => { setEditing(null); setDeleting(deleting === h.id ? null : h.id); }}>
                  <Trash2 className="h-4 w-4" />
                  מחיקה
                </button>
              )}
            </div>

            {editing === h.id && (
              <EditHome home={h} onDone={(text) => { setEditing(null); if (text) setMsg({ ok: true, text }); router.refresh(); }} />
            )}
            {deleting === h.id && (
              <DeleteHome home={h} onCancel={() => setDeleting(null)}
                onDeleted={(text) => {
                  setDeleting(null);
                  // הבית שהבעלים היה בו נמחק — טעינה מלאה (הניהול חוזר לבית אחר)
                  if (h.id === currentId) { window.location.assign("/admin/homes"); return; }
                  setMsg({ ok: true, text });
                  router.refresh();
                }} />
            )}
          </Card>
        ))}
      </div>

      <NewHome ready={ready} onCreated={(text, ok) => { setMsg({ ok, text }); router.refresh(); }} />
    </PageShell>
  );
}

function DeleteHome({ home, onCancel, onDeleted }: { home: HomeRow; onCancel: () => void; onDeleted: (text: string) => void }) {
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const match = typed.trim() === home.name.trim();

  const remove = async () => {
    setBusy(true);
    setErr("");
    const r = await post("/api/homes/delete", { id: home.id, confirm: typed });
    setBusy(false);
    if (!r.ok) return setErr(errorOf(r.data, "הבית לא נמחק"));
    onDeleted(`${home.name} נמחק, עם כל מה שהיה בו.`);
  };

  return (
    <div className="mt-4 space-y-3 rounded-2xl border border-[#9b2c2c]/25 bg-[#FDF3F0] p-4">
      <p className="text-[15px] leading-relaxed text-[#7a2e22]">
        מחיקת הבית מוחקת את כל מה שבו: מחלקות, דיירים, פעילויות, נוכחות, תפריט, מסכים וטלוויזיות, והמנהלים שלו
        לא יוכלו להיכנס יותר. <b>אי אפשר לבטל.</b>
      </p>
      <Field label={`כדי למחוק, מקלידים את השם של הבית: ${home.name}`}>
        <input className={inputCls} value={typed} onChange={e => setTyped(e.target.value)} autoComplete="off" />
      </Field>
      {err && <p role="alert" className="text-sm text-[#9b2c2c]">{err}</p>}
      <div className="flex gap-2">
        <button type="button" disabled={busy || !match} onClick={remove}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#9b2c2c] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#9b2c2c]/90 disabled:opacity-50">
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
          מחיקה לצמיתות
        </button>
        <button type="button" className={btnGhost} disabled={busy} onClick={onCancel}>ביטול</button>
      </div>
    </div>
  );
}

function EditHome({ home, onDone }: { home: HomeRow; onDone: (text: string | null) => void }) {
  const [name, setName] = useState(home.name);
  const [tagline, setTagline] = useState(home.tagline ?? "");
  const [city, setCity] = useState(home.city ?? "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const save = async () => {
    setBusy(true);
    setErr("");
    const r = await post("/api/homes/update", { id: home.id, name, tagline, city });
    setBusy(false);
    if (!r.ok) return setErr(errorOf(r.data, "לא נשמר"));
    onDone(typeof r.data.note === "string" ? r.data.note : "נשמר.");
  };

  const upload = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    setErr("");
    const form = new FormData();
    form.set("id", home.id);
    form.set("file", file);
    try {
      const res = await fetch("/api/homes/logo", { method: "POST", body: form });
      const data = ((await res.json().catch(() => ({}))) ?? {}) as Record<string, unknown>;
      setBusy(false);
      if (!res.ok) return setErr(errorOf(data, "הלוגו לא נשמר"));
      onDone("הלוגו עודכן.");
    } catch {
      setBusy(false);
      setErr("אין חיבור. מנסים שוב.");
    }
  };

  const removeLogo = async () => {
    setBusy(true);
    setErr("");
    try {
      const res = await fetch("/api/homes/logo?id=" + encodeURIComponent(home.id), { method: "DELETE" });
      setBusy(false);
      if (!res.ok) return setErr("לא נשמר");
      onDone("הלוגו הוסר. מעכשיו מוצג השם של הבית.");
    } catch {
      setBusy(false);
      setErr("אין חיבור. מנסים שוב.");
    }
  };

  return (
    <div className="mt-4 space-y-3 border-t border-[#3F2F2D]/10 pt-4">
      <Field label="שם בית האבות"><input className={inputCls} value={name} onChange={e => setName(e.target.value)} maxLength={60} /></Field>
      <Field label="שורה מתחת לשם (לא חובה)"><input className={inputCls} value={tagline} onChange={e => setTagline(e.target.value)} maxLength={80} /></Field>
      <Field label="עיר" hint="למזג האוויר במסכי ההתמצאות"><input className={inputCls} value={city} onChange={e => setCity(e.target.value)} maxLength={60} /></Field>
      {home.builtin_logo ? (
        <p className="text-sm text-[#3F2F2D]/60">הלוגו של הבית הזה מובנה במערכת.</p>
      ) : (
        <Field label="לוגו" hint="תמונה ברוחב, על רקע שקוף או לבן. בלי לוגו — השם מוצג בכתב.">
          <div className="flex flex-wrap items-center gap-2">
            <label className={btnGhost + " cursor-pointer"}>
              <Upload className="h-4 w-4" />
              העלאת לוגו
              <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" className="sr-only" disabled={busy}
                onChange={e => upload(e.target.files?.[0])} />
            </label>
            {home.logo_url && <button type="button" className={btnGhost} disabled={busy} onClick={removeLogo}>הסרת הלוגו</button>}
          </div>
        </Field>
      )}
      {err && <p role="alert" className="text-sm text-[#9b2c2c]">{err}</p>}
      <div className="flex gap-2">
        <button type="button" className={btnPrimary} disabled={busy || !name.trim()} onClick={save}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
          שמירה
        </button>
        <button type="button" className={btnGhost} disabled={busy} onClick={() => onDone(null)}>ביטול</button>
      </div>
    </div>
  );
}

function NewHome({ ready, onCreated }: { ready: boolean; onCreated: (text: string, ok: boolean) => void }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [tagline, setTagline] = useState("");
  const [city, setCity] = useState("");
  const [adminEmail, setAdminEmail] = useState("");
  const [adminPassword, setAdminPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const create = async () => {
    setBusy(true);
    setErr("");
    const r = await post("/api/homes/create", { name, code, tagline, city, adminEmail, adminPassword });
    setBusy(false);
    if (!r.ok && !r.data.home) return setErr(errorOf(r.data, "בית האבות לא נוסף"));
    // הבית נוסף, אבל המנהל לא נוצר (השרת מחזיר את הבית ואת הסיבה)
    const partial = typeof r.data.error === "string" && !!r.data.error;
    const created = name.trim();
    setName(""); setCode(""); setTagline(""); setCity(""); setAdminEmail(""); setAdminPassword("");
    setOpen(false);
    const extra = [typeof r.data.error === "string" ? r.data.error : "", typeof r.data.note === "string" ? r.data.note : ""].filter(Boolean).join(" ");
    onCreated(
      `${created} נוסף.` + (adminEmail && !partial ? " המנהל נכנס בדף הכניסה עם המייל והסיסמה שנבחרו, ומגיע ישר לבית שלו." : "") + (extra ? " " + extra : ""),
      !partial,
    );
  };

  if (!open) {
    return (
      <div className="mt-6">
        <button type="button" className={btnPrimary} disabled={!ready} onClick={() => setOpen(true)}>
          <Plus className="h-4 w-4" />
          בית אבות חדש
        </button>
      </div>
    );
  }

  const codeOk = /^[a-z0-9][a-z0-9-]{1,30}$/.test(code);
  const adminOk = !adminEmail || adminPassword.length >= MIN_PASSWORD;
  return (
    <Card title="בית אבות חדש" className="mt-6">
      <div className="grid gap-4 md:grid-cols-2">
        <Field label="שם בית האבות"><input className={inputCls} value={name} onChange={e => setName(e.target.value)} maxLength={60} /></Field>
        <Field label="קוד קצר באנגלית" hint="לכתובות של המסכים. אותיות קטנות, ספרות ומקף, למשל rimon">
          <input className={inputCls + " text-left"} dir="ltr" value={code} onChange={e => setCode(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""))} maxLength={31} />
        </Field>
        <Field label="שורה מתחת לשם (לא חובה)"><input className={inputCls} value={tagline} onChange={e => setTagline(e.target.value)} maxLength={80} /></Field>
        <Field label="עיר" hint="למזג האוויר במסכי ההתמצאות"><input className={inputCls} value={city} onChange={e => setCity(e.target.value)} maxLength={60} /></Field>
        <Field label="המנהל הראשון: מייל" hint="ייכנס בדף הכניסה של אוטריקס ויגיע ישר לבית הזה">
          <input className={inputCls + " text-left"} dir="ltr" type="email" autoComplete="off" value={adminEmail} onChange={e => setAdminEmail(e.target.value.trim())} />
        </Field>
        <Field label="סיסמה ראשונית" hint={`לפחות ${MIN_PASSWORD} תווים. המנהל יכול להחליף אותה אחרי הכניסה.`}>
          <input className={inputCls + " text-left"} dir="ltr" type="text" autoComplete="new-password" value={adminPassword} onChange={e => setAdminPassword(e.target.value)} />
        </Field>
      </div>
      {err && <p role="alert" className="mt-3 text-sm text-[#9b2c2c]">{err}</p>}
      <div className="mt-4 flex gap-2">
        <button type="button" className={btnPrimary} disabled={busy || !name.trim() || !codeOk || !adminOk} onClick={create}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
          הוספה
        </button>
        <button type="button" className={btnGhost} disabled={busy} onClick={() => setOpen(false)}>ביטול</button>
      </div>
    </Card>
  );
}
