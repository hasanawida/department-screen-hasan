// קישורים אישיים לצוות (דיאטנית, פיזיותרפיה) — נפתחים בלי סיסמה.
// הבדיקה של הקישור נעשית בשרת: lib/link-access (מי), lib/link-policy (מה מותר).

export type StaffRole = "dietitian" | "physio";
export const STAFF_ROLE_LABEL: Record<StaffRole, string> = { dietitian: "דיאטנית", physio: "פיזיותרפיה" };
