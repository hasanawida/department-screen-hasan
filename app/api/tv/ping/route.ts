// הדיווח של הטלוויזיה — כל דקה, ומיד כשמשהו קורה (המסך נדלק, הרשת חזרה, הדף נתקע):
// מה מצב המכשיר, ומה הוא צריך להציג עכשיו.
//
// הדיווח נכתב גם לטבלת המסכים (screen_devices) דרך screen_ping, כך שהטלוויזיה מופיעה בעמודי
// המסכים ובהתראה של לוח הבקרה כמו כל מסך, ו"רענון" מהניהול מגיע אליה בתשובה — גם כשהדף עצמו תקוע.

import { createServiceClient } from "@/lib/supabase/service";
import { TV_PING_SECONDS, cleanEvents, cleanInfo, isToken, isTvKind, json, missingTable, screenInfo, sha256, tvRowId, tvScreenPath, type TvEvent } from "@/lib/tv";

export const dynamic = "force-dynamic";

/** כמה אירועים נשמרים לכל טלוויזיה */
const KEEP_EVENTS = 100;

export async function POST(req: Request) {
  const auth = req.headers.get("authorization") ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  if (!isToken(token)) return json({ status: "unpaired" }, 401);

  const body = (await req.json().catch(() => null)) as { session?: unknown; info?: unknown; events?: unknown } | null;
  const session = typeof body?.session === "string" && /^[A-Za-z0-9_-]{4,40}$/.test(body.session) ? body.session : "app";
  const info = cleanInfo(body?.info);
  const events = cleanEvents(body?.events);

  try {
    const db = createServiceClient();
    const { data: tv, error } = await db.from("tv_devices")
      .select("id, home_id, department_id, kind, label, events, command").eq("token_hash", sha256(token)).maybeSingle();
    if (error) return json({ error: missingTable(error.message) ? "setup" : "db" }, 503);
    // הטלוויזיה הוסרה בניהול — חוזרת למסך החיבור
    if (!tv) return json({ status: "unpaired" }, 401);

    const kind = isTvKind(tv.kind) ? tv.kind : "department";
    const dept = tv.department_id
      ? (await db.from("departments").select("code, name").eq("id", tv.department_id).maybeSingle()).data
      : null;
    // לוח הפיזיותרפיה צריך לדעת של איזה בית אבות
    const home = kind === "physio" && tv.home_id
      ? (await db.from("homes").select("code").eq("id", tv.home_id).maybeSingle()).data
      : null;
    const path = tvScreenPath(kind, dept?.code, home?.code);

    const allEvents = [...(Array.isArray(tv.events) ? (tv.events as TvEvent[]) : []), ...events].slice(-KEEP_EVENTS);
    const upd = await db.from("tv_devices").update({ info, events: allEvents, last_seen: new Date().toISOString() }).eq("id", tv.id);
    if (upd.error) return json({ error: "db" }, 503);
    // פקודה מהניהול נמסרת פעם אחת (ואם בינתיים נשלחה פקודה אחרת — היא נשארת לדיווח הבא)
    if (tv.command) await db.from("tv_devices").update({ command: null }).eq("id", tv.id).eq("command", tv.command);

    const rowId = tvRowId(tv.id);
    let reload = false;
    if (path) {
      const ping = await db.rpc("screen_ping", {
        p_id: rowId, p_device: rowId, p_kind: kind, p_department: tv.department_id, p_path: path,
        p_info: screenInfo(info, allEvents), p_session: session,
      });
      reload = !!(ping.data as { reload?: boolean } | null)?.reload;
    }

    return json({
      status: "ok", path, reload, command: tv.command ?? null, rowId, name: dept?.name ?? null, label: tv.label ?? null,
      // קצב הדיווח נקבע בשרת (lib/tv): משנים כאן, וכל הטלוויזיות מתעדכנות בדיווח הבא שלהן
      pingSeconds: TV_PING_SECONDS,
    });
  } catch {
    return json({ error: "db" }, 503);
  }
}
