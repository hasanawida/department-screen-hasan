// הטלוויזיה שואלת אם כבר חיברו אותה. ברגע שהמנהל בחר לה מחלקה, היא מקבלת מפתח קבוע — פעם אחת.
// מכאן והלאה היא מזדהה רק במפתח הזה (‎/api/tv/ping‎), והקוד והסוד של החיבור נמחקים.

import { createServiceClient } from "@/lib/supabase/service";
import { isSecret, json, missingTable, newToken, sha256 } from "@/lib/tv";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { secret?: unknown } | null;
  const secret = body?.secret;
  if (!isSecret(secret)) return json({ error: "bad_request" }, 400);
  const hash = sha256(secret);

  try {
    const db = createServiceClient();
    const { data: row, error } = await db.from("tv_devices")
      .select("id, pair_code, claimed_at").eq("pair_secret_hash", hash).maybeSingle();
    if (error) return json({ error: missingTable(error.message) ? "setup" : "db" }, 503);
    // הקוד פג (עבר יום) או שהטלוויזיה נמחקה בניהול — מתחילים חיבור חדש
    if (!row) return json({ status: "expired" });
    if (!row.claimed_at) return json({ status: "pending", code: row.pair_code });

    const token = newToken();
    const upd = await db.from("tv_devices")
      .update({ token_hash: sha256(token), pair_code: null, pair_secret_hash: null, paired_at: new Date().toISOString() })
      .eq("id", row.id).eq("pair_secret_hash", hash).select("id");
    if (upd.error || !upd.data?.length) return json({ error: "db" }, 503);
    return json({ status: "paired", token });
  } catch {
    return json({ error: "db" }, 503);
  }
}
