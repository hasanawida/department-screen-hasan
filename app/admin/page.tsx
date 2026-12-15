import { redirect } from "next/navigation"
import { createClient } from "@/lib/supabase/server"
import { Dashboard } from "@/components/admin/dashboard"
import { accessOfUser } from "@/lib/admin-access-server"

export const dynamic = "force-dynamic"

export default async function AdminPage({ searchParams }: { searchParams: Promise<{ denied?: string }> }) {
  const { denied } = await searchParams
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect("/auth/login")
  return <Dashboard supabase={supabase} email={user.email ?? ""} access={accessOfUser(user)} denied={denied === "1"} />
}
