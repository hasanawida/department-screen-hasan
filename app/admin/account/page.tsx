"use client";

// שינוי סיסמה של המנהל/ת המחובר/ת. כל מנהל נכנס לכאן (גם עם גישה חלקית)
import { useEffect, useMemo, useState } from "react";
import { Check, KeyRound, Loader2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Card, PageShell, btnPrimary, inputCls } from "@/components/admin/brand-ui";
import { MIN_PASSWORD } from "@/lib/admin-access";

export default function AccountPage() {
  const supabase = useMemo(() => createClient(), []);
  const [email, setEmail] = useState("");
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => setEmail(data.user?.email ?? ""));
  }, [supabase]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    if (next.length < MIN_PASSWORD) { setMsg({ ok: false, text: `הסיסמה החדשה צריכה להיות לפחות ${MIN_PASSWORD} תווים` }); return; }
    if (next !== again) { setMsg({ ok: false, text: "הסיסמה החדשה והאימות שלה לא זהים" }); return; }
    if (next === current) { setMsg({ ok: false, text: "הסיסמה החדשה זהה לנוכחית" }); return; }
    if (!email) { setMsg({ ok: false, text: "לא הצלחנו לזהות את החשבון. רעננו את העמוד ונסו שוב." }); return; }
    setBusy(true);
    // קודם בודקים שהסיסמה הנוכחית נכונה (כך מי שמצא מחשב פתוח לא יכול להחליף סיסמה)
    const check = await supabase.auth.signInWithPassword({ email, password: current });
    if (check.error) {
      setBusy(false);
      setMsg({ ok: false, text: /invalid login credentials/i.test(check.error.message) ? "הסיסמה הנוכחית לא נכונה" : "לא הצלחנו לבדוק את הסיסמה הנוכחית: " + check.error.message });
      return;
    }
    const { error } = await supabase.auth.updateUser({ password: next });
    setBusy(false);
    if (error) {
      setMsg({ ok: false, text: /weak|short|characters/i.test(error.message) ? "הסיסמה החדשה חלשה מדי. בוחרים סיסמה ארוכה יותר, עם אותיות ומספרים." : "הסיסמה לא הוחלפה: " + error.message });
      return;
    }
    setCurrent(""); setNext(""); setAgain("");
    setMsg({ ok: true, text: "הסיסמה הוחלפה. בכניסה הבאה נכנסים עם הסיסמה החדשה." });
  }

  return (
    <PageShell title="שינוי סיסמה" subtitle={email ? `החשבון: ${email}` : undefined}>
      <Card title="סיסמה חדשה" className="max-w-md">
        <form onSubmit={submit} className="space-y-3">
          <label className="block">
            <span className="mb-1 block text-sm font-semibold text-[#5A826F]">הסיסמה הנוכחית</span>
            <input type="password" dir="ltr" autoComplete="current-password" className={inputCls} value={current} onChange={e => setCurrent(e.target.value)} required />
          </label>
          <label className="block">
            <span className="mb-1 block text-sm font-semibold text-[#5A826F]">סיסמה חדשה</span>
            <input type="password" dir="ltr" autoComplete="new-password" className={inputCls} value={next} onChange={e => setNext(e.target.value)} required minLength={MIN_PASSWORD} />
            <span className="mt-1 block text-xs text-[#3F2F2D]/55">לפחות {MIN_PASSWORD} תווים. כדאי לשלב אותיות ומספרים.</span>
          </label>
          <label className="block">
            <span className="mb-1 block text-sm font-semibold text-[#5A826F]">שוב הסיסמה החדשה</span>
            <input type="password" dir="ltr" autoComplete="new-password" className={inputCls} value={again} onChange={e => setAgain(e.target.value)} required />
          </label>
          {msg && (
            <p role={msg.ok ? "status" : "alert"} className={"rounded-lg px-3 py-2 text-sm font-medium " + (msg.ok ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700")}>
              {msg.ok && <Check className="me-1 inline h-4 w-4 align-[-3px]" />}{msg.text}
            </p>
          )}
          <button type="submit" className={btnPrimary} disabled={busy}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />} החלפת הסיסמה
          </button>
        </form>
      </Card>
    </PageShell>
  );
}
