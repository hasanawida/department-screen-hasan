import { redirect } from "next/navigation"
import { createClient } from "@/lib/supabase/server"
import { Dashboard } from "@/components/admin/dashboard"
import { accessOfUser } from "@/lib/admin-access-server"
import { isOwnerEmail } from "@/lib/homes-server"

export const dynamic = "force-dynamic"

export default async function AdminPage({ searchParams }: { searchParams: Promise<{ denied?: string; from?: string }> }) {
  const { denied, from } = await searchParams
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect("/auth/login")
  // הבעלים של המערכת: אחרי הכניסה — קודם כל בתי האבות, ומשם נכנסים לבית
  if (from === "login" && isOwnerEmail(user.email)) redirect("/admin/homes")
  return <Dashboard supabase={supabase} email={user.email ?? ""} access={accessOfUser(user)} denied={denied === "1"} />
}
