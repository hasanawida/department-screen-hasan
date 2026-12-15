// הגדרות מסך ההתמצאות מהקישור של המחלקה (‎/settings/<קישור>‎): צבע, שפות, ומה מוצג.
// רק המחלקה של הקישור, ורק ההגדרות שבעמוד הזה (שאר ההגדרות שנשמרו מהניהול לא משתנות).

import { NextResponse, type NextRequest } from "next/server";
import { principalForRequest } from "@/lib/link-access";
import { createServiceClient } from "@/lib/supabase/service";

export const dynamic = "force-dynamic";

const json = (status: number, body: Record<string, unknown>) =>
  NextResponse.json(body, { status, headers: { "cache-control": "no-store" } });

const LANGS = ["he", "ar", "ru", "en"];
const BOOLEAN_KEYS = [
  "show_activities", "show_menu", "show_staff", "show_announcement", "show_calming", "show_hebrew_date",
  "show_weather", "show_anchors", "show_logo", "show_department",
];

/** רק המפתחות שהעמוד הזה עורך, ורק ערכים תקינים */
function cleanSettings(input: unknown): Record<string, unknown> {
  const s = input && typeof input === "object" && !Array.isArray(input) ? (input as Record<string, unknown>) : {};
  const out: Record<string, unknown> = {};
  if (Array.isArray(s.languages)) {
    const langs = Array.from(new Set(s.languages.filter((l): l is string => typeof l === "string" && LANGS.includes(l))));
    if (langs.length) out.languages = langs;
  }
  const secs = Number(s.lang_interval_seconds);
  if (Number.isFinite(secs) && secs >= 3 && secs <= 3600) out.lang_interval_seconds = Math.round(secs);
  for (const k of BOOLEAN_KEYS) if (typeof s[k] === "boolean") out[k] = s[k];
  if (s.display_orientation === "landscape" || s.display_orientation === "portrait") out.display_orientation = s.display_orientation;
  return out;
}

async function departmentOf(req: NextRequest) {
  const principal = await principalForRequest(req);
  return principal?.kind === "department" ? principal : null;
}

export async function GET(req: NextRequest) {
  let dept;
  try { dept = await departmentOf(req); } catch { return json(503, { error: "אין חיבור כרגע" }); }
  if (!dept) return json(404, { error: "not_found" });
  const { data, error } = await createServiceClient().from("departments")
    .select("name, code, orientation_color, orientation_settings").eq("id", dept.departmentId).maybeSingle();
  if (error) return json(503, { error: error.message });
  if (!data) return json(404, { error: "not_found" });
  return json(200, data as Record<string, unknown>);
}

export async function POST(req: NextRequest) {
  let dept;
  try { dept = await departmentOf(req); } catch { return json(503, { error: "אין חיבור כרגע" }); }
  if (!dept) return json(404, { error: "הקישור לא פעיל" });

  let body: { orientation_color?: unknown; orientation_settings?: unknown } = {};
  try { body = await req.json(); } catch { return json(400, { error: "בקשה לא תקינה" }); }
  const color = typeof body.orientation_color === "string" && /^#[0-9a-fA-F]{3,8}$/.test(body.orientation_color) ? body.orientation_color : null;
  if (!color) return json(400, { error: "צבע לא תקין" });

  const db = createServiceClient();
  const cur = await db.from("departments").select("orientation_settings").eq("id", dept.departmentId).maybeSingle();
  if (cur.error) return json(503, { error: cur.error.message });
  const base = cur.data?.orientation_settings && typeof cur.data.orientation_settings === "object" ? (cur.data.orientation_settings as Record<string, unknown>) : {};
  const { data, error } = await db.from("departments")
    .update({ orientation_color: color, orientation_settings: { ...base, ...cleanSettings(body.orientation_settings) } })
    .eq("id", dept.departmentId).select("id");
  if (error) return json(503, { error: error.message });
  if (!data?.length) return json(404, { error: "המחלקה לא נמצאה" });
  return json(200, { ok: true });
}
