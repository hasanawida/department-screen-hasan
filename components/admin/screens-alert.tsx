"use client";

// התראה בלוח הבקרה: מסך שעבד ברציפות והפסיק לדווח — נתקע, נכבה, או שהסטרימר נכנס לחיסכון בחשמל.
// "רענון" מרחוק לא מגיע למסך כזה, ולכן ההתראה אומרת לגשת לטלוויזיה עצמה.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { AlertTriangle, EyeOff } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { deviceName, durationText, stuckScreens, whenText, type ScreenDevice, type ScreenKind } from "@/lib/screen-devices";

const HIDDEN_KEY = "eshkolot-stuck-screens-hidden";

export default function ScreensAlert({ departments, kinds, links }: {
  /** המחלקות שהמנהל רואה */
  departments: { id: string; name: string }[];
  /** על אילו מסכים להתריע (לפי ההרשאות של המנהל) */
  kinds: ScreenKind[];
  /** לאילו עמודי מסכים יש למנהל גישה */
  links: { display: boolean; orientation: boolean };
}) {
  const supabase = useMemo(() => createClient(), []);
  const [devices, setDevices] = useState<ScreenDevice[]>([]);
  const [now, setNow] = useState(0);
  // מסכים שהוסתרו (עד שידווחו שוב): מזהה → הדיווח האחרון שלהם בזמן ההסתרה
  const [hidden, setHidden] = useState<Record<string, string>>({});
  // השעון של המחשב בניהול יכול לפגר אחרי השרת — מתקנים לפי שעון השרת
  const offset = useRef(0);

  const load = useCallback(async () => {
    const { data, error } = await supabase.from("screen_devices").select("*");
    if (error) return; // בלי טבלת המסכים (או בלי רשת) — בלי התראה
    setDevices((data ?? []) as ScreenDevice[]);
    setNow(Date.now() + offset.current);
  }, [supabase]);

  useEffect(() => {
    try { setHidden(JSON.parse(localStorage.getItem(HIDDEN_KEY) || "{}") || {}); } catch { /* בלי אחסון */ }
    (async () => {
      try {
        const t0 = Date.now();
        const res = await fetch("/icon.svg", { method: "HEAD", cache: "no-store" });
        const server = Date.parse(res.headers.get("date") ?? "");
        if (!Number.isNaN(server)) offset.current = server + 500 - (t0 + Date.now()) / 2;
      } catch { /* בלי תיקון */ }
      load();
    })();
    const tick = setInterval(load, 60 * 1000);
    return () => clearInterval(tick);
  }, [load]);

  const deptName = new Map(departments.map(d => [d.id, d.name]));
  const stuck = now ? stuckScreens(devices, now).filter(d =>
    hidden[d.id] !== d.last_seen && kinds.includes(d.kind)
    && (d.kind === "physio" ? !d.department_id || deptName.has(d.department_id) : !!d.department_id && deptName.has(d.department_id)),
  ) : [];
  if (!stuck.length) return null;

  const hide = (d: ScreenDevice) => {
    // רק המסכים שעדיין תקועים — כך הרשימה לא גדלה עם הזמן
    const next: Record<string, string> = { [d.id]: d.last_seen };
    for (const s of stuck) if (hidden[s.id] && s.id !== d.id) next[s.id] = hidden[s.id];
    setHidden(next);
    try { localStorage.setItem(HIDDEN_KEY, JSON.stringify(next)); } catch { /* בלי אחסון */ }
  };

  const title = (d: ScreenDevice) => {
    const name = d.department_id ? deptName.get(d.department_id) ?? "" : "";
    if (d.kind === "physio") return name ? "מסך הפיזיותרפיה של " + name : "מסך הפיזיותרפיה";
    if (d.kind === "orientation") return "מסך ההתמצאות של " + name;
    return "המסך של " + name;
  };

  return (
    <section role="alert" aria-labelledby="stuck-title" className="mb-6 rounded-2xl bg-[#FDE8E1] p-5 text-[#5c2318]">
      <h2 id="stuck-title" className="flex items-center gap-2 text-lg font-bold">
        <AlertTriangle className="h-5 w-5 shrink-0 text-[#B56262]" aria-hidden="true" />
        {stuck.length === 1 ? "מסך שהפסיק לדווח" : `${stuck.length} מסכים הפסיקו לדווח`}
      </h2>
      <ul className="mt-3 space-y-2">
        {stuck.map(d => (
          <li key={d.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl bg-white/70 px-4 py-2.5">
            <div className="min-w-0 flex-1 text-[15px]">
              <b>{title(d)}</b>
              <span className="text-[#5c2318]/75"> · {deviceName(d)}</span>
              <div className="text-sm text-[#5c2318]/75">
                לא מדווח מאז {whenText(d.last_seen, now)}, אחרי {durationText(new Date(d.last_seen).getTime() - new Date(d.loaded_at).getTime())} שעבד כרגיל.
              </div>
            </div>
            <button type="button" onClick={() => hide(d)} className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-sm font-semibold text-[#5c2318]/70 hover:bg-white">
              <EyeOff className="h-4 w-4" aria-hidden="true" /> הסתרה
            </button>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-sm leading-relaxed">
        רענון מרחוק לא מגיע למסך כזה. ניגשים לטלוויזיה ומרעננים את הדף, או מכבים ומדליקים את הסטרימר.
        אם זה חוזר, בודקים בסטרימר שהחיסכון בחשמל כבוי.
        {links.display && stuck.some(d => d.kind !== "orientation") && <>{" "}<Link href="/admin/display" className="font-semibold underline">למסכי המחלקות</Link></>}
        {links.orientation && stuck.some(d => d.kind === "orientation") && <>{" "}<Link href="/admin/orientation" className="font-semibold underline">למסכי ההתמצאות</Link></>}
      </p>
    </section>
  );
}
