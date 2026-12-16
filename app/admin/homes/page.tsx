import { redirect } from "next/navigation";
import HomesManager, { type HomeRow } from "@/components/admin/homes-manager";
import { asHome } from "@/lib/homes";
import { isOwnerEmail, syncOwners } from "@/lib/homes-server";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";

export const dynamic = "force-dynamic";
export const metadata = { title: "בתי אבות — אוטריקס" };

// בתי האבות במערכת (רק לבעלים): מה יש בכל בית, מעבר בין הבתים, והוספת בית חדש
export default async function HomesPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!isOwnerEmail(user?.email)) redirect("/admin");
  await syncOwners().catch(() => {});

  const db = createServiceClient();
  const [homes, departments, admins, screens, ready, mine] = await Promise.all([
    db.from("homes").select("*").order("created_at", { ascending: true }),
    db.from("departments").select("home_id"),
    db.from("admins").select("email, home_id").order("created_at", { ascending: true }),
    db.from("screen_devices").select("home_id, last_seen").gte("last_seen", new Date(Date.now() - 10 * 60_000).toISOString()),
    db.rpc("homes_ready"),
    supabase.rpc("my_home"),
  ]);
  const failed = homes.error ?? departments.error ?? admins.error;
  if (failed) {
    return (
      <div dir="rtl" className="mx-auto max-w-3xl px-6 py-10">
        <h1 className="text-3xl font-extrabold">בתי אבות</h1>
        <p className="mt-4 rounded-2xl bg-[#FFF4D6] p-5 text-[17px] leading-relaxed">
          המסד עוד לא הוכן לכמה בתי אבות. מריצים פעם אחת ב-Supabase את הקובץ scripts/021_homes.sql, ואז מרעננים את העמוד.
          <span className="mt-2 block text-sm text-[#3F2F2D]/60">({failed.message})</span>
        </p>
      </div>
    );
  }

  const count = (rows: { home_id: string }[] | null, id: string) => (rows ?? []).filter(r => r.home_id === id).length;
  const rows: HomeRow[] = (homes.data ?? []).flatMap(r => {
    const h = asHome(r);
    if (!h) return [];
    return [{
      ...h,
      departments: count(departments.data as { home_id: string }[] | null, h.id),
      admins: ((admins.data ?? []) as { email: string; home_id: string }[]).filter(a => a.home_id === h.id).map(a => a.email),
      screensOnline: count(screens.data as { home_id: string }[] | null, h.id),
    }];
  });

  return <HomesManager homes={rows} currentId={typeof mine.data === "string" ? mine.data : null} ready={ready.data === true} />;
}
