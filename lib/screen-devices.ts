// מצב המסכים: כל טלוויזיה מדווחת כל דקה (screen_ping), והניהול מציג מי מחובר ומרענן מרחוק.

export type ScreenKind = "department" | "orientation" | "physio";

export type DeviceInfo = {
  /** טלוויזיה עם האפליקציה: כל כמה שניות היא מדווחת (בלי זה — כל דקה) */
  pingSeconds?: number;
  platform?: string;
  browser?: string;
  screen?: string;
  view?: string;
  portrait?: boolean;
};

export type ScreenDevice = {
  id: string;
  device_id: string;
  kind: ScreenKind;
  department_id: string | null;
  label: string | null;
  path: string | null;
  info: DeviceInfo | null;
  first_seen: string;
  loaded_at: string;
  last_seen: string;
  reload_requested_at: string | null;
};

/** מסך שדיווח בשלוש הדקות האחרונות נחשב מחובר (הדיווח הוא כל דקה) */
export const ONLINE_MS = 3 * 60 * 1000;
/** כל כמה זמן המסך מדווח */
export const PING_MS = 60 * 1000;

/** כל כמה זמן המסך הזה מדווח */
const pingMsOf = (d: { info?: DeviceInfo | null }) => {
  const s = d.info?.pingSeconds;
  return typeof s === "number" && s > 0 ? s * 1000 : PING_MS;
};

/** מחובר: דיווח לאחרונה (שלושה דיווחים שלא הגיעו — כבר לא) */
export const isOnline = (d: Pick<ScreenDevice, "last_seen"> & { info?: DeviceInfo | null }, now: number) =>
  now - new Date(d.last_seen).getTime() < Math.max(ONLINE_MS, 3 * pingMsOf(d));

/** מסך "תקוע": לא דיווח 10 דקות, אחרי שפעל ברציפות לפחות חצי שעה */
const STUCK_AFTER_MS = 10 * 60 * 1000;
const RAN_AT_LEAST_MS = 30 * 60 * 1000;
/** מסך שלא דיווח יותר משבוע כבר לא נחשב תקלה חדשה (מסירים אותו מהרשימה בעמוד המסכים) */
const FORGET_AFTER_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * המסכים שהפסיקו לדווח באמצע העבודה — לרוב נתקעו, נכבו, או שהסטרימר נכנס לחיסכון בחשמל.
 * לא נחשבים: טלפון או מחשב שפתחו את המסך לכמה דקות, מכשיר שעבר להציג מסך אחר,
 * ומכשיר שנרשם מחדש (למשל אחרי ניקוי של הדפדפן) וכבר מחובר.
 */
export function stuckScreens(devices: ScreenDevice[], now: number): ScreenDevice[] {
  const t = (iso: string | null | undefined) => (iso ? new Date(iso).getTime() : 0);
  return devices
    .filter(d => {
      const last = t(d.last_seen);
      const silent = now - last;
      if (silent < Math.max(STUCK_AFTER_MS, 4 * pingMsOf(d)) || silent > FORGET_AFTER_MS) return false;
      if (last - t(d.loaded_at) < RAN_AT_LEAST_MS) return false;
      const sameScreen = (o: ScreenDevice) => o.kind === d.kind && o.department_id === d.department_id
        && (o.info?.platform ?? "") === (d.info?.platform ?? "") && (o.info?.screen ?? "") === (d.info?.screen ?? "");
      return !devices.some(o => o.id !== d.id && t(o.last_seen) > last && (
        o.device_id === d.device_id // אותו מכשיר מציג עכשיו מסך אחר
        || (sameScreen(o) && t(o.loaded_at) > last && isOnline(o, now)) // נרשם מחדש וכבר מחובר
      ));
    })
    .sort((a, b) => t(b.last_seen) - t(a.last_seen));
}

/** "40 דקות", "6 שעות", "3 ימים" */
export function durationText(ms: number): string {
  const min = Math.round(ms / 60000);
  if (min < 60) return min <= 1 ? "דקה" : `${min} דקות`;
  const h = Math.round(min / 60);
  if (h < 48) return h === 1 ? "שעה" : h === 2 ? "שעתיים" : `${h} שעות`;
  const days = Math.round(h / 24);
  return days === 2 ? "יומיים" : `${days} ימים`;
}

