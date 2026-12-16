// בתי האבות במערכת (אוטריקס): לכל בית שם, לוגו וקוד קצר. משותף לשרת ולדפדפן — בלי ייבוא של שרת.
// כל הנתונים במסד שייכים לבית (העמודה home_id, ראו scripts/021_homes.sql). מנהל מחובר רואה רק את
// הבית שלו — המסד עצמו מסנן. מסכים וקישורים אישיים (בלי התחברות) מקבלים את הבית מהמחלקה או מהקישור.

export type HomeBrand = {
  id: string;
  /** קוד קצר באנגלית, לכתובות ציבוריות (למשל ‎/physio?home=eshkolot‎) */
  code: string;
  name: string;
  tagline: string | null;
  /** לוגו שהועלה (כתובת ציבורית). בלי לוגו — השם בכתב */
  logo_url: string | null;
  /** לוגו מובנה בקוד המערכת ('eshkolot') */
  builtin_logo: string | null;
  /** העיר — למזג האוויר במסכי ההתמצאות */
  city?: string | null;
  lat?: number | null;
  lon?: number | null;
};

export const HOME_COLUMNS = "id, code, name, tagline, logo_url, builtin_logo, city, lat, lon";

/** קוד של בית: אותיות קטנות באנגלית, ספרות ומקף */
export const HOME_CODE = /^[a-z0-9][a-z0-9-]{1,30}$/;

export function asHome(row: unknown): HomeBrand | null {
  if (!row || typeof row !== "object") return null;
  const r = row as Record<string, unknown>;
  if (typeof r.id !== "string" || typeof r.name !== "string") return null;
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
  const str = (v: unknown) => (typeof v === "string" && v.trim() ? v : null);
  return {
    id: r.id,
    code: typeof r.code === "string" ? r.code : "",
    name: r.name,
    tagline: str(r.tagline),
    logo_url: str(r.logo_url),
    builtin_logo: str(r.builtin_logo),
    city: str(r.city),
    lat: num(r.lat),
    lon: num(r.lon),
  };
}

/** כתובת עם פרמטר נוסף — גם כשיש לה כבר פרמטרים. ערך ריק — בלי הפרמטר */
export function withParam(url: string, key: string, value: string | null | undefined): string {
  if (!value) return url;
  const [path, hash = ""] = url.split("#");
  const sep = path.includes("?") ? "&" : "?";
  return path + sep + encodeURIComponent(key) + "=" + encodeURIComponent(value) + (hash ? "#" + hash : "");
}

/** לוח הפיזיותרפיה של בית (ושל מחלקה אחת, אם נבחרה) */
export function physioPath(homeCode?: string | null, deptCode?: string | null): string {
  return withParam(withParam("/physio", "home", homeCode), "dept", deptCode);
}

/** הדפסת התפריט השבועי של בית */
export function printMenuPath(homeCode?: string | null): string {
  return withParam("/print/menu", "home", homeCode);
}
