import { notFound } from "next/navigation";
import { createAnonServerClient } from "@/lib/supabase/anon-server";
import { loadDepartmentDisplay } from "@/lib/department-data";
import DepartmentDisplay from "@/components/display/department-display";
import DisplayRuntime from "@/components/display/display-runtime";
import ScreenHeartbeat from "@/components/display/screen-heartbeat";
import { HomeBrandProvider } from "@/components/brand/home-brand";

export const dynamic = "force-dynamic";

export default async function DisplayPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  // תמיד כמו טלוויזיה (בלי ההתחברות של מנהל שפותח את הלוח מהדפדפן שלו): כך גם הבעלים
  // רואה את הלוח של כל בית, ולא רק של הבית שבחר בניהול
  const supabase = createAnonServerClient();
  const data = await loadDepartmentDisplay(supabase, decodeURIComponent(code));
  if (!data) notFound();

  return (
    <HomeBrandProvider home={data.home ?? null}>
      <DisplayRuntime departmentId={data.department.id} homeId={data.home?.id ?? null} watchMenu />
      <ScreenHeartbeat kind="department" departmentId={data.department.id} />
      <DepartmentDisplay {...data} />
    </HomeBrandProvider>
  );
}
