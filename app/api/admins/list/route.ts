import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { envAdminEmails } from "@/lib/supabase/middleware";
import { parseAccess } from "@/lib/admin-access";
import { listAuthUsers, requireFullAdmin, serviceClient } from "@/lib/admin-users-server";
import { isOwnerEmail } from "@/lib/homes-server";

export const dynamic = "force-dynamic";

export async function GET() {
  const me = await requireFullAdmin();
  if (!me.ok) return me.response;

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("admins")
    .select("email, created_at, created_by")
    .order("created_at", { ascending: true });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  // ההרשאות של כל מנהל נשמרות בחשבון שלו — קוראים אותן עם מפתח השרת
  const admin = serviceClient();
  let accounts: Map<string, unknown> | null = null;
  let accountsError: string | null = admin ? null : "SUPABASE_SERVICE_ROLE_KEY לא מוגדר בשרת, ולכן אי אפשר לראות ולשנות הרשאות.";
  if (admin) {
    try {
      const users = await listAuthUsers(admin);
      accounts = new Map(users.filter(u => u.email).map(u => [u.email!.toLowerCase(), u.app_metadata?.admin_access]));
    } catch (e) {
      accountsError = "ההרשאות לא נטענו: " + (e instanceof Error ? e.message : String(e));
    }
  }

  const envAdmins = envAdminEmails();
  const admins = ((data ?? []) as { email: string; created_at: string; created_by: string | null }[]).map(a => {
    const email = String(a.email).toLowerCase();
    const isEnv = envAdmins.includes(email);
    return {
      ...a,
      // מנהל שמוגדר בשרת — תמיד גישה מלאה
      access: isEnv ? parseAccess(null) : parseAccess(accounts?.get(email)),
      hasAccount: accounts ? accounts.has(email) : null,
      isEnv,
    };
  });

  // envAdmins — מנהלים שמוגדרים בשרת (ADMIN_EMAILS). הם תמיד מורשים, ואי אפשר להסיר אותם מכאן
  // המיילים של הבעלים של המערכת גלויים רק לבעלים עצמם (לא למנהלים של בתי האבות)
  return NextResponse.json({ admins, envAdmins: isOwnerEmail(me.user.email) ? envAdmins : [], me: me.user.email?.toLowerCase() ?? null, canEditAccess: !!accounts, accountsError });
}
