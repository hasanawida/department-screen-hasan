// @ts-nocheck
import { createClient } from "@/lib/supabase/server"
import { OccupationList } from "@/components/admin/occupation-list"
import { israelDateISO, weekStartISO } from "@/lib/week"
import { getAdminAccess } from "@/lib/admin-access-server"
import { filterDepts } from "@/lib/admin-access"

// ימי השבוע כמו שהם נשמרים בפעילויות (שבת = ש')
const DAY_ORDER: Record<string, number> = {
  "א'": 0, "ב'": 1, "ג'": 2, "ד'": 3, "ה'": 4, "ו'": 5, "ש'": 6, "שבת": 6
}

export const dynamic = "force-dynamic"

export default async function OccupationPage() {
  const supabase = await createClient()
  const { access } = await getAdminAccess()
  // הפעילויות הקבועות, ועם תאריך — מהשבוע הזה והלאה (בלי חד-פעמיות שכבר עברו)
  const fromDate = weekStartISO(israelDateISO())
  const [
    { data: departments, error: e1 },
    { data: activities, error: e2 },
    { data: participants, error: e3 },
    { data: residents, error: e4 },
  ] = await Promise.all([
    supabase.from("departments").select("id, name, view_token").order("name"),
    supabase.from("activities").select("id, title, day_of_week, start_time, activity_date, instructor_name, department_id").eq("is_active", true).is("instructor_name", null)
      .or(`activity_date.is.null,activity_date.gte.${fromDate}`),
    supabase.from("activity_participants").select("activity_id, residents(id, name, room_number, personal_activity)"),
    supabase.from("residents").select("id, name, room_number, personal_activity, group_activity, department_id").eq("is_active", true).order("name"),
  ])

  // תקלה בקריאה היא לא "אין מחלקות": עמוד התקלה מציע ניסיון נוסף
  const failed = e1 ?? e2 ?? e3 ?? e4
  if (failed) throw new Error(failed.message)

  // מנהל שהוגבל למחלקות מסוימות רואה רק אותן
  const deptList = filterDepts(access, departments || []).map(dept => ({
    id: dept.id,
    name: dept.name,
    view_token: dept.view_token,
    residents: (residents || []).filter(r => r.department_id === dept.id),
    acts: (activities || [])
      .filter(a => a.department_id === dept.id)
      .map(a => ({
        ...a,
        participants: (participants || [])
          .filter(p => p.activity_id === a.id)
          .map(p => p.residents)
          .filter(Boolean)
      }))
      .sort((a, b) => {
        const dayDiff = (DAY_ORDER[a.day_of_week] ?? 9) - (DAY_ORDER[b.day_of_week] ?? 9)
        if (dayDiff !== 0) return dayDiff
        return String(a.start_time || "").localeCompare(String(b.start_time || ""))
      })
  }))

  return (
    <div className="p-6" dir="rtl">
      <div className="mb-6">
        <h1 className="text-3xl font-bold">מדריכות תעסוקה</h1>
        <p className="text-muted-foreground mt-1">{deptList.length} מחלקות</p>
      </div>
      <OccupationList departments={deptList} />
    </div>
  )
}