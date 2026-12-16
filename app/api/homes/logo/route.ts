// הלוגו של בית אבות (רק לבעלים): העלאה של תמונה, או הסרה (ואז השם של הבית מוצג בכתב).
// הלוגו מוצג בניהול, בלוחות של המחלקות, במסכי ההתמצאות ובעמודי הצוות של הבית.

import { type NextRequest } from "next/server";
import { json, requireOwner } from "@/lib/owner-server";
import { createServiceClient } from "@/lib/supabase/service";

export const dynamic = "force-dynamic";

const MAX_BYTES = 3 * 1024 * 1024;
const TYPES: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/svg+xml": "svg" };
const ID = /^[0-9a-f-]{36}$/i;

export async function POST(req: NextRequest) {
  const me = await requireOwner();
  if (!me.ok) return me.response;

  const form = await req.formData().catch(() => null);
  const id = String(form?.get("id") ?? "");
  const file = form?.get("file");
  if (!ID.test(id)) return json(400, { error: "בית לא תקין" });
  if (!(file instanceof File) || !file.size) return json(400, { error: "לא נבחרה תמונה" });
  const ext = TYPES[file.type];
  if (!ext) return json(400, { error: "הלוגו צריך להיות תמונה: PNG, JPG, WEBP או SVG" });
  if (file.size > MAX_BYTES) return json(400, { error: "התמונה גדולה מדי (עד 3MB)" });

  const db = createServiceClient();
  const home = await db.from("homes").select("id").eq("id", id).maybeSingle();
  if (home.error) return json(503, { error: "אין חיבור למסד: " + home.error.message });
  if (!home.data) return json(404, { error: "בית האבות לא נמצא" });

  const path = `homes/${id}/logo-${Date.now()}.${ext}`;
  const up = await db.storage.from("department-media").upload(path, Buffer.from(await file.arrayBuffer()), { contentType: file.type, upsert: true });
  if (up.error) return json(500, { error: "ההעלאה נכשלה: " + up.error.message });
  const url = db.storage.from("department-media").getPublicUrl(path).data.publicUrl;

  const { error } = await db.from("homes").update({ logo_url: url }).eq("id", id);
  if (error) return json(500, { error: "הלוגו לא נשמר: " + error.message });
  return json(200, { ok: true, logo_url: url });
}

export async function DELETE(req: NextRequest) {
  const me = await requireOwner();
  if (!me.ok) return me.response;
  const id = new URL(req.url).searchParams.get("id") ?? "";
  if (!ID.test(id)) return json(400, { error: "בית לא תקין" });
  const { error } = await createServiceClient().from("homes").update({ logo_url: null }).eq("id", id);
  if (error) return json(500, { error: "לא נשמר: " + error.message });
  return json(200, { ok: true });
}
