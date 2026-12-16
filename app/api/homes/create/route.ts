// בית אבות חדש (רק לבעלים של המערכת): השם, קוד קצר, העיר, ומנהל ראשון עם סיסמה ראשונית.
// הבית מתחיל ריק. המנהל הראשון נכנס בדף הכניסה של אוטריקס ומגיע ישר למערכת של הבית.

import { type NextRequest } from "next/server";
import { HOME_CODE } from "@/lib/homes";
import { MIN_PASSWORD } from "@/lib/admin-access";
import { findAuthUser } from "@/lib/admin-users-server";
import { geocodeCity, json, requireOwner } from "@/lib/owner-server";
import { createServiceClient } from "@/lib/supabase/service";

export const dynamic = "force-dynamic";

const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

export async function POST(req: NextRequest) {
  const me = await requireOwner();
  if (!me.ok) return me.response;

  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const name = text(body.name, 60);
  const code = text(body.code, 31).toLowerCase();
  const tagline = text(body.tagline, 80) || null;
  const city = text(body.city, 60) || null;
  const adminEmail = text(body.adminEmail, 200).toLowerCase();
  const adminPassword = typeof body.adminPassword === "string" ? body.adminPassword : "";

  if (!name) return json(400, { error: "חסר שם לבית האבות" });
  if (!HOME_CODE.test(code)) return json(400, { error: "הקוד: אותיות קטנות באנגלית, ספרות ומקף (לפחות 2 תווים)" });
  if (adminEmail && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(adminEmail)) return json(400, { error: "המייל של המנהל לא תקין" });
  if (adminEmail && adminPassword.length < MIN_PASSWORD) return json(400, { error: `סיסמה ראשונית: לפחות ${MIN_PASSWORD} תווים` });

  const db = createServiceClient();

  // עד שמריצים את 022 המסד עוד לא מוכן לבית שני (תפריט, נושאים ומפעילים היו "אחד לכל המערכת")
  const ready = await db.rpc("homes_ready");
  if (ready.error) return json(503, { error: "המסד עוד לא הוכן לכמה בתים. מריצים את scripts/021_homes.sql." });
  if (ready.data !== true) return json(409, { error: "כדי להוסיף בית שני מריצים פעם אחת את scripts/022_homes_finish.sql ב-Supabase." });

  const taken = await db.from("homes").select("id").eq("code", code).maybeSingle();
  if (taken.error) return json(503, { error: "אין חיבור למסד: " + taken.error.message });
  if (taken.data) return json(409, { error: "הקוד הזה כבר בשימוש בבית אחר" });

  if (adminEmail) {
    const existing = await db.from("admins").select("email").eq("email", adminEmail).maybeSingle();
    if (existing.error) return json(503, { error: "אין חיבור למסד: " + existing.error.message });
    if (existing.data) return json(409, { error: "המייל הזה כבר מנהל בבית אבות אחר. כל מנהל שייך לבית אחד." });
  }

  const place = city ? await geocodeCity(city) : null;
  const { data: home, error } = await db.from("homes")
    .insert({ name, code, tagline, city, lat: place?.lat ?? null, lon: place?.lon ?? null })
    .select("id, code, name").single();
  if (error || !home) return json(500, { error: "בית האבות לא נוסף: " + (error?.message ?? "") });

  let note: string | null = city && !place ? "העיר לא נמצאה, ולכן מזג האוויר במסכים יהיה של המיקום הרגיל. אפשר לתקן בעריכה." : null;

  if (adminEmail) {
    const failed = (msg: string) => json(207, { home, error: "בית האבות נוסף, אבל המנהל לא נוצר: " + msg + ". אפשר להוסיף אותו מעמוד מנהלי המערכת של הבית." });
    const created = await db.auth.admin.createUser({ email: adminEmail, password: adminPassword, email_confirm: true });
    if (created.error) {
      const msg = (created.error.message || "").toLowerCase();
      if (!msg.includes("already") && !msg.includes("registered")) return failed(created.error.message);
      // חשבון שכבר קיים (למשל מנהל שהוסר בעבר ונחסם): פותחים אותו, עם הסיסמה שנבחרה עכשיו
      const account = await findAuthUser(db, adminEmail).catch(() => null);
      if (!account) return failed("החשבון לא נמצא");
      const upd = await db.auth.admin.updateUserById(account.id, { password: adminPassword, ban_duration: "none", app_metadata: { admin_access: null } });
      if (upd.error) return failed(upd.error.message);
    }
    const add = await db.from("admins").insert({ email: adminEmail, home_id: home.id, created_by: me.user.email ?? null });
    if (add.error) return failed(add.error.message);
  }

  return json(200, { ok: true, home, note });
}
