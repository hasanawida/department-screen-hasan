// בתי האבות — בצד השרת: הבית של המנהל המחובר, הבית של מחלקה או של כתובת, והבעלים של המערכת.

import type { SupabaseClient } from "@supabase/supabase-js";
import { HOME_COLUMNS, HOME_CODE, asHome, type HomeBrand } from "./homes";
import { createServiceClient } from "./supabase/service";
import { envAdminEmails } from "./supabase/middleware";

/** הבית של המשתמש המחובר (לפי המסד: מנהל — הבית שלו; בעלים — הבית שבחר). null — אין לו בית */
export async function currentHome(supabase: SupabaseClient): Promise<HomeBrand | null> {
  const { data, error } = await supabase.rpc("current_home");
  if (error) throw new Error("current_home: " + error.message);
  return asHome(Array.isArray(data) ? data[0] : data);
}

export async function homeById(db: SupabaseClient, id: string | null | undefined): Promise<HomeBrand | null> {
  if (!id) return null;
  const { data, error } = await db.from("homes").select(HOME_COLUMNS).eq("id", id).maybeSingle();
  if (error) throw new Error("homes: " + error.message);
  return asHome(data);
}

export async function homeByCode(db: SupabaseClient, code: string | null | undefined): Promise<HomeBrand | null> {
  const c = String(code ?? "").trim().toLowerCase();
  if (!HOME_CODE.test(c)) return null;
  const { data, error } = await db.from("homes").select(HOME_COLUMNS).eq("code", c).maybeSingle();
  if (error) throw new Error("homes: " + error.message);
  return asHome(data);
}

/** הבית הראשון במערכת (אשכולות) — לכתובות ישנות שאין בהן בית */
export async function firstHome(db: SupabaseClient): Promise<HomeBrand | null> {
  const { data, error } = await db.from("homes").select(HOME_COLUMNS).order("created_at", { ascending: true }).order("id").limit(1);
  if (error) throw new Error("homes: " + error.message);
  return asHome(data?.[0]);
}

/** הבית לפי הקוד בכתובת (‎?home=‎), ובלי קוד — הבית הראשון. קוד שלא קיים — null */
export async function homeForParam(db: SupabaseClient, code: string | null | undefined): Promise<HomeBrand | null> {
  return code ? homeByCode(db, code) : firstHome(db);
}

/** הבעלים של המערכת (אוטריקס): מי שמוגדר בשרת ב-ADMIN_EMAILS. רואה את כל הבתים ומוסיף בתים */
export function isOwnerEmail(email: string | null | undefined): boolean {
  const e = String(email ?? "").trim().toLowerCase();
  return !!e && envAdminEmails().includes(e);
}

// המסד צריך לדעת מי הבעלים (כדי לתת להם את כל הבתים). נרשם פעם אחת לכל שרת;
// בעלים שהוסר מ-ADMIN_EMAILS נשאר במסד עד שמוחקים אותו ידנית (כדי שסביבה בלי ההגדרה לא תמחק בעלים).
let ownersSynced: Promise<void> | null = null;

export function syncOwners(): Promise<void> {
  if (!ownersSynced) {
    ownersSynced = (async () => {
      const emails = envAdminEmails();
      if (!emails.length) return;
      const { error } = await createServiceClient().from("platform_owners")
        .upsert(emails.map(email => ({ email })), { onConflict: "email", ignoreDuplicates: true });
      if (error) throw new Error("platform_owners: " + error.message);
    })().catch(e => {
      ownersSynced = null;
      throw e;
    });
  }
  return ownersSynced;
}