const DEVICE_KEY = "eshkolot-screen-device";
const randomId = () => Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 6);

/** מזהה קבוע למכשיר, שנשמר בדפדפן שלו (רק בדפדפן) */
export function deviceId(): string {
  try {
    let id = localStorage.getItem(DEVICE_KEY);
    if (!id) {
      id = randomId();
      localStorage.setItem(DEVICE_KEY, id);
    }
    return id;
  } catch {
    // בלי אחסון בדפדפן — מזהה לפי סוג המכשיר וגודל המסך (עדיף על מסך חדש בכל טעינה)
    const s = navigator.userAgent + "|" + (window.screen ? window.screen.width + "x" + window.screen.height : "");
    let h = 0;
    for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
    return "ua" + Math.abs(h).toString(36);
  }
}

/** מזהה השורה: אותו מכשיר יכול להציג מסך מחלקה במחלקה אחת, ומסך התמצאות באחרת */
export const deviceRowId = (device: string, kind: ScreenKind, departmentId: string | null | undefined) =>
  `${device}_${kind}_${departmentId || "all"}`;

/** "לפני 3 דקות", "היום 07:42", "אתמול 18:10", "12.10 09:00" */
export function whenText(iso: string | null | undefined, now: number): string {
  if (!iso) return "";
  const t = new Date(iso).getTime();
  const diff = Math.max(0, now - t);
  if (diff < 60 * 1000) return "עכשיו";
  if (diff < 60 * 60 * 1000) {
    const m = Math.round(diff / 60000);
    return m === 1 ? "לפני דקה" : `לפני ${m} דקות`;
  }
  const fmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("he-IL", { timeZone: "Asia/Jerusalem", ...o }).format(new Date(t));
  const dayKey = (x: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem" }).format(new Date(x));
  const time = fmt({ hour: "2-digit", minute: "2-digit", hour12: false });
  if (dayKey(t) === dayKey(now)) return "היום " + time;
  if (dayKey(t) === dayKey(now - 24 * 60 * 60 * 1000)) return "אתמול " + time;
  return fmt({ day: "numeric", month: "numeric" }) + " " + time;
}

/** שם ברירת מחדל למכשיר: "Android TV · Fully Kiosk", או הדגם — כשזו טלוויזיה עם האפליקציה שלנו */
export function deviceName(d: Pick<ScreenDevice, "label" | "info">): string {
  if (d.label?.trim()) return d.label.trim();
  const i = (d.info ?? {}) as DeviceInfo & TvInfo;
  if (i.app === "tv" && typeof i.model === "string" && i.model) return i.model + " · אוטריקס TV";
  return [i.platform, i.browser].filter(Boolean).join(" · ") || "מסך";
}

/* ── טלוויזיה עם האפליקציה (אוטריקס TV): הפרטים שהמכשיר עצמו מדווח ── */

export type TvEvent = { t: number; type: string; detail?: string };
export type TvInfo = {
  app?: "tv";
  appVersion?: string;
  model?: string;
  android?: string;
  net?: string;
  wifiRssi?: number;
  attentiveTimeoutMs?: number | null;
  canAutoStart?: boolean;
  recent?: TvEvent[];
};

export const isTvRow = (d: Pick<ScreenDevice, "id">) => d.id.startsWith("tv-");
/** המזהה בטבלת הטלוויזיות (tv_devices) */
export const tvIdOfRow = (d: Pick<ScreenDevice, "id">) => d.id.slice(3);

const EVENT_TEXT: Record<string, string> = {
  screen_off: "המסך כבה",
  screen_on: "המסך נדלק",
  renderer_gone: "הדפדפן נפל והופעל מחדש",
  renderer_hung: "הדף לא הגיב והופעל מחדש",
  page_error: "תקלה בטעינה",
  net_lost: "הרשת נותקה",
  net_back: "הרשת חזרה",
  app_start: "האפליקציה נפתחה",
  boot: "המכשיר הופעל",
  paired: "חובר",
  unpaired: "נותקה",
  crash: "האפליקציה קרסה",
  restart: "האפליקציה עלתה מחדש",
  exit: "יצאו מהאפליקציה מהתפריט",
  returned: "חזרה ללוח אחרי יציאה",
};
const RELOAD_REASON: Record<string, string> = {
  stale: "הדף נתקע", hung: "הדף לא הגיב", admin: "מהניהול", error: "אחרי תקלה", menu: "מהשלט", wake: "אחרי שהמסך נדלק",
};

/** "המסך כבה 23:48" */
export function tvEventText(e: TvEvent): string {
  const time = new Intl.DateTimeFormat("he-IL", { timeZone: "Asia/Jerusalem", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(e.t));
  const what = e.type === "reload" ? "טעינה מחדש" + (e.detail && RELOAD_REASON[e.detail] ? " (" + RELOAD_REASON[e.detail] + ")" : "")
    : EVENT_TEXT[e.type] ?? e.type;
  return what + " " + time;
}

/** שורת הפרטים והאזהרות של טלוויזיה עם האפליקציה */
export function tvDetails(info: DeviceInfo | null): { details: string; warnings: string[]; recent: string } {
  const i = (info ?? {}) as DeviceInfo & TvInfo;
  const wifi = typeof i.wifiRssi === "number" && i.net === "wifi"
    ? "Wi‑Fi " + (i.wifiRssi >= -60 ? "חזק" : i.wifiRssi >= -70 ? "בינוני" : "חלש") + " (\u2066" + i.wifiRssi + " dBm\u2069)"
    : i.net === "ethernet" ? "כבל רשת" : null;
  const details = [i.android ? "אנדרואיד " + i.android : null, wifi, i.appVersion ? "גרסה " + i.appVersion : null].filter(Boolean).join(" · ");
  const warnings: string[] = [];
  if (typeof i.attentiveTimeoutMs === "number" && i.attentiveTimeoutMs > 0) {
    warnings.push("המכשיר מוגדר להירדם אחרי " + durationText(i.attentiveTimeoutMs) + " בלי לחיצה בשלט. כדאי לכבות: הגדרות ← מערכת ← חשמל ואנרגיה.");
  }
  if (i.canAutoStart === false) {
    warnings.push("האפליקציה לא תיפתח לבד אחרי שהמכשיר נדלק מחדש, ולא תחזור ללוח אם יצאו ממנה. מאשרים: הגדרות ← אפליקציות ← גישה מיוחדת ← הצגה מעל אפליקציות אחרות ← אוטריקס TV.");
  }
  const recent = Array.isArray(i.recent) ? i.recent.slice(-4).reverse().map(tvEventText).join(" · ") : "";
  return { details, warnings, recent };
}

/** מה המכשיר, לפי הדפדפן שלו (רק להצגה בניהול) */
export function readDeviceInfo(): DeviceInfo {
  if (typeof window === "undefined") return {};
  const ua = navigator.userAgent || "";
  const platform =
    /AFT|Fire ?TV/i.test(ua) ? "Fire TV"
    : /Android/i.test(ua) ? (/\bTV\b|GoogleTV|BRAVIA|SMART-TV|AndroidTV|Chromecast|MiBOX|SHIELD/i.test(ua) ? "Android TV" : "Android")
    : /Tizen/i.test(ua) ? "Samsung TV"
    : /Web0S|webOS/i.test(ua) ? "LG TV"
    : /CrOS/i.test(ua) ? "ChromeOS"
    : /Windows/i.test(ua) ? "Windows"
    : /iPhone|iPad/i.test(ua) ? "iPhone / iPad"
    : /Mac OS X/i.test(ua) ? "Mac"
    : /Linux/i.test(ua) ? (/aarch64|armv7|armv8|arm64/i.test(ua) ? "Raspberry Pi / Linux" : "Linux")
    : "";
  const browser =
    /OttrixTV/i.test(ua) ? "אוטריקס TV"
    : (window as unknown as { fully?: unknown }).fully || /Fully/i.test(ua) ? "Fully Kiosk"
    : /SamsungBrowser/i.test(ua) ? "Samsung Internet"
    : /Edg\//i.test(ua) ? "Edge"
    : /Silk/i.test(ua) ? "Silk"
    : /Chrome\//i.test(ua) ? "Chrome"
    : /Firefox/i.test(ua) ? "Firefox"
    : /Safari/i.test(ua) ? "Safari"
    : "";
  const w = window.innerWidth, h = window.innerHeight;
  return {
    platform,
    browser,
    screen: window.screen ? `${window.screen.width}×${window.screen.height}` : undefined,
    view: `${w}×${h}`,
    portrait: h > w,
  };
}
