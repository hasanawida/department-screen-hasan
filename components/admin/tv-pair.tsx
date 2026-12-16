"use client";

// חיבור טלוויזיה עם האפליקציה (אשכולות TV): הטלוויזיה מציגה קוד של 6 ספרות,
// מקלידים אותו כאן ובוחרים מה היא תציג. תוך כמה שניות היא עוברת למסך.

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link2, Loader2, MonitorSmartphone } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { btnGhost, inputCls } from "@/components/admin/brand-ui";

type Kind = "department" | "orientation" | "physio";
const KIND_LABEL: Record<Kind, string> = { department: "מסך מחלקה", orientation: "מסך התמצאות", physio: "פיזיותרפיה" };

export default function TvPair({ items, kinds, defaultKind }: {
  /** המחלקות שאפשר לבחור */
  items: { id: string; name: string }[];
  /** סוגי המסכים שאפשר לבחור בעמוד הזה */
  kinds: Kind[];
  defaultKind: Kind;
}) {
  const supabase = useMemo(() => createClient(), []);
  const [code, setCode] = useState("");
  const [kind, setKind] = useState<Kind>(defaultKind);
  const [dept, setDept] = useState(items[0]?.id ?? "");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [origin, setOrigin] = useState("");
  useEffect(() => setOrigin(window.location.host), []);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const c = code.replace(/\D/g, "");
    if (c.length !== 6) { setMsg({ ok: false, text: "הקוד הוא 6 ספרות, כמו שמופיע על הטלוויזיה." }); return; }
    // פיזיותרפיה בלי מחלקה = של כל המחלקות
    const departmentId = kind === "physio" ? dept || null : dept;
    if (kind !== "physio" && !departmentId) { setMsg({ ok: false, text: "צריך לבחור מחלקה." }); return; }
    setBusy(true);
    setMsg(null);
    const { data, error } = await supabase.from("tv_devices")
      .update({ department_id: departmentId, kind, claimed_at: new Date().toISOString() })
      .eq("pair_code", c).is("token_hash", null).select("id");
    setBusy(false);
    if (error) {
      setMsg({ ok: false, text: /tv_devices|relation|schema cache/i.test(error.message)
        ? "כדי לחבר טלוויזיות עם האפליקציה, מריצים פעם אחת את scripts/020_tv_app.sql ב-Supabase."
        : "לא נשמר: " + error.message });
      return;
    }
    if (!data?.length) { setMsg({ ok: false, text: "הקוד לא נמצא. בודקים את המספר שעל המסך (קוד שלא חובר מתחלף אחרי יום)." }); return; }
    setCode("");
    setMsg({ ok: true, text: "מחובר. תוך כמה שניות הטלוויזיה תציג את המסך, והיא תופיע ברשימה." });
  };

  return (
    <section className="rounded-2xl bg-white p-5 shadow-[0_1px_2px_rgba(63,47,45,0.06)]">
      <h2 className="flex items-center gap-2 text-lg font-bold">
        <MonitorSmartphone className="h-5 w-5 text-[#5A826F]" aria-hidden="true" />
        חיבור טלוויזיה עם האפליקציה
      </h2>
      <p className="mt-1 text-sm text-[#3F2F2D]/65">
        מתקינים בטלוויזיה או בסטרימר את &quot;אשכולות TV&quot;
        {origin && <> (באפליקציה Downloader מקלידים <span dir="ltr" className="font-mono">{origin}/tv</span>)</>}.
        האפליקציה מציגה קוד של 6 ספרות. מקלידים אותו כאן ובוחרים מה הטלוויזיה תציג.
      </p>
      <form onSubmit={submit} className="mt-3 flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1 text-sm font-semibold">
          הקוד מהטלוויזיה
          <input className={inputCls + " h-10 w-36 text-center font-mono text-lg tracking-[0.25em]"} dir="ltr" inputMode="numeric"
            autoComplete="off" maxLength={7} placeholder="000000" value={code} onChange={e => setCode(e.target.value)} />
        </label>
        {kinds.length > 1 && (
          <label className="flex flex-col gap-1 text-sm font-semibold">
            מה להציג
            <select className={inputCls + " h-10"} value={kind} onChange={e => setKind(e.target.value as Kind)}>
              {kinds.map(k => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
            </select>
          </label>
        )}
        <label className="flex flex-col gap-1 text-sm font-semibold">
          מחלקה
          <select className={inputCls + " h-10"} value={dept} onChange={e => setDept(e.target.value)}>
            {kind === "physio" && <option value="">כל המחלקות</option>}
            {items.map(i => <option key={i.id} value={i.id}>{i.name}</option>)}
          </select>
        </label>
        <button type="submit" disabled={busy} className={btnGhost + " h-10"}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Link2 className="h-4 w-4" />} חיבור
        </button>
      </form>
      {msg && <p role="status" className={"mt-2 text-sm font-semibold " + (msg.ok ? "text-[#5A826F]" : "text-[#7a2e22]")}>{msg.text}</p>}
    </section>
  );
}
