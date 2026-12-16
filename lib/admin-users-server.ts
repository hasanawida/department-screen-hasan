// ניהול המנהלים בשרת: בדיקה שמי שפונה הוא מנהל עם גישה מלאה, וגישה לחשבונות (עם מפתח השרת)
import { NextResponse } from "next/server";
import { createClient as createAdminClient, type SupabaseClient, type User } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { accessOfUser } from "@/lib/admin-access-server";

/**
 * המנהל שפונה, אם יש לו גישה מלאה; אחרת — תשובת שגיאה מוכנה.
 * homeId — בית האבות שלו (המנהלים שהוא מנהל הם של הבית הזה בלבד). null — המסד עוד לא הוכן לכמה בתים.
 */
export async function requireFullAdmin(): Promise<{ ok: true; user: User; homeId: string | null } | { ok: false; response: NextResponse }> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  if (!accessOfUser(user).full) return { ok: false, response: NextResponse.json({ error: "רק מנהל עם גישה מלאה מנהל את המנהלים" }, { status: 403 }) };
  const home = await supabase.rpc("my_home");
  return { ok: true, user, homeId: !home.error && typeof home.data === "string" ? home.data : null };
}

/** לקוח עם מפתח השרת (רק בשרת). null — המפתח לא מוגדר */
export function serviceClient(): SupabaseClient | null {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) return null;
  return createAdminClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

/** כל החשבונות (בדפים של 1000) */
export async function listAuthUsers(admin: SupabaseClient): Promise<User[]> {
  const out: User[] = [];
  for (let page = 1; page <= 20; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw new Error(error.message);
    out.push(...data.users);
    if (data.users.length < 1000) break;
  }
  return out;
}

export async function findAuthUser(admin: SupabaseClient, email: string): Promise<User | null> {
  const lc = email.trim().toLowerCase();
  return (await listAuthUsers(admin)).find(u => u.email?.toLowerCase() === lc) ?? null;
}
