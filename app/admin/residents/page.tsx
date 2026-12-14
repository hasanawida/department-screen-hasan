import { createClient } from "@/lib/supabase/server"
import { ResidentsList, type Registration, type LeisureOption, type GroupOption } from "@/components/admin/residents-list"
import { cleanName, nameKey } from "@/lib/participants"
import { getAdminAccess } from "@/lib/admin-access-server"
import { canDept, filterDepts } from "@/lib/admin-access"

/** כל השורות של שאילתה, בדפים של 1000 (המגבלה של שאילתה אחת) */
async function allPages<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null }>): Promise<T[]> {
  const out: T[] = []
  for (let i = 0; i < 50; i++) {
    const { data } = await page(i * 1000, i * 1000 + 999)
    out.push(...(data ?? []))
    if (!data || data.length < 1000) break
  }
  return out
}

export default async function ResidentsPage() {
  const supabase = await createClient()
  const { access } = await getAdminAccess()
  const [{ data: allResidents }, { data: allDepartments }, participants, activities, { data: instructors }] = await Promise.all([
    supabase.from("residents").select("*, departments(name)").order("name"),
    supabase.from("departments").select("id, name, code").order("name"),
    allPages<any>((from, to) => supabase.from("activity_participants").select("activity_id, resident_id").order("activity_id").order("resident_id").range(from, to)),
    allPages<any>((from, to) => supabase.from("activities").select("id, title, instructor_name, day_of_week, start_time, activity_date, department_id").eq("is_active", true).is("parent_id", null).order("id").range(from, to)),
    supabase.from("instructors").select("*"),
  ])
  // מנהל שהוגבל למחלקות מסוימות רואה רק את הדיירים שלהן
  const residents = access.departments === null ? allResidents : (allResidents || []).filter((r: any) => canDept(access, r.department_id))
  const departments = filterDepts(access, (allDepartments || []) as { id: string; name: string; code: string }[])

  // פנאי: כל מפעיל/ה (גם חדש/ה, בלי פעילות עדיין) הוא אפשרות לסימון V בכרטיס הדייר, עם הפעילויות שלו/ה
  const leisure = new Map<string, LeisureOption>()
  for (const i of instructors || []) {
    const name = cleanName((i as any).name ?? "")
    if (!name || (i as any).is_active === false) continue
    leisure.set(nameKey(name), { name, titlesByDept: {} })
  }
  for (const a of activities || []) {
    const name = cleanName((a as any).instructor_name ?? "")
    if (!name) continue
    const k = nameKey(name)
    if (!leisure.has(k)) leisure.set(k, { name, titlesByDept: {} })
    const o = leisure.get(k)!
    const list = (o.titlesByDept[(a as any).department_id] ??= [])
    const title = cleanName((a as any).title ?? "")
    if (title && !list.includes(title)) list.push(title)
  }
  const leisureOptions = Array.from(leisure.values()).sort((x, y) => x.name.localeCompare(y.name, "he"))

  // קבוצתי: הפעילויות הקבועות בלוח של כל מחלקה (של מדריכות התעסוקה — בלי מפעיל/ה, ובלי פרטני)
  const DAY_ORDER = ["א", "ב", "ג", "ד", "ה", "ו", "ש"]
  const groupMap = new Map<string, Map<string, { title: string; when: { day: string; time: string }[] }>>()
  for (const a of activities || []) {
    const title = cleanName((a as any).title ?? "")
    if (!title || (a as any).activity_date || cleanName((a as any).instructor_name ?? "") || /פרטני/.test(title)) continue
    const dept = String((a as any).department_id ?? "")
    if (!dept) continue
    const byTitle = groupMap.get(dept) ?? new Map()
    groupMap.set(dept, byTitle)
    const opt = byTitle.get(title) ?? { title, when: [] }
    byTitle.set(title, opt)
    const day = String((a as any).day_of_week ?? "").replace(/['׳]/g, "")
    opt.when.push({ day, time: String((a as any).start_time ?? "").slice(0, 5) })
  }
  const groupOptions: Record<string, GroupOption[]> = {}
  for (const [dept, byTitle] of groupMap) {
    groupOptions[dept] = Array.from(byTitle.values()).map(o => {
      const when = o.when.sort((x, y) => DAY_ORDER.indexOf(x.day) - DAY_ORDER.indexOf(y.day) || x.time.localeCompare(y.time))
      return { title: o.title, when: when.map(w => (w.day ? w.day + "׳" : "") + (w.time ? " " + w.time : "")).join(" · "), first: DAY_ORDER.indexOf(when[0]?.day ?? "") * 10000 + Number((when[0]?.time ?? "99:99").replace(":", "")) }
    }).sort((x, y) => x.first - y.first || x.title.localeCompare(y.title, "he")).map(({ title, when }) => ({ title, when }))
  }

  // לכל דייר: הפעילויות שהוא/היא רשום/ה אליהן בפועל (רק במחלקה שלו/ה)
  const byId = new Map((activities || []).map((a: any) => [String(a.id), a]))
  const deptOf = new Map((residents || []).map((r: any) => [String(r.id), r.department_id]))
  const registrations: Record<string, Registration[]> = {}
  for (const p of participants || []) {
    const a: any = byId.get(String(p.activity_id))
    const rid = String(p.resident_id)
    if (!a || a.department_id !== deptOf.get(rid)) continue
    ;(registrations[rid] ??= []).push({
      title: a.title,
      instructor: a.instructor_name ?? null,
      day: a.activity_date ? null : a.day_of_week ?? null,
      date: a.activity_date ?? null,
    })
  }

  return (
    <div className="p-6" dir="rtl">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-3xl font-bold">דיירים</h1>
          <p className="text-muted-foreground mt-1">{residents?.length || 0} דיירים במערכת</p>
        </div>
      </div>
      <ResidentsList residents={residents || []} departments={departments || []} registrations={registrations} leisureOptions={leisureOptions} groupOptions={groupOptions} />
    </div>
  )
}
