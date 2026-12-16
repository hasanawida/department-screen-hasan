// הנתונים של עמודי הקישור האישי (דיאטנית, פיזיותרפיה, נוכחות) עוברים כאן — ולא ישירות למסד.
// הבקשה נבנית בדפדפן כרגיל (lib/supabase/link-client), השרת בודק את הקישור ואת הבקשה
// (lib/link-policy) ומעביר אותה למסד עם מפתח השרת. התשובה חוזרת כמו שהיא.

import { NextResponse, type NextRequest } from "next/server";
import { principalForRequest } from "@/lib/link-access";
import { checkLinkRequest } from "@/lib/link-policy";
import { createServiceClient, serviceKey, supabaseUrl } from "@/lib/supabase/service";

export const dynamic = "force-dynamic";

const REQUEST_HEADERS = ["accept", "content-type", "range", "range-unit"];
const RESPONSE_HEADERS = ["content-type", "content-range", "preference-applied"];

const json = (status: number, message: string) =>
  NextResponse.json({ message, code: "LINK" + status, details: null, hint: null }, { status, headers: { "cache-control": "no-store" } });

async function handle(req: NextRequest, ctx: { params: { table: string } | Promise<{ table: string }> }) {
  const { table } = await ctx.params;
  const method = req.method.toUpperCase();

  let principal;
  try {
    principal = await principalForRequest(req);
  } catch {
    return json(503, "אין חיבור למסד כרגע. מנסים שוב בעוד רגע.");
  }
  if (!principal) return json(401, "הקישור לא פעיל. מבקשים מהמנהל את הקישור העדכני.");

  const body = method === "POST" || method === "PATCH" ? await req.text() : undefined;
  const check = checkLinkRequest(principal, table, method, new URL(req.url).searchParams, body);
  if (!check.ok) return json(check.status, check.message);

  // עדכון שמעביר שורה למחלקה: רק למחלקה של בית האבות של הקישור
  if (check.departments.length && principal.homeId) {
    const ids = Array.from(new Set(check.departments));
    const { data: own, error } = await createServiceClient().from("departments").select("id").in("id", ids).eq("home_id", principal.homeId);
    if (error) return json(503, "אין חיבור למסד כרגע. מנסים שוב בעוד רגע.");
    if ((own ?? []).length !== ids.length) return json(403, "אפשר לשמור רק במחלקות של בית האבות של הקישור");
  }

  const headers = new Headers({ apikey: serviceKey(), authorization: "Bearer " + serviceKey() });
  for (const h of REQUEST_HEADERS) {
    const v = req.headers.get(h);
    if (v) headers.set(h, v);
  }
  // העדפות של התשובה (return=, resolution=, count=, missing=) — בלי שליטה בטרנזקציה
  const prefer = (req.headers.get("prefer") ?? "").split(",").map(s => s.trim()).filter(s => /^(return|resolution|count|missing)=/.test(s));
  if (prefer.length) headers.set("prefer", prefer.join(","));

  const qs = check.params.toString();
  let res: Response;
  try {
    res = await fetch(`${supabaseUrl()}/rest/v1/${table}${qs ? "?" + qs : ""}`, { method, headers, body: check.body, cache: "no-store" });
  } catch {
    return json(503, "אין חיבור למסד כרגע. מנסים שוב בעוד רגע.");
  }

  const out = new Headers({ "cache-control": "no-store" });
  for (const h of RESPONSE_HEADERS) {
    const v = res.headers.get(h);
    if (v) out.set(h, v);
  }
  const text = method === "HEAD" || res.status === 204 ? null : await res.text();
  return new NextResponse(text, { status: res.status, headers: out });
}

export { handle as GET, handle as HEAD, handle as POST, handle as PATCH, handle as DELETE };
