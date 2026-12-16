// טלוויזיה חדשה עם האפליקציה: מקבלת קוד של 6 ספרות ומציגה אותו על המסך.
// המנהל מקליד את הקוד בעמוד המסכים ובוחר מחלקה; הטלוויזיה שואלת ב-‎/api/tv/pair/poll‎ אם כבר חוברה.

import { createServiceClient } from "@/lib/supabase/service";
import { cleanInfo, isSecret, json, missingTable, newPairCode, sha256 } from "@/lib/tv";

export const dynamic = "force-dynamic";

/** קודים שלא חוברו תוך יום נמחקים; ולא יותר מ-30 קודים פתוחים בבת אחת */
const PENDING_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_PENDING = 30;

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { secret?: unknown; info?: unknown } | null;
  const secret = body?.secret;
  if (!isSecret(secret)) return json({ error: "bad_request" }, 400);
  const hash = sha256(secret);

  try {
    const db = createServiceClient();
    const old = await db.from("tv_devices").delete()
      .is("token_hash", null).lt("created_at", new Date(Date.now() - PENDING_TTL_MS).toISOString());
    if (old.error) return json({ error: missingTable(old.error.message) ? "setup" : "db" }, 503);

    // אותה טלוויזיה שואלת שוב (למשל אחרי שהאפליקציה נפתחה מחדש) — אותו קוד
    const mine = await db.from("tv_devices").select("pair_code").eq("pair_secret_hash", hash).maybeSingle();
    if (mine.error) return json({ error: "db" }, 503);
    if (mine.data?.pair_code) return json({ code: mine.data.pair_code });

    const pending = await db.from("tv_devices").select("id", { count: "exact", head: true }).is("token_hash", null);
    if (pending.error) return json({ error: "db" }, 503);
    if ((pending.count ?? 0) >= MAX_PENDING) return json({ error: "busy" }, 429);

    const info = cleanInfo(body?.info);
    for (let i = 0; i < 6; i++) {
      const code = newPairCode();
      // עוד בלי בית: הטלוויזיה מצטרפת לבית של המנהל שמקליד את הקוד (claim_tv)
      const ins = await db.from("tv_devices").insert({ pair_code: code, pair_secret_hash: hash, info, home_id: null }).select("id").single();
      if (!ins.error) return json({ code });
      if (!/duplicate|unique/i.test(ins.error.message)) return json({ error: "db" }, 503);
    }
    return json({ error: "busy" }, 503);
  } catch {
    return json({ error: "db" }, 503);
  }
}
