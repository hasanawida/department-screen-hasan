import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import DisplayRuntime from "@/components/display/display-runtime";
import ScreenHeartbeat from "@/components/display/screen-heartbeat";
import PhysioBoard, { type PhysioAppt } from "@/components/display/physio-board";
import { israelDateISO } from "@/lib/week";

export const dynamic = "force-dynamic";
export const metadata = { title: "פיזיותרפיה — מוזמנים לטיפול" };

/**
 * מסך הפיזיותרפיה: כל המוזמנים להיום, עם ספירה לפי מחלקה.
 * לרכז/ת מחלקה — רק המחלקה שלו/ה: /physio?dept=קוד
 */
export default async function PhysioScreen({ searchParams }: { searchParams: Promise<{ dept?: string }> }) {
  const { dept } = await searchParams;
  const supabase = await createClient();
  const today = israelDateISO();

  const [appointments, departments] = await Promise.all([
    // טבלת הפיזיותרפיה סגורה למי שלא מחובר (יש בה מידע אישי). המסך מקבל רק את מה שמוצג היום, מהשרת
    createServiceClient().from("physio_appointments")
      .select("*").eq("appt_date", today).order("start_time"),
    supabase.from("departments").select("id, name, code, color"),
  ]);
  // תקלה בקריאה היא לא "אין מוזמנים היום": זורקים, והמסך מציג דף המתנה ומנסה שוב לבד
  const failed = appointments.error ?? departments.error;
  if (failed) throw new Error("physio: " + failed.message);
  const rows = appointments.data, depts = departments.data;

  const only = dept ? (depts ?? []).find(d => d.code === dept) : null;
  // קוד מחלקה שלא קיים (שגיאת הקלדה בכתובת): לא מציגים במקומו את המוזמנים של כל הבית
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
    <>
      <DisplayRuntime refreshMinutes={2} watchTable="physio_appointments" />
      <ScreenHeartbeat kind="physio" departmentId={only?.id ?? null} />
      <PhysioBoard appts={appts} title={only ? "פיזיותרפיה, " + only.name : "פיזיותרפיה"} showDepartments={!only} />
    </>
  );
}
