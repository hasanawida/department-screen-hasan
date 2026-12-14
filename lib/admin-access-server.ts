// ההרשאות של המנהל המחובר — לעמודים ולנתיבים שרצים בשרת
import type { User } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { envAdminEmails } from "@/lib/supabase/middleware";
import { FULL_ACCESS, parseAccess, type AdminAccess } from "@/lib/admin-access";

/** מנהל שמוגדר בשרת (ADMIN_EMAILS) — תמיד גישה מלאה. אחרת — מה שנשמר בחשבון שלו */
export function accessOfUser(user: Pick<User, "email" | "app_metadata"> | null | undefined): AdminAccess {
  const email = user?.email?.toLowerCase() ?? "";
  if (email && envAdminEmails().includes(email)) return FULL_ACCESS;
  return parseAccess(user?.app_metadata?.admin_access);
}

/** המשתמש המחובר וההרשאות שלו */
export async function getAdminAccess(): Promise<{ user: User | null; access: AdminAccess }> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  return { user, access: accessOfUser(user) };
}
