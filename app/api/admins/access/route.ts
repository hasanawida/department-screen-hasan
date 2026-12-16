import { NextRequest, NextResponse } from "next/server";
import { envAdminEmails } from "@/lib/supabase/middleware";
import { parseAccess, toStored, type AdminAccess } from "@/lib/admin-access";
import { findAuthUser, requireFullAdmin, serviceClient } from "@/lib/admin-users-server";

// שינוי ההרשאות של מנהל: גישה מלאה, או חלקים / מחלקות נבחרים. נשמר בחשבון שלו (רק השרת יכול לשנות)
export async function POST(req: NextRequest) {
  const me = await requireFullAdmin();
  if (!me.ok) return me.response;

  const admin = serviceClient();
  if (!admin) return NextResponse.json({ error: "SUPABASE_SERVICE_ROLE_KEY לא מוגדר בשרת" }, { status: 500 });

  const body = (await req.json().catch(() => ({}))) as { email?: string; access?: AdminAccess | null };
  const email = (body.email || "").trim().toLowerCase();
  if (!email) return NextResponse.json({ error: "חסר אימייל" }, { status: 400 });

  // כדי שאף אחד לא ינעל את עצמו מחוץ לניהול המנהלים
  if (me.user.email?.toLowerCase() === email) {
    return NextResponse.json({ error: "אי אפשר לשנות את ההרשאות של עצמך. מנהל אחר עם גישה מלאה יכול." }, { status: 400 });
  }
  if (envAdminEmails().includes(email)) {
    return NextResponse.json({ error: "זה מנהל ראשי (מוגדר בהגדרות השרת), ותמיד יש לו גישה מלאה." }, { status: 400 });
  }

  let rowQuery = admin.from("admins").select("email").eq("email", email);
  if (me.homeId) rowQuery = rowQuery.eq("home_id", me.homeId);
  const { data: row, error: rowError } = await rowQuery.maybeSingle();
  if (rowError) return NextResponse.json({ error: rowError.message }, { status: 500 });
  if (!row) return NextResponse.json({ error: "המייל הזה לא ברשימת המנהלים" }, { status: 404 });

  const account = await findAuthUser(admin, email).catch(() => null);
  if (!account) {
    return NextResponse.json({ error: "למנהל הזה עוד אין חשבון כניסה. מוסיפים אותו שוב למעלה, עם סיסמה ראשונית, ובוחרים שם את ההרשאות." }, { status: 404 });
  }

  // null — גישה מלאה (המפתח נמחק מהחשבון)
  const stored = toStored(body.access ?? null);
  const { error } = await admin.auth.admin.updateUserById(account.id, { app_metadata: { admin_access: stored } });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  return NextResponse.json({ ok: true, access: parseAccess(stored) });
}
