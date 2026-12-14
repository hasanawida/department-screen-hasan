import OrientationForDepartment from "@/components/orientation/orientation-for-department";

// תמיד הנתונים העדכניים מהמסד (בלי המטמון של Next) — אחרת שינוי שם של מחלקה לא מגיע למסך
export const fetchCache = "force-no-store";
export const dynamic = "force-dynamic";

export default async function OrientationPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <OrientationForDepartment by="view_token" value={token} />;
}
