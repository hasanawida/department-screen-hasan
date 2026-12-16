// פעולות של הבעלים של המערכת (אוטריקס): הוספת בתי אבות, עריכה, לוגו ומעבר בין בתים.
// הבעלים — מי שמוגדר בשרת ב-ADMIN_EMAILS. הפעולות רצות עם מפתח השרת, רק אחרי הבדיקה כאן.

import { NextResponse } from "next/server";
import type { User } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { isOwnerEmail, syncOwners } from "@/lib/homes-server";

export async function requireOwner(): Promise<{ ok: true; user: User } | { ok: false; response: NextResponse }> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, response: NextResponse.json({ error: "צריך להתחבר" }, { status: 401 }) };
  if (!isOwnerEmail(user.email)) {
    return { ok: false, response: NextResponse.json({ error: "רק הבעלים של המערכת מנהלים את בתי האבות" }, { status: 403 }) };
  }
  try {
    await syncOwners();
  } catch {
    // לא קריטי לפעולה עצמה (היא רצה עם מפתח השרת)
  }
  return { ok: true, user };
}

/** מיקום של עיר (למזג האוויר במסכי ההתמצאות). null — לא נמצא או שאין חיבור */
export async function geocodeCity(city: string): Promise<{ lat: number; lon: number } | null> {
  const name = city.trim();
  if (!name) return null;
  try {
    const res = await fetch(
      "https://geocoding-api.open-meteo.com/v1/search?count=1&language=he&format=json&name=" + encodeURIComponent(name),
      { signal: AbortSignal.timeout(6000), cache: "no-store" },
    );
    if (!res.ok) return null;
    const json = (await res.json()) as { results?: { latitude?: number; longitude?: number }[] };
    const r = json.results?.[0];
    if (typeof r?.latitude !== "number" || typeof r?.longitude !== "number") return null;
    return { lat: r.latitude, lon: r.longitude };
  } catch {
    return null;
  }
}

export const json = (status: number, body: Record<string, unknown>) =>
  NextResponse.json(body, { status, headers: { "cache-control": "no-store" } });
