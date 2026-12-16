import { notFound } from "next/navigation";
import { createAnonServerClient } from "@/lib/supabase/anon-server";
import { createServiceClient } from "@/lib/supabase/service";
import DisplayRuntime from "@/components/display/display-runtime";
import ScreenHeartbeat from "@/components/display/screen-heartbeat";
import PhysioBoard, { type PhysioAppt } from "@/components/display/physio-board";
import { HomeBrandProvider } from "@/components/brand/home-brand";
import { homeById, homeForParam } from "@/lib/homes-server";
import { israelDateISO } from "@/lib/week";

export const dynamic = "force-dynamic";
export const metadata = { title: "פיזיותרפיה — מוזמנים לטיפול" };

/**
 * מסך הפיזיותרפיה של בית אבות: כל המוזמנים להיום, עם ספירה לפי מחלקה — ‎/physio?home=<קוד הבית>‎.
 * לרכז/ת מחלקה — רק המחלקה שלו/ה: ‎/physio?dept=<קוד המחלקה>‎.
 * בלי home ובלי dept — הבית הראשון (מסכים שהותקנו לפני שהיו כמה בתים).
 */
export default async function PhysioScreen({ searchParams }: { searchParams: Promise<{ dept?: string; home?: string }> }) {
  const { dept, home: homeCode } = await searchParams;
  const supabase = createAnonServerClient();
  const today = israelDateISO();

  // הבית: של המחלקה שבכתובת (קוד של מחלקה ייחודי בכל המערכת), או לפי הקוד של הבית
  let homeId: string | null = null;
  if (dept) {
    const { data: d, error } = await supabase.from("departments").select("home_id").eq("code", dept).maybeSingle();
    if (error) throw new Error("physio: " + error.message);
    // קוד מחלקה שלא קיים (שגיאת הקלדה בכתובת): לא מציגים במקומו את המוזמנים של כל הבית
    if (!d) notFound();
    homeId = String(d.home_id);
  }
  const home = homeId ? await homeById(supabase, homeId) : await homeForParam(supabase, homeCode);
  if (!home) notFound();

  const [appointments, departments] = await Promise.all([
    // טבלת הפיזיותרפיה סגורה למי שלא מחובר (יש בה מידע אישי). המסך מקבל רק את מה שמוצג היום, מהשרת
    createServiceClient().from("physio_appointments")
      .select("*").eq("home_id", home.id).eq("appt_date", today).order("start_time"),
    supabase.from("departments").select("id, name, code, color").eq("home_id", home.id),
  ]);
  // תקלה בקריאה היא לא "אין מוזמנים היום": זורקים, והמסך מציג דף המתנה ומנסה שוב לבד
  const failed = appointments.error ?? departments.error;
  if (failed) throw new Error("physio: " + failed.message);
  const rows = appointments.data, depts = departments.data;

  const only = dept ? (depts ?? []).find(d => d.code === dept) : null;
  if (dept && !only) notFound();
  const dep = (id: string | null) => (depts ?? []).find(d => d.id === id);
  const appts: PhysioAppt[] = (rows ?? [])
    .filter(r => !only || r.department_id === only.id)
    .map(r => ({
      id: r.id,
      time: String(r.start_time).slice(0, 5),
      end: r.end_time ? String(r.end_time).slice(0, 5) : null,
      name: r.resident_name,
      department: dep(r.department_id)?.name ?? null,
      departmentColor: dep(r.department_id)?.color ?? null,
      note: r.note,
      attended: r.attended ?? null,
    }));

  return (
    <HomeBrandProvider home={home}>
      <DisplayRuntime refreshMinutes={2} watchTable="physio_appointments" homeId={home.id} />
      <ScreenHeartbeat kind="physio" departmentId={only?.id ?? null} />
      <PhysioBoard appts={appts} title={only ? "פיזיותרפיה, " + only.name : "פיזיותרפיה"} showDepartments={!only} />
    </HomeBrandProvider>
  );
}
