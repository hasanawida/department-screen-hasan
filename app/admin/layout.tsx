import { AdminSidebar } from "@/components/admin/sidebar"
import { AdminAccessProvider } from "@/components/admin/access-context"
import { HomeBrandProvider } from "@/components/brand/home-brand"
import { getAdminAccess } from "@/lib/admin-access-server"
import { FULL_ACCESS, type AdminAccess } from "@/lib/admin-access"
import { HOME_COLUMNS, asHome, type HomeBrand } from "@/lib/homes"
import { currentHome, isOwnerEmail, syncOwners } from "@/lib/homes-server"
import { createClient } from "@/lib/supabase/server"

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

  // בית האבות של המנהל (השם והלוגו), ולבעלים של המערכת — כל הבתים, כדי לעבור ביניהם
  const owner = isOwnerEmail(email)
  let home: HomeBrand | null = null
  let homes: HomeBrand[] = []
  try {
    if (owner) await syncOwners()
    const supabase = await createClient()
    home = await currentHome(supabase)
    if (owner) {
      const { data } = await supabase.from("homes").select(HOME_COLUMNS).order("created_at", { ascending: true })
      homes = (data ?? []).map(asHome).filter((h): h is HomeBrand => !!h)
    }
  } catch {
    // לפני שהמסד הוכן לכמה בתים (scripts/021_homes.sql) — הלוגו של אשכולות, כמו קודם
  }

  return (
    <AdminAccessProvider access={access}>
      <HomeBrandProvider home={home}>
        <div className="min-h-screen bg-[#F6F2EE] text-[#3F2F2D] md:flex print:block print:min-h-0 print:bg-white" dir="rtl">
          <AdminSidebar userEmail={email} access={access} home={home} homes={owner ? homes : null} />
          <main className="min-w-0 flex-1">{children}</main>
        </div>
      </HomeBrandProvider>
    </AdminAccessProvider>
  )
}
