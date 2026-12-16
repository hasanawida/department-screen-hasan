"use client";

// כל מסך מדווח כל דקה שהוא דולק (לעמודי "מסכי מחלקות" ו"מסכי התמצאות"),
// ונטען מחדש כשלוחצים "רענון" בניהול — מיד, או לכל היותר בדיווח הבא.
// כשפותחים את המסך מהניהול לתצוגה (?preview=1) הוא לא נרשם כמסך.

import { useEffect } from "react";
import { createClient } from "@supabase/supabase-js";
import { PING_MS, deviceId, deviceRowId, readDeviceInfo, type ScreenKind } from "@/lib/screen-devices";
import { safeReload } from "@/lib/screen-recovery";

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
);

const random = () => Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 6);

/** בתוך האפליקציה לטלוויזיה (אשכולות TV): היא מדווחת על עצמה, גם כשהדף תקוע */
type TvApp = { rowId?: () => string; pingNow?: () => void };
const tvApp = (): TvApp | null => {
  const app = (window as unknown as { EshkolotTV?: TvApp }).EshkolotTV;
  return app && typeof app.pingNow === "function" ? app : null;
};

export default function ScreenHeartbeat({ kind, departmentId }: { kind: ScreenKind; departmentId?: string | null }) {
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.has("preview") || window.self !== window.top) return;

    // באפליקציה: הדף לא נרשם כמסך נוסף. רק כשמבקשים "רענון" בניהול — מבקשים מהאפליקציה לדווח מיד,
    // והתשובה לדיווח שלה היא שטוענת את הדף מחדש (בלי לחכות לדיווח הבא, עד דקה)
    const app = tvApp();
    if (app) {
      const row = String(app.rowId?.() || "");
      if (!row) return;
      let last: string | null = null;
      const channel = supabase
        .channel("screen-device-" + row)
        .on("postgres_changes" as any, { event: "UPDATE", schema: "public", table: "screen_devices", filter: `id=eq.${row}` },
          (payload: any) => {
            const req: string | null = payload.new?.reload_requested_at ?? null;
            if (!req || req === last) return;
            last = req;
            app.pingNow?.();
          })
        .subscribe();
      return () => { supabase.removeChannel(channel); };
    }

    const device = deviceId();
    const rowId = deviceRowId(device, kind, departmentId);
    const session = random();
    let stopped = false;
    let busy = false;
    let again = false; // ביקשו רענון בזמן שדיווח היה בדרך — מדווחים שוב מיד
    let timer: ReturnType<typeof setTimeout> | undefined;

    const ping = async () => {
      if (stopped || busy) return;
      busy = true;
      // בקשה שנתקעת (רשת חלשה) מבוטלת אחרי 20 שניות — אחרת הדיווחים היו נעצרים עד טעינה מחדש
      const ctrl = new AbortController();
      const abort = setTimeout(() => ctrl.abort(), 20_000);
      const { data, error } = await supabase.rpc("screen_ping", {
        p_id: rowId,
        p_device: device,
        p_kind: kind,
        p_department: departmentId || null,
        p_path: window.location.pathname + window.location.search,
        p_info: readDeviceInfo(),
        p_session: session,
      }).abortSignal(ctrl.signal);
      clearTimeout(abort);
      busy = false;
      if (stopped) return;
      if (again) { again = false; ping(); return; }
      if (error) {
        // תקלת רשת רגעית: מדווחים שוב בדיווח הבא (בלי לחכות יותר — אחרת המסך נראה "כבוי" בניהול)
        timer = setTimeout(ping, PING_MS);
        return;
      }
      // השרת מחליט אם לרענן (לפי השעון שלו, לא של הטלוויזיה). הטעינה מחדש — רק כשהשרת זמין
      if ((data as { reload?: boolean } | null)?.reload) { safeReload(); return; }
      timer = setTimeout(ping, PING_MS);
    };
    ping();

    // רענון מיידי מהניהול: כשבקשת הרענון משתנה — מדווחים מיד, והשרת עונה אם לטעון מחדש
    let lastRequest: string | null = null;
    const channel = supabase
      .channel("screen-device-" + rowId)
      .on("postgres_changes" as any, { event: "UPDATE", schema: "public", table: "screen_devices", filter: `id=eq.${rowId}` },
        (payload: any) => {
          const req: string | null = payload.new?.reload_requested_at ?? null;
          if (req === lastRequest) return;
          lastRequest = req;
          if (!req) return;
          if (busy) { again = true; return; }
          if (timer) clearTimeout(timer);
          ping();
        })
      .subscribe();

    // חזרה מהמתנה / מסך כבוי — מדווחים מיד
    const onVisible = () => {
      if (document.visibilityState !== "visible" || busy) return;
      if (timer) clearTimeout(timer);
      ping();
    };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
      supabase.removeChannel(channel);
    };
  }, [kind, departmentId]);

  return null;
}
