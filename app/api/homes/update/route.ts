// עריכת בית אבות (רק לבעלים): השם, השורה שמתחת לשם, והעיר (למזג האוויר במסכי ההתמצאות)

import { type NextRequest } from "next/server";
import { geocodeCity, json, requireOwner } from "@/lib/owner-server";
import { createServiceClient } from "@/lib/supabase/service";

export const dynamic = "force-dynamic";

const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

export async function POST(req: NextRequest) {
  const me = await requireOwner();
  if (!me.ok) return me.response;

  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const id = typeof body.id === "string" ? body.id : "";
  const name = text(body.name, 60);
  const tagline = text(body.tagline, 80) || null;
  const city = text(body.city, 60) || null;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return json(400, { error: "בית לא תקין" });
  if (!name) return json(400, { error: "חסר שם לבית האבות" });

  const db = createServiceClient();
  const cur = await db.from("homes").select("city").eq("id", id).maybeSingle();
  if (cur.error) return json(503, { error: "אין חיבור למסד: " + cur.error.message });
  if (!cur.data) return json(404, { error: "בית האבות לא נמצא" });

  const patch: Record<string, unknown> = { name, tagline, city };
  let note: string | null = null;
  if ((cur.data.city ?? null) !== city) {
    const place = city ? await geocodeCity(city) : null;
    patch.lat = place?.lat ?? null;
    patch.lon = place?.lon ?? null;
    if (city && !place) note = "העיר לא נמצאה, ולכן מזג האוויר במסכים יהיה של המיקום הרגיל.";
  }
  const { error } = await db.from("homes").update(patch).eq("id", id);
  if (error) return json(500, { error: "לא נשמר: " + error.message });
  return json(200, { ok: true, note });
}
