// מעבר בין בתי אבות (רק לבעלים של המערכת): מכאן והלאה הניהול מציג את הנתונים של הבית שנבחר.
// המסד עצמו מסנן לפי הבחירה (home_choice, ראו scripts/021_homes.sql).

import { type NextRequest } from "next/server";
import { json, requireOwner } from "@/lib/owner-server";
import { createServiceClient } from "@/lib/supabase/service";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const me = await requireOwner();
  if (!me.ok) return me.response;
  const body = (await req.json().catch(() => ({}))) as { id?: unknown };
  const id = typeof body.id === "string" ? body.id : "";
  if (!/^[0-9a-f-]{36}$/i.test(id)) return json(400, { error: "בית לא תקין" });

  const db = createServiceClient();
  const { data: home, error } = await db.from("homes").select("id").eq("id", id).maybeSingle();
  if (error) return json(503, { error: "אין חיבור למסד: " + error.message });
  if (!home) return json(404, { error: "בית האבות לא נמצא" });

  const email = String(me.user.email ?? "").toLowerCase();
  const { error: saveError } = await db.from("home_choice")
    .upsert({ email, home_id: id, updated_at: new Date().toISOString() }, { onConflict: "email" });
  if (saveError) return json(500, { error: "המעבר לא נשמר: " + saveError.message });
  return json(200, { ok: true });
}
