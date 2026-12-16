import { notFound } from "next/navigation";
import { createAnonServerClient } from "@/lib/supabase/anon-server";
import { loadWeekMenu } from "@/lib/department-data";
import { displaySettings, weeklyBoardSettings } from "@/lib/week";
import { printMenuPath } from "@/lib/homes";
import { homeForParam } from "@/lib/homes-server";
import PrintSheet from "@/components/print/print-sheet";
import { HomeBrandProvider } from "@/components/brand/home-brand";

// הדפסה, הורדה ושליחה של התפריט השבועי של בית אבות: /print/menu?home=<קוד הבית>&week=YYYY-MM-DD
// (בלי home — הבית הראשון, כמו בקישורים שנשלחו לפני שהיו כמה בתים)
export const dynamic = "force-dynamic";
export const metadata = { title: "תפריט שבועי — הדפסה ושליחה" };

export default async function PrintMenuPage({ searchParams }: { searchParams: Promise<{ week?: string; auto?: string; home?: string }> }) {
  const sp = await searchParams;
  const supabase = createAnonServerClient();
  const home = await homeForParam(supabase, sp.home);
  if (!home) notFound();
  const m = await loadWeekMenu(supabase, home.id, sp.week);
  const hasMenu = Object.values(m.menu).some(d => Object.values(d ?? {}).some(l => (l?.length ?? 0) > 0));
  return (
    <HomeBrandProvider home={home}>
      <PrintSheet
        data={{
          department: { id: "", name: "", color: null },
          weekDates: m.weekDates,
          days: [[], [], [], [], [], [], []],
          settings: displaySettings({}),
          board: weeklyBoardSettings({}),
          topic: null,
          menu: m.menu,
          menuNotes: m.menuNotes,
          news: [],
          media: [],
          iconConfig: m.iconConfig,
          home,
        }}
        view="menu"
        title="תפריט שבועי"
        heading="תפריט שבועי"
        shareWhat="התפריט השבועי"
        hideDepartment
        basePath={printMenuPath(sp.home ? home.code : null)}
        autoPrint={sp.auto === "1"}
        emptyText={hasMenu ? undefined : "עוד אין תפריט לשבוע הזה."}
      />
    </HomeBrandProvider>
  );
}
