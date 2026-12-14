// לקוח Supabase עם מפתח השרת — רק בצד השרת. עוקף את הרשאות המסד, ולכן משמש רק אחרי בדיקה
// (קישור אישי תקין, מסך ציבורי שמציג רק את מה שעל המסך). לא לייבא מקומפוננטה שרצה בדפדפן.
//
// כמו בלקוח האנונימי של השרת: בלי מטמון של Next — אחרת נקבל שוב ושוב את התשובה הראשונה.

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export function supabaseUrl(): string {
  return (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/+$/, "");
}

export function serviceKey(): string {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("SUPABASE_SERVICE_ROLE_KEY is not set");
  return key;
}

export function createServiceClient(): SupabaseClient {
  return createClient(supabaseUrl(), serviceKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: (input, init) => fetch(input, { ...init, cache: "no-store" }) },
  });
}
