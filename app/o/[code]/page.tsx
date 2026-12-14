import OrientationForDepartment from "@/components/orientation/orientation-for-department";

// תמיד הנתונים העדכניים מהמסד (בלי המטמון של Next) — אחרת שינוי שם של מחלקה לא מגיע למסך
export const fetchCache = "force-no-store";
export const dynamic = "force-dynamic";

/**
 * קישור קצר למסך ההתמצאות של מחלקה: ‎/o/kian‎ — נוח להקליד בשלט של הטלוויזיה.
 * המסך מוצג כאן ישירות (בלי מעבר לכתובת עם הקישור המלא, שפותח גם עמודים של צוות).
 */
export default async function ShortOrientationLink({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return <OrientationForDepartment by="code" value={decodeURIComponent(code)} />;
}
