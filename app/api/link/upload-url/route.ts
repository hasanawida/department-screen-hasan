// העלאת תמונה מקישור אישי (תמונה של מנה מהדיאטנית): השרת בודק את הקישור ואת שם הקובץ,
// ונותן כתובת העלאה חד-פעמית. הקובץ עצמו עולה מהדפדפן ישר לאחסון (בלי לעבור כאן),
// כך שהאחסון לא צריך לאפשר העלאה לכל מי שמחזיק את המפתח הציבורי.

import { NextResponse, type NextRequest } from "next/server";
import { principalForRequest } from "@/lib/link-access";
import { uploadPathAllowed } from "@/lib/link-policy";
import { createServiceClient } from "@/lib/supabase/service";

export const dynamic = "force-dynamic";

const json = (status: number, body: Record<string, unknown>) =>
  NextResponse.json(body, { status, headers: { "cache-control": "no-store" } });

export async function POST(req: NextRequest) {
  let principal;
  try {
    principal = await principalForRequest(req);
  } catch {
    return json(503, { message: "אין חיבור כרגע. מנסים שוב בעוד רגע.", statusCode: "503" });
  }
  if (!principal) return json(401, { message: "הקישור לא פעיל", statusCode: "401" });

  let path = "";
  try {
    path = String(((await req.json()) as { path?: unknown })?.path ?? "");
  } catch {
    /* בקשה לא תקינה */
  }
  const inBucket = uploadPathAllowed(principal, path);
  if (!inBucket) return json(403, { message: "אין הרשאה להעלות את הקובץ הזה", statusCode: "403" });

  const { data, error } = await createServiceClient().storage.from("department-media").createSignedUploadUrl(inBucket, { upsert: true });
  if (error || !data) return json(502, { message: "ההעלאה לא הצליחה: " + (error?.message ?? ""), statusCode: "502" });
  return json(200, { signedUrl: data.signedUrl });
}
