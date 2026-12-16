import { NextRequest, NextResponse } from "next/server";
import { findAuthUser, requireFullAdmin, serviceClient } from "@/lib/admin-users-server";
import { envAdminEmails } from "@/lib/supabase/middleware";

export async function POST(req: NextRequest) {
  const me = await requireFullAdmin();
  if (!me.ok) return me.response;
  const user = me.user;

  const admin = serviceClient();
  if (!admin) {
    return NextResponse.json({ error: "SUPABASE_SERVICE_ROLE_KEY לא מוגדר" }, { status: 500 });
  }

  const { email, alsoDeleteAuth } = (await req.json()) as {
    email?: string;
    alsoDeleteAuth?: boolean;
  };
  const normalized = (email || "").trim().toLowerCase();
  if (!normalized) return NextResponse.json({ error: "חסר אימייל" }, { status: 400 });

  // הגן מפני מחיקת עצמך
  if (user.email?.toLowerCase() === normalized) {
    return NextResponse.json({ error: "לא ניתן למחוק את עצמך" }, { status: 400 });
  }
  // מנהל ראשי (ADMIN_EMAILS) מוגדר בשרת — לא מוסר מכאן (וגם לא נחסם)
  if (envAdminEmails().includes(normalized)) {
    return NextResponse.json({ error: "זה מנהל ראשי שמוגדר בהגדרות השרת, ולא מוסרים אותו מכאן" }, { status: 400 });
  }

  // הסר מטבלת admins (גורם לחסימה מיידית ב-middleware) — רק מנהל של הבית הזה
  let del = admin.from("admins").delete().eq("email", normalized);
  if (me.homeId) del = del.eq("home_id", me.homeId);
  const { data: removed, error: delErr } = await del.select("email");
  if (delErr) return NextResponse.json({ error: delErr.message }, { status: 500 });
  if (me.homeId && !(removed ?? []).length) return NextResponse.json({ error: "המנהל הזה לא נמצא ברשימה של בית האבות" }, { status: 404 });

  // החשבון נחסם: בלי זה מנהל שהוסר יכול עדיין להתחבר ישירות למסד הנתונים (לא דרך המערכת) ולשנות נתונים.
  // כשמוסיפים אותו שוב — החסימה מוסרת
  if (!alsoDeleteAuth) {
    const account = await findAuthUser(admin, normalized).catch(() => null);
    if (account) {
      const { error: banErr } = await admin.auth.admin.updateUserById(account.id, { ban_duration: "876000h" });
      if (banErr) return NextResponse.json({ error: "הוסר מהרשימה, אבל החשבון לא נחסם: " + banErr.message }, { status: 500 });
    }
  }

  // אופציונלי — מחיקת חשבון ה-auth לגמרי
  if (alsoDeleteAuth) {
    const { data: users, error: listErr } = await admin.auth.admin.listUsers();
    if (!listErr && users?.users) {
      const match = users.users.find((u) => u.email?.toLowerCase() === normalized);
      if (match) await admin.auth.admin.deleteUser(match.id);
    }
  }

  return NextResponse.json({ ok: true });
}
