import { NextRequest, NextResponse } from "next/server";
import { toStored, type AdminAccess } from "@/lib/admin-access";
import { findAuthUser, requireFullAdmin, serviceClient } from "@/lib/admin-users-server";
import { MIN_PASSWORD } from "@/lib/admin-access";

export async function POST(req: NextRequest) {
  const me = await requireFullAdmin();
  if (!me.ok) return me.response;

  const admin = serviceClient();
  if (!admin) {
    return NextResponse.json(
      { error: "SUPABASE_SERVICE_ROLE_KEY לא מוגדר ב-Vercel env" },
      { status: 500 }
    );
  }

  const body = (await req.json().catch(() => ({}))) as { email?: string; password?: string; access?: AdminAccess | null };
  const email = (body.email || "").trim().toLowerCase();
  const password = body.password || "";
  // ההרשאות של המנהל החדש. null — גישה מלאה
  const stored = toStored(body.access ?? null);

  if (!email || !email.includes("@")) {
    return NextResponse.json({ error: "אימייל לא תקין" }, { status: 400 });
  }
  if (!password || password.length < MIN_PASSWORD) {
    return NextResponse.json({ error: `סיסמה חייבת להכיל לפחות ${MIN_PASSWORD} תווים` }, { status: 400 });
  }
  // כדי שאף אחד לא ינעל את עצמו מחוץ לניהול המנהלים
  if (stored && me.user.email?.toLowerCase() === email) {
    return NextResponse.json({ error: "אי אפשר להגביל את ההרשאות של עצמך" }, { status: 400 });
  }

  // מנהל של בית אבות אחר לא עובר לבית הזה (כל מנהל שייך לבית אחד)
  if (me.homeId) {
    const { data: other, error: otherError } = await admin.from("admins").select("home_id").eq("email", email).maybeSingle();
    if (otherError) return NextResponse.json({ error: otherError.message }, { status: 500 });
    if (other && other.home_id !== me.homeId) {
      return NextResponse.json({ error: "המייל הזה כבר מנהל בבית אבות אחר. כל מנהל שייך לבית אחד." }, { status: 409 });
    }
  }

  // צור משתמש ב-auth (או הפוך קיים למאושר)
  const created = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    app_metadata: stored ? { admin_access: stored } : undefined,
  });

  if (created.error) {
    // אם כבר קיים — לא נכשל; רק נוסיף לטבלת admins, עם ההרשאות שנבחרו עכשיו
    const msg = (created.error.message || "").toLowerCase();
    const alreadyExists = msg.includes("already") || msg.includes("registered");
    if (!alreadyExists) {
      return NextResponse.json({ error: created.error.message }, { status: 400 });
    }
    const existing = await findAuthUser(admin, email).catch(() => null);
    if (existing) {
      // חשבון של מנהל שהוסר קודם (ונחסם) — החסימה מוסרת, וההרשאות שנבחרו עכשיו נשמרות
      const { error } = await admin.auth.admin.updateUserById(existing.id, { app_metadata: { admin_access: stored }, ban_duration: "none" });
      if (error) return NextResponse.json({ error: "ההרשאות לא נשמרו: " + error.message }, { status: 500 });
    }
  }

  // הוסף לטבלת admins
  const { error: insertErr } = await admin
    .from("admins")
    .upsert({ email, created_by: me.user.email ?? null, ...(me.homeId ? { home_id: me.homeId } : {}) }, { onConflict: "email" });

  if (insertErr) {
    return NextResponse.json({ error: insertErr.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
