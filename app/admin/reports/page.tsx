import { redirect } from "next/navigation"
import { getAdminAccess } from "@/lib/admin-access-server"
import { canSection, type SectionKey } from "@/lib/admin-access"
import { REPORT_KINDS } from "@/lib/report-kinds"

// הנוכחות מחולקת לפי תחום — כל אחד בעמוד משלו. נכנסים לתחום הראשון שמותר למנהל הזה
export default async function ReportsPage() {
  const { access } = await getAdminAccess()
  const first = REPORT_KINDS.find(k => canSection(access, ("report_" + k.kind) as SectionKey))
  redirect(first ? `/admin/reports/${first.kind}` : "/admin?denied=1")
}
