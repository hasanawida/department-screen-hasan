import { Suspense } from "react";
import DataImport from "@/components/admin/data-import";

// ייבוא מוכן מראש מקובץ ב-public/imports (ראו components/admin/data-import). לא מופיע בתפריט הצד.
export const metadata = { title: "ייבוא" };

export default function ImportPage() {
  return (
    <Suspense>
      <DataImport />
    </Suspense>
  );
}
