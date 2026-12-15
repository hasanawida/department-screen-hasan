// מסך התמצאות שנפתח בכתובת הישנה (‎/orientation/<קישור>‎) אחרי שהקישורים הוחלפו:
// לפי מזהה הטלוויזיה (שנשמר בדפדפן שלה) מוצאים איזו מחלקה היא הציגה, ומחזירים את הקוד
// שלה — והמסך עובר לבד לכתובת הקצרה ‎/o/<קוד>‎, שלא משתנה.
// (קוד של מחלקה הוא לא סוד — הכתובת הקצרה של המסך ציבורית ממילא.)

import { NextResponse, type NextRequest } from "next/server";
import { createServiceClient } from "@/lib/supabase/service";

export const dynamic = "force-dynamic";

const DEVICE = /^[A-Za-z0-9]{4,40}$/;

export async function GET(req: NextRequest) {
  const device = new URL(req.url).searchParams.get("device") ?? "";
  if (!DEVICE.test(device)) return NextResponse.json({ code: null }, { status: 400 });
  try {
    const db = createServiceClient();
    const { data: seen, error } = await db.from("screen_devices")
      .select("department_id").eq("device_id", device).eq("kind", "orientation").not("department_id", "is", null)
      .order("last_seen", { ascending: false }).limit(1);
    if (error) throw error;
    const departmentId = seen?.[0]?.department_id;
    if (!departmentId) return NextResponse.json({ code: null }, { status: 404, headers: { "cache-control": "no-store" } });
    const { data: dept } = await db.from("departments").select("code").eq("id", departmentId).maybeSingle();
    return NextResponse.json({ code: dept?.code ?? null }, { status: dept?.code ? 200 : 404, headers: { "cache-control": "no-store" } });
  } catch {
    return NextResponse.json({ code: null }, { status: 503, headers: { "cache-control": "no-store" } });
  }
}
