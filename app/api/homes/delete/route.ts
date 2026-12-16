// מחיקת בית אבות (רק לבעלים): הבית וכל מה שבו — מחלקות, דיירים, פעילויות, תפריט, מסכים וטלוויזיות.
// אי אפשר לבטל. כדי שזה לא יקרה בטעות: מקלידים את השם של הבית, והבית הראשון של המערכת לא נמחק כאן.
// המנהלים של הבית נחסמים (כמו מנהל שהוסר), כדי שלא יוכלו להתחבר ישירות למסד.

import { type NextRequest } from "next/server";
import { findAuthUser } from "@/lib/admin-users-server";
import { isOwnerEmail } from "@/lib/homes-server";
import { json, requireOwner } from "@/lib/owner-server";
import { createServiceClient } from "@/lib/supabase/service";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const me = await requireOwner();
  if (!me.ok) return me.response;

  const body = (await req.json().catch(() => ({}))) as { id?: unknown; confirm?: unknown };
  const id = typeof body.id === "string" ? body.id : "";
  const confirm = typeof body.confirm === "string" ? body.confirm.trim() : "";
  if (!/^[0-9a-f-]{36}$/i.test(id)) return json(400, { error: "בית לא תקין" });

  const db = createServiceClient();
  const { data: homes, error } = await db.from("homes").select("id, name").order("created_at", { ascending: true }).order("id");
  if (error) return json(503, { error: "אין חיבור למסד: " + error.message });
  const home = (homes ?? []).find(h => h.id === id);
  if (!home) return json(404, { error: "בית האבות לא נמצא" });
  if (homes?.[0]?.id === id) return json(400, { error: "את הבית הראשון של המערכת לא מוחקים מכאן." });
  if (confirm !== String(home.name).trim()) return json(400, { error: "כדי למחוק, מקלידים את השם של הבית בדיוק כמו שהוא כתוב." });

  const { data: admins } = await db.from("admins").select("email").eq("home_id", id);
  const { error: delError } = await db.from("homes").delete().eq("id", id);
  if (delError) return json(500, { error: "הבית לא נמחק: " + delError.message });

  let blocked = 0;
  for (const a of (admins ?? []) as { email: string }[]) {
    const email = String(a.email).toLowerCase();
    if (isOwnerEmail(email)) continue;
    const account = await findAuthUser(db, email).catch(() => null);
    if (!account) continue;
    const res = await db.auth.admin.updateUserById(account.id, { ban_duration: "876000h" });
    if (!res.error) blocked++;
  }
  return json(200, { ok: true, blocked });
}
