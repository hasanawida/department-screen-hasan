import { StaffShell } from "@/components/admin/brand-ui";
import { HomeBrandProvider } from "@/components/brand/home-brand";
import MenuEditor from "@/components/staff/menu-editor";
import PhysioEditor from "@/components/staff/physio-editor";
import { principalForToken } from "@/lib/link-access";
import { homeById } from "@/lib/homes-server";
import { createServiceClient } from "@/lib/supabase/service";

export const dynamic = "force-dynamic";
export const metadata = { title: "עמוד צוות", robots: { index: false, follow: false } };

export default async function StaffPage({ params }: { params: Promise<{ token: string }> }) {
  const { token: raw } = await params;
  const token = decodeURIComponent(raw);
  // הקישור נבדק בשרת. גם כל מה שהעמוד קורא וכותב עובר דרך השרת עם הקישור (lib/supabase/link-client)
  const who = await principalForToken(token);
  // בית האבות של הקישור: הלוגו, והקישורים ללוח הפיזיותרפיה ולהדפסת התפריט שלו
  const home = who ? await homeById(createServiceClient(), who.homeId) : null;

  if (who?.kind === "dietitian") {
    return (
      <HomeBrandProvider home={home}>
        <StaffShell title="תפריט שבועי" subtitle="כותבים את התפריט, והוא מופיע במסכים של כל המחלקות. הכול נשמר לבד.">
          <MenuEditor linkToken={token} />
        </StaffShell>
      </HomeBrandProvider>
    );
  }
  if (who?.kind === "physio") {
    return (
      <HomeBrandProvider home={home}>
        <StaffShell title="פיזיותרפיה" subtitle="מי מוזמן לטיפול ומתי. מה שנשמר כאן מופיע מיד במסך הפיזיותרפיה.">
          <PhysioEditor screenUrl="/physio" linkToken={token} />
        </StaffShell>
      </HomeBrandProvider>
    );
  }
  return (
    <StaffShell title="הקישור לא פעיל">
      <div className="rounded-2xl bg-white p-6 text-[17px] leading-relaxed">
        הקישור הזה לא קיים או שהוחלף בקישור חדש. מבקשים מהמנהל את הקישור העדכני.
      </div>
    </StaffShell>
  );
}
