// לקוח Supabase לעמודי הקישור האישי (דיאטנית, פיזיותרפיה, נוכחות).
//
// הקוד של העמודים לא משתנה — הוא בונה את אותן שאילתות — אבל הבקשות לא יוצאות ישירות למסד:
// - קריאה וכתיבה של נתונים → ‎/api/link/rest/v1/…‎ (השרת בודק את הקישור ואת הבקשה, lib/link-policy)
// - העלאת תמונה → השרת נותן כתובת העלאה חד-פעמית, והקובץ עולה ישר לאחסון
// - כל השאר (למשל האות למסכים בשידור) — כרגיל

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const BASE = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/+$/, "");
const REST = BASE + "/rest/v1/";
const OBJECT = BASE + "/storage/v1/object/";

function urlOf(input: RequestInfo | URL): string {
  if (typeof input === "string") return input;
  if (input instanceof URL) return input.href;
  return input.url;
}

export function createLinkClient(token: string): SupabaseClient {
  const linkFetch: typeof fetch = async (input, init) => {
    const url = urlOf(input);
    const method = (init?.method ?? "GET").toUpperCase();

    if (url.startsWith(REST)) {
      const headers = new Headers(init?.headers);
      headers.delete("apikey");
      headers.delete("authorization");
      headers.set("x-link-token", token);
      return fetch("/api/link/rest/v1/" + url.slice(REST.length), { ...init, headers });
    }

    // העלאה (storage upload): ‎/object/<bucket>/<path>‎ — לא public/sign/list וכו'
    const objectPath = url.startsWith(OBJECT) ? decodeURIComponent(url.slice(OBJECT.length).split("?")[0]) : "";
    if (method === "POST" && objectPath && !/^(public|sign|upload|list|info|move|copy|authenticated|render)\//.test(objectPath)) {
      const res = await fetch("/api/link/upload-url", {
        method: "POST",
        headers: { "content-type": "application/json", "x-link-token": token },
        body: JSON.stringify({ path: objectPath }),
      });
      if (!res.ok) return res;
      const { signedUrl } = (await res.json()) as { signedUrl: string };
      return fetch(signedUrl, { ...init, method: "PUT" });
    }

    return fetch(input, init);
  };

  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: "link-client" },
    global: { fetch: linkFetch },
  });
}
