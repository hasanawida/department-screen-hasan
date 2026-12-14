// זיהוי קישור אישי (בצד השרת): של מי הקישור, ומה מותר לו (ראו lib/link-policy).

import { createServiceClient } from "@/lib/supabase/service";
import type { LinkPrincipal } from "@/lib/link-policy";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** הקישורים הם UUID, או מחרוזת אקראית ארוכה (קישורים ישנים של מפעילים) */
const LINK_TOKEN = /^[A-Za-z0-9-]{8,64}$/;
export const LINK_TOKEN_HEADER = "x-link-token";

// קישור שנבדק נשמר לדקה, כדי שלא כל בקשה מהעמוד תחפש אותו שוב במסד
const cache = new Map<string, { principal: LinkPrincipal | null; at: number }>();
const TTL_MS = 60_000;

/** של מי הקישור. null — אין קישור כזה. זורק בתקלת חיבור (כדי שלא יוצג "הקישור לא פעיל" על קישור תקין) */
export async function principalForToken(raw: string | null | undefined): Promise<LinkPrincipal | null> {
  const token = String(raw ?? "").trim();
  if (!LINK_TOKEN.test(token)) return null;
  const hit = cache.get(token);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.principal;

  const db = createServiceClient();
  const none = Promise.resolve({ data: [] as { role: string }[], error: null });
  const [staff, instructor, department] = await Promise.all([
    UUID.test(token) ? db.from("staff_links").select("role").eq("token", token).limit(1) : none,
    db.from("instructors").select("name").eq("view_token", token).limit(1),
    db.from("departments").select("id, name").eq("view_token", token).limit(1),
  ]);
  const error = staff.error ?? instructor.error ?? department.error;
  if (error) throw new Error("link lookup: " + error.message);

  let principal: LinkPrincipal | null = null;
  const role = (staff.data?.[0] as { role?: string } | undefined)?.role;
  const inst = instructor.data?.[0] as { name?: string } | undefined;
  const dept = department.data?.[0] as { id: string; name: string } | undefined;
  if (role === "dietitian" || role === "physio") principal = { kind: role };
  else if (inst?.name) principal = { kind: "instructor", name: inst.name };
  else if (dept) principal = { kind: "department", departmentId: String(dept.id), name: dept.name };

  if (cache.size > 500) cache.clear();
  cache.set(token, { principal, at: Date.now() });
  return principal;
}

export function principalForRequest(req: Request): Promise<LinkPrincipal | null> {
  return principalForToken(req.headers.get(LINK_TOKEN_HEADER));
}
