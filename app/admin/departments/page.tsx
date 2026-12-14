import { createClient } from "@/lib/supabase/server"
import { DepartmentsTable } from "@/components/admin/departments-table"
import { AddDepartmentDialog } from "@/components/admin/add-department-dialog"
import { getAdminAccess } from "@/lib/admin-access-server"
import { filterDepts } from "@/lib/admin-access"

export default async function DepartmentsPage() {
  const supabase = await createClient()
  const { access } = await getAdminAccess()

  const { data: departments, error } = await supabase
    .from("departments")
    .select("*")
    .order("name", { ascending: true })
  // תקלה בקריאה היא לא "אין מחלקות עדיין"
  if (error) throw new Error(error.message)

  return (
    <div className="p-6">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-3xl font-bold">מחלקות</h1>
          <p className="text-muted-foreground mt-1">ניהול מחלקות בית האבות</p>
        </div>
        {/* מחלקה חדשה — רק למי שלא הוגבל למחלקות מסוימות */}
        {access.departments === null && <AddDepartmentDialog />}
      </div>

      <DepartmentsTable departments={filterDepts(access, departments || [])} canDelete={access.full} />
    </div>
  )
}
