import { AdminSidebar } from "@/components/admin/sidebar"
import { AdminAccessProvider } from "@/components/admin/access-context"
import { getAdminAccess } from "@/lib/admin-access-server"
import { FULL_ACCESS, type AdminAccess } from "@/lib/admin-access"

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  let email = ""
  // אם ההרשאות לא נטענו — התפריט מלא; ממילא כל עמוד נבדק בשרת לפני שהוא נפתח
  let access: AdminAccess = FULL_ACCESS
  try {
    const me = await getAdminAccess()
    email = me.user?.email ?? ""
    access = me.access
  } catch {
    // בלי חיבור — רק לא מציגים את כתובת המייל
  }

  return (
    <AdminAccessProvider access={access}>
      <div className="min-h-screen bg-[#F6F2EE] text-[#3F2F2D] md:flex print:block print:min-h-0 print:bg-white" dir="rtl">
        <AdminSidebar userEmail={email} access={access} />
        <main className="min-w-0 flex-1">{children}</main>
      </div>
    </AdminAccessProvider>
  )
}
