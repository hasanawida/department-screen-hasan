// שמירה על מסכי הטלוויזיה דולקים 24/7: מרעננים וטוענים מחדש רק כשהשרת באמת זמין.
//
// בלי זה, רענון שנופל על הפסקת רשת קצרה מחליף את הלוח בדף שגיאה של הדפדפן (או בדף 404) —
// ודף כזה לא חוזר לבד, עד שמישהו ניגש לטלוויזיה עם שלט.

/** האם השרת והמסד עונים עכשיו */
export async function serverReady(timeoutMs = 8000): Promise<boolean> {
  const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timer = setTimeout(() => ctrl?.abort(), timeoutMs);
  try {
    const res = await fetch("/api/health", { cache: "no-store", signal: ctrl?.signal });
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

let reloading = false;

/** טעינה מחדש של הדף — רק כשהשרת זמין. עד אז הלוח הקיים נשאר על המסך, ומנסים שוב כל חצי דקה */
export async function safeReload(retryMs = 30_000): Promise<void> {
  if (reloading) return;
  reloading = true;
  while (!(await serverReady())) await new Promise(resolve => setTimeout(resolve, retryMs));
  window.location.reload();
}

/** הדף כבר בדרך לטעינה מחדש — אין טעם לרענן את הנתונים */
export const reloadPending = () => reloading;

/* ── טעינה מחדש פעם בלילה ──
 * דפדפן שרץ ימים שלמים בלי הפסקה (בעיקר בסטרימרים חלשים) צובר זיכרון ועלול להיתקע.
 * בין 03:00 ל-04:00 לפי שעון ישראל — בדקה אקראית לכל מסך, שלא כולם יפנו לשרת יחד — המסך נטען מחדש,
 * אם הוא פתוח כבר יותר משעה. מסך שישן בלילה (הסטרימר נכבה) נטען מחדש כשהוא מתעורר. */
const NIGHT_SLOT = 3 * 60 + Math.floor(Math.random() * 60); // דקות מחצות
const pageLoadedAt = typeof performance !== "undefined" && performance.timeOrigin ? performance.timeOrigin : Date.now();

const israelParts = (t: number) => {
  const p = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Jerusalem", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    .formatToParts(new Date(t));
  const get = (type: string) => p.find(x => x.type === type)?.value ?? "";
  return { day: get("year") + "-" + get("month") + "-" + get("day"), minutes: Number(get("hour")) * 60 + Number(get("minute")) };
};

/** האם הגיע הזמן לטעינה הלילית: הדף נטען לפני הזמן של הלילה הזה, והזמן כבר הגיע */
export function nightlyReloadDue(now = Date.now(), loadedAt = pageLoadedAt, slot = NIGHT_SLOT): boolean {
  if (now - loadedAt < 60 * 60 * 1000) return false;
  const loaded = israelParts(loadedAt), current = israelParts(now);
  if (current.minutes < slot) return false;
  return loaded.day !== current.day || loaded.minutes < slot;
}

/**
 * דף המתנה (שעון ותאריך) במקום דף השגיאה של הדפדפן, כשאין רשת בדיוק בזמן טעינת הדף —
 * למשל אחרי הפסקת חשמל, כשהטלוויזיה עולה לפני הראוטר. ראו public/sw.js
 */
export function registerScreenWorker() {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
  navigator.serviceWorker.register("/sw.js").catch(() => {});
}
