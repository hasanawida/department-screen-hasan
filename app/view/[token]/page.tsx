import { notFound } from "next/navigation"
import AttendancePortal from "@/components/view/attendance-portal"
import { HomeBrandProvider } from "@/components/brand/home-brand"
import { principalForToken } from "@/lib/link-access"
import { homeById } from "@/lib/homes-server"
import { createServiceClient } from "@/lib/supabase/service"

export const dynamic = "force-dynamic"
export const metadata = { title: "הפעילויות שלי", robots: { index: false, follow: false } }

/** העמוד האישי של מפעיל (או של מדריכת התעסוקה במחלקה): פעילויות השבוע וסימון נוכחות */
export default async function ViewPage({ params }: { params: Promise<{ token: string }> }) {
  const { token: raw } = await params
  const token = decodeURIComponent(raw)

  // תקלת חיבור היא לא "קישור לא קיים": principalForToken זורק, ועמוד התקלה מציע ניסיון נוסף
  // (ולא "הדף לא נמצא", שנראה כאילו הקישור בוטל)
  const who = await principalForToken(token)
  if (!who || (who.kind !== "instructor" && who.kind !== "department")) notFound()
  const home = await homeById(createServiceClient(), who.homeId)
  return (
    <HomeBrandProvider home={home}>
      {who.kind === "instructor"
        ? <AttendancePortal mode="instructor" name={who.name} linkToken={token} />
        : <AttendancePortal mode="department" name={who.name} departmentId={who.departmentId} linkToken={token} />}
    </HomeBrandProvider>
  )
}
