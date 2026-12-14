"use client";

import { useEffect, useMemo, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Users, Plus, Trash2, ShieldCheck, Check, KeyRound, Loader2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { AccessEditor } from "@/components/admin/access-editor";
import { FULL_ACCESS, MIN_PASSWORD, accessSummary, type AdminAccess } from "@/lib/admin-access";

type Admin = {
  email: string;
  created_at: string;
  created_by: string | null;
  access: AdminAccess;
  /** יש לו חשבון כניסה (null — לא ידוע) */
  hasAccount: boolean | null;
  isEnv: boolean;
};
type Msg = { ok: boolean; text: string } | null;

export default function AdminUsersPage() {
  const supabase = useMemo(() => createClient(), []);
  const [list, setList] = useState<Admin[]>([]);
  const [envAdmins, setEnvAdmins] = useState<string[]>([]);
  const [me, setMe] = useState<string | null>(null);
  const [canEditAccess, setCanEditAccess] = useState(false);
  const [accountsError, setAccountsError] = useState<string | null>(null);
  const [departments, setDepartments] = useState<{ id: string; name: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // הוספה
  const [adding, setAdding] = useState(false);
  const [newEmail, setNewEmail] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [newAccess, setNewAccess] = useState<AdminAccess>(FULL_ACCESS);
  const [addMsg, setAddMsg] = useState<Msg>(null);

  // עריכת הרשאות / הסרה של מנהל ברשימה
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState<AdminAccess>(FULL_ACCESS);
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const [rowMsg, setRowMsg] = useState<{ email: string } & NonNullable<Msg> | null>(null);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/admins/list");
      const data = await res.json();
      if (!res.ok) setError(data.error || "שגיאה בטעינה");
      else {
        setList(data.admins || []);
        setEnvAdmins(data.envAdmins || []);
        setMe(data.me ?? null);
        setCanEditAccess(!!data.canEditAccess);
        setAccountsError(data.accountsError ?? null);
      }
    } catch (e: any) {
      setError(e?.message || "שגיאה בטעינה");
    }
    setLoading(false);
  }

  useEffect(() => {
    load();
    supabase.from("departments").select("id, name").order("name").then(({ data }) => setDepartments((data ?? []) as { id: string; name: string }[]));
  }, [supabase]);

  const deptName = (id: string) => departments.find(d => d.id === id)?.name;

  async function handleAdd() {
    setAddMsg(null);
    if (!newEmail.trim() || !newPassword) { setAddMsg({ ok: false, text: "צריך אימייל וסיסמה ראשונית" }); return; }
    if (newPassword.length < MIN_PASSWORD) { setAddMsg({ ok: false, text: `הסיסמה צריכה להיות לפחות ${MIN_PASSWORD} תווים` }); return; }
    setAdding(true);
    try {
      const res = await fetch("/api/admins/add", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: newEmail, password: newPassword, access: newAccess.full ? null : newAccess }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAddMsg({ ok: false, text: "לא נוסף: " + (data.error || "שגיאה") });
      } else {
        setAddMsg({ ok: true, text: `${newEmail.trim()} נוסף/ה — ${accessSummary(newAccess, deptName)}.` });
        setNewEmail("");
        setNewPassword("");
        setNewAccess(FULL_ACCESS);
        load();
      }
    } catch (e: any) {
      setAddMsg({ ok: false, text: "לא נוסף: " + (e?.message || "שגיאה") });
    }
    setAdding(false);
  }

  function startEdit(a: Admin) {
    setRemoving(null);
    setRowMsg(null);
    setEditing(a.email);
    setDraft(a.access);
  }

  async function saveAccess(email: string) {
    setSaving(true);
    setRowMsg(null);
    try {
      const res = await fetch("/api/admins/access", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, access: draft.full ? null : draft }),
      });
      const data = await res.json();
      if (!res.ok) setRowMsg({ email, ok: false, text: "לא נשמר: " + (data.error || "שגיאה") });
      else {
        setList(l => l.map(a => (a.email === email ? { ...a, access: data.access } : a)));
        setEditing(null);
        setRowMsg({ email, ok: true, text: "ההרשאות נשמרו. הן חלות מהעמוד הבא שהמנהל/ת פותח/ת." });
      }
    } catch (e: any) {
      setRowMsg({ email, ok: false, text: "לא נשמר: " + (e?.message || "שגיאה") });
    }
    setSaving(false);
  }

  async function handleRemove(email: string) {
    setSaving(true);
    setRowMsg(null);
    try {
      const res = await fetch("/api/admins/remove", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, alsoDeleteAuth: false }),
      });
      const data = await res.json();
      if (!res.ok) setRowMsg({ email, ok: false, text: "לא הוסר: " + (data.error || "שגיאה") });
      else { setRemoving(null); load(); }
    } catch (e: any) {
      setRowMsg({ email, ok: false, text: "לא הוסר: " + (e?.message || "שגיאה") });
    }
    setSaving(false);
  }

  const envOnly = envAdmins.filter(e => !list.some(a => a.email === e));

  return (
    <div dir="rtl" className="p-6 md:p-8 max-w-3xl">
      <div className="mb-6 flex items-center gap-3">
        <ShieldCheck className="h-8 w-8 text-emerald-700" />
        <div>
          <h1 className="text-3xl font-bold">מנהלי מערכת</h1>
          <p className="text-muted-foreground">מי נכנס לניהול, ולאילו חלקים</p>
        </div>
      </div>

      <Card className="mb-6">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Plus className="h-5 w-5" /> הוספת מנהל חדש
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="text-sm font-medium" htmlFor="new-admin-email">אימייל</label>
              <Input
                id="new-admin-email"
                dir="ltr"
                type="email"
                placeholder="name@example.com"
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
              />
            </div>
            <div>
              <label className="text-sm font-medium" htmlFor="new-admin-password">סיסמה ראשונית</label>
              <Input
                id="new-admin-password"
                dir="ltr"
                type="text"
                placeholder={`לפחות ${MIN_PASSWORD} תווים`}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
              />
            </div>
          </div>
          <p className="text-xs text-slate-500">
            מוסרים למנהל את הסיסמה הזו. אחרי הכניסה הראשונה הוא מחליף אותה ב״שינוי סיסמה״ (בתחתית התפריט).
          </p>
          <div>
            <div className="mb-1.5 text-sm font-medium">הרשאות</div>
            <AccessEditor value={newAccess} onChange={setNewAccess} departments={departments} />
          </div>
          {addMsg && (
            <p role={addMsg.ok ? "status" : "alert"} className={"rounded-lg px-3 py-2 text-sm font-medium " + (addMsg.ok ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700")}>{addMsg.text}</p>
          )}
          <Button onClick={handleAdd} disabled={adding} className="gap-2">
            {adding ? <><Loader2 className="h-4 w-4 animate-spin" /> יוצר...</> : <><Plus className="h-4 w-4" /> הוסף מנהל</>}
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Users className="h-5 w-5" /> מנהלים קיימים ({list.length + envOnly.length})
          </CardTitle>
        </CardHeader>
        <CardContent>
          {error && (
            <div className="rounded-xl bg-amber-50 border border-amber-300 p-4 mb-3 text-sm text-amber-800 whitespace-pre-wrap">
              {error}
            </div>
          )}
          {accountsError && !error && (
            <div className="rounded-xl bg-amber-50 border border-amber-300 p-3 mb-3 text-sm text-amber-800">{accountsError}</div>
          )}
          {loading ? (
            <p className="text-slate-500 text-center py-6">טוען...</p>
          ) : list.length === 0 && envAdmins.length === 0 ? (
            <p className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
              עוד לא הוגדר אף מנהל, ולכן כרגע כל חשבון רשום יכול להיכנס לניהול.
              מוסיפים כאן את עצמכם (האימייל שאיתו נכנסתם) — ומאותו רגע רק מי שברשימה נכנס.
            </p>
          ) : (
            <div className="space-y-2">
              {envOnly.map((email) => (
                <div key={"env-" + email} className="flex items-center justify-between rounded-xl border p-3">
                  <div>
                    <p className="font-semibold" dir="ltr">{email}</p>
                    <p className="text-xs text-slate-500">מנהל ראשי · גישה מלאה · מוגדר בהגדרות השרת (ADMIN_EMAILS), לא מוסר מכאן</p>
                  </div>
                </div>
              ))}
              {list.map((a) => {
                const isMe = !!me && a.email === me;
                const msg = rowMsg?.email === a.email ? rowMsg : null;
                return (
                  <div key={a.email} className="rounded-xl border p-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-semibold break-all" dir="ltr">{a.email}</p>
                        <p className="text-xs text-slate-500">
                          נוסף ב-{new Date(a.created_at).toLocaleDateString("he-IL")}
                          {a.created_by ? " · ע״י " + a.created_by : ""}
                          {isMe ? " · זה את/ה" : ""}
                        </p>
                        <p className={"mt-1 text-sm " + (a.access.full ? "text-emerald-800" : "text-[#3F2F2D]")}>
                          <span className="font-semibold">{a.isEnv ? "מנהל ראשי · גישה מלאה" : accessSummary(a.access, deptName)}</span>
                        </p>
                        {a.hasAccount === false && (
                          <p className="text-xs text-amber-700">עוד אין לו/ה חשבון כניסה. מוסיפים שוב למעלה עם סיסמה ראשונית.</p>
                        )}
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        {canEditAccess && !a.isEnv && !isMe && a.hasAccount !== false && editing !== a.email && (
                          <Button variant="outline" size="sm" className="gap-1" onClick={() => startEdit(a)}>
                            <KeyRound className="h-4 w-4" /> הרשאות
                          </Button>
                        )}
                        {!isMe && !a.isEnv && (
                          <Button variant="ghost" size="sm" aria-label={"הסרת " + a.email} onClick={() => { setEditing(null); setRowMsg(null); setRemoving(a.email); }}>
                            <Trash2 className="h-4 w-4 text-destructive" />
                          </Button>
                        )}
                      </div>
                    </div>

                    {removing === a.email && (
                      <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg bg-red-50 p-3 text-sm">
                        <span className="flex-1">להסיר את <span dir="ltr">{a.email}</span> מהניהול? החשבון ייחסם ולא יוכל להיכנס. אפשר להוסיף אותו שוב בכל זמן.</span>
                        <Button size="sm" variant="destructive" onClick={() => handleRemove(a.email)} disabled={saving}>הסרה</Button>
                        <Button size="sm" variant="outline" onClick={() => setRemoving(null)} disabled={saving}>ביטול</Button>
                      </div>
                    )}

                    {editing === a.email && (
                      <div className="mt-3 space-y-3 rounded-lg bg-[#FBF9F7] p-3">
                        <AccessEditor value={draft} onChange={setDraft} departments={departments} />
                        <div className="flex gap-2">
                          <Button size="sm" className="gap-1" onClick={() => saveAccess(a.email)} disabled={saving}>
                            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />} שמירת ההרשאות
                          </Button>
                          <Button size="sm" variant="outline" onClick={() => setEditing(null)} disabled={saving}>ביטול</Button>
                        </div>
                      </div>
                    )}

                    {msg && (
                      <p role={msg.ok ? "status" : "alert"} className={"mt-2 rounded-lg px-3 py-2 text-sm font-medium " + (msg.ok ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700")}>{msg.text}</p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
