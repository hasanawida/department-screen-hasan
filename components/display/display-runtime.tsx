"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@supabase/supabase-js";
import { israelDateISO, weekStartISO } from "@/lib/week";
import { nightlyReloadDue, registerScreenWorker, reloadPending, safeReload, serverReady } from "@/lib/screen-recovery";
import { SCREENS_CHANNEL, SCREENS_REFRESH, signalConcerns, type ScreensRefreshPayload } from "@/lib/screen-signals";

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
);

/**
 * שומר על מסך הטלוויזיה מעודכן:
 * - מרענן את הנתונים מהשרת כל כמה דקות (פעילויות, תפריט, חדשות, יומן)
 * - מרענן מיד כשמתחלף היום, וכשהמסך חוזר אחרי שהיה מושהה (הסטרימר נרדם)
 * - שינוי בניהול (פעילויות, הגדרות המסך, שם המחלקה, התפריט, הפיזיותרפיה) מגיע תוך שנייה-שתיים:
 *   מרעננים רק את הנתונים, בלי לטעון מחדש את הדף
 * - "רענון מסך" מהניהול (force_refresh) טוען מחדש את הדף
 * - פעם בלילה הדף נטען מחדש (ראו nightlyReloadDue)
 *
 * כל רענון נעשה רק אחרי בדיקה שהשרת זמין. כשאין רשת — הלוח הקיים נשאר על המסך,
 * והרענון מנסה שוב כל דקה עד שהוא מצליח.
 */
export default function DisplayRuntime({ departmentId, homeId = null, refreshMinutes = 5, watchTable, watchMenu = false }: {
  departmentId?: string;
  /** בית האבות של המסך — שינויים בבתים אחרים לא מרעננים אותו */
  homeId?: string | null;
  refreshMinutes?: number;
  watchTable?: string;
  /** מסך שמציג את התפריט: מתעדכן תוך שניות כשהתפריט של השבוע משתנה */
  watchMenu?: boolean;
}) {
  const router = useRouter();

  useEffect(() => {
    registerScreenWorker();

    let stopped = false;
    let checking = false;
    let behind = false; // רענון שלא יצא לפועל (אין רשת) — מנסים שוב כל דקה
    const refresh = async () => {
      if (checking || stopped || reloadPending()) return;
      checking = true;
      const ok = await serverReady();
      checking = false;
      if (stopped) return;
      behind = !ok;
      if (ok) router.refresh();
    };

    // כמה שינויים ברצף (למשל דיאטנית שכותבת את התפריט) — רענון אחד, רגע אחרי השינוי האחרון
    let soon: ReturnType<typeof setTimeout> | null = null;
    const refreshSoon = () => {
      if (soon) clearTimeout(soon);
      soon = setTimeout(() => { soon = null; refresh(); }, 300);
    };
    // שינוי בתפריט של שבוע אחר (הדיאטנית מכינה את השבוע הבא) — לא נוגע במסך
    const shownWeek = (week: unknown) => typeof week !== "string" || week === weekStartISO(israelDateISO());

    let day = israelDateISO();
    let lastTick = Date.now();
    const refreshId = setInterval(refresh, refreshMinutes * 60 * 1000);
    const minuteId = setInterval(() => {
      // פעם בלילה — טעינה מחדש של כל הדף
      if (nightlyReloadDue()) { safeReload(); return; }
      // הדף היה מושהה (הסטרימר נרדם, המסך כבה) — בינתיים אולי השתנו דברים ואותות לא הגיעו
      const slept = Date.now() - lastTick > 5 * 60 * 1000;
      lastTick = Date.now();
      const d = israelDateISO();
      if (d !== day) { day = d; refresh(); }
      else if (behind || slept) refresh();
    }, 60 * 1000);

    // מסך מלא בלחיצה הראשונה, בלי גלילה
    const goFullscreen = () => document.documentElement.requestFullscreen?.().catch(() => {});
    document.addEventListener("click", goFullscreen, { once: true });
    document.documentElement.style.overflow = "hidden";
    document.body.style.overflow = "hidden";
    document.body.style.background = "#F6F2EE";

    const channels: ReturnType<typeof supabase.channel>[] = [];
    if (departmentId) {
      channels.push(
        supabase
          .channel("display-dept-" + departmentId)
          .on("postgres_changes" as any, { event: "UPDATE", schema: "public", table: "departments", filter: `id=eq.${departmentId}` },
            // "רענון מסך" — טעינה מחדש; כל שינוי אחר בשורת המחלקה (השם, הצבע) — רענון של הנתונים
            (payload: any) => { if (payload.new?.force_refresh) safeReload(); else refreshSoon(); })
          .subscribe(),
      );
    }
    if (watchMenu) {
      channels.push(
        // שינוי בטבלת התפריט
        supabase
          .channel("display-menu-" + (departmentId ?? "screen"))
          .on("postgres_changes" as any, { event: "*", schema: "public", table: "weekly_menus" },
            (payload: any) => {
              const home = payload.new?.home_id ?? payload.old?.home_id;
              if (homeId && home && home !== homeId) return; // התפריט של בית אחר
              if (shownWeek(payload.new?.week_start ?? payload.old?.week_start)) refreshSoon();
            })
          .subscribe(),
      );
    }
    if (departmentId || watchMenu || watchTable) {
      // אות מעמודי העריכה (הלוח, הגדרות המסך, התפריט, תמונות של מנות ופעילויות, הפיזיותרפיה) — עובד
      // גם כשהטבלה לא משודרת למי שלא מחובר (טבלת הפיזיותרפיה סגורה לו, כי יש בה מידע אישי)
      channels.push(
        supabase
          .channel(SCREENS_CHANNEL)
          .on("broadcast" as any, { event: SCREENS_REFRESH }, (msg: any) => {
            if (signalConcerns(msg?.payload as ScreensRefreshPayload | undefined, { menu: !!watchMenu, watchTable, departmentId, homeId, shownWeek })) refreshSoon();
          })
          .subscribe(),
      );
    }
    if (watchTable) {
      channels.push(
        supabase
          .channel("display-watch-" + watchTable)
          .on("postgres_changes" as any, { event: "*", schema: "public", table: watchTable }, () => { refresh(); })
          .subscribe(),
      );
    }

    return () => {
      stopped = true;
      if (soon) clearTimeout(soon);
      clearInterval(refreshId);
      clearInterval(minuteId);
      document.removeEventListener("click", goFullscreen);
      document.documentElement.style.overflow = "";
      document.body.style.overflow = "";
      document.body.style.background = "";
      channels.forEach(c => supabase.removeChannel(c));
    };
  }, [router, departmentId, homeId, refreshMinutes, watchTable, watchMenu]);

  return null;
}
