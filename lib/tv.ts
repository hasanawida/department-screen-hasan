// אפליקציית הטלוויזיה (אוטריקס TV) — עזרים לצד השרת: מפתחות, הכתובת של המסך, וניקוי הדיווח מהמכשיר.
// האפליקציה מדברת רק עם ‎/api/tv‎. המפתחות שלה נשמרים במסד רק כטביעה (sha256).

import { physioPath } from "./homes";
import { createHash, randomBytes, randomInt } from "crypto";
import { NextResponse } from "next/server";

export type TvKind = "department" | "orientation" | "physio";
export const TV_KINDS: readonly TvKind[] = ["department", "orientation", "physio"];
export const isTvKind = (k: unknown): k is TvKind => typeof k === "string" && (TV_KINDS as readonly string[]).includes(k);

/** המזהה של הטלוויזיה בטבלת המסכים (screen_devices) — שם היא מופיעה כמו כל מסך */
export const tvRowId = (id: string) => "tv-" + id;

export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
export const newToken = () => randomBytes(32).toString("base64url");
export const newPairCode = () => String(randomInt(100000, 1000000));
/** הסוד שהטלוויזיה שומרת אצלה בזמן החיבור */
export const isSecret = (s: unknown): s is string => typeof s === "string" && /^[A-Za-z0-9_-]{32,128}$/.test(s);
export const isToken = (s: unknown): s is string => typeof s === "string" && /^[A-Za-z0-9_-]{20,100}$/.test(s);

/** מה הטלוויזיה מציגה: מסך מחלקה, מסך התמצאות, או פיזיותרפיה (של מחלקה אחת או של כולן) */
export function tvScreenPath(kind: TvKind, code: string | null | undefined, homeCode?: string | null): string | null {
  // לוח הפיזיותרפיה של בית האבות של הטלוויזיה (ושל מחלקה אחת, אם נבחרה)
  if (kind === "physio") return physioPath(homeCode, code);
  if (!code) return null;
  return (kind === "orientation" ? "/o/" : "/display/") + encodeURIComponent(code);
}

/** הדיווח מהמכשיר: רק ערכים פשוטים, בשמות פשוטים ובגודל סביר */
export function cleanInfo(x: unknown): Record<string, string | number | boolean | null> {
  const out: Record<string, string | number | boolean | null> = {};
  if (!x || typeof x !== "object" || Array.isArray(x)) return out;
  let n = 0;
  for (const [k, v] of Object.entries(x as Record<string, unknown>)) {
    if (!/^[A-Za-z0-9_]{1,40}$/.test(k)) continue;
    if (n >= 80) break;
    if (typeof v === "string") out[k] = v.slice(0, 300);
    else if (typeof v === "number" && Number.isFinite(v)) out[k] = v;
    else if (typeof v === "boolean" || v === null) out[k] = v;
    else continue;
    n++;
  }
  return out;
}

/** אירוע מהמכשיר: מתי (מילישניות), מה (למשל screen_off), ופרט קצר */
export type TvEvent = { t: number; type: string; detail?: string };

export function cleanEvents(x: unknown): TvEvent[] {
  if (!Array.isArray(x)) return [];
  const out: TvEvent[] = [];
  for (const e of x.slice(-40)) {
    if (!e || typeof e !== "object") continue;
    const { t, type, detail } = e as Record<string, unknown>;
    if (typeof t !== "number" || !Number.isFinite(t) || typeof type !== "string" || !/^[a-z_]{1,40}$/.test(type)) continue;
    out.push(typeof detail === "string" && detail ? { t, type, detail: detail.slice(0, 200) } : { t, type });
  }
  return out;
}

/** מה שנכתב בטבלת המסכים: אותם שדות כמו מסך בדפדפן, ועוד הפרטים של האפליקציה */
/**
 * כל כמה שניות הטלוויזיה מדווחת (האפליקציה מקבלת את זה בכל דיווח, מגרסה 0.1.7).
 * כשיהיו הרבה טלוויזיות — מעלים ל-300 (פעם בחמש דקות) וזה עובר לכולן לבד, בלי להתקין מחדש.
 * פקודות מהניהול (רענון, מעבר מחלקה) מגיעות מיד בכל מקרה — דרך החיבור החי של הלוח.
 * אפשר גם בלי לשנות קוד: משתנה הסביבה TV_PING_SECONDS בשרת.
 */
export const TV_PING_SECONDS = Math.min(600, Math.max(30, Math.round(Number(process.env.TV_PING_SECONDS) || 60)));

export function screenInfo(info: Record<string, string | number | boolean | null>, recent: TvEvent[]) {
  const n = (k: string) => (typeof info[k] === "number" ? (info[k] as number) : 0);
  const size = (w: number, h: number) => (w && h ? `${w}×${h}` : undefined);
  return {
    ...info,
    platform: info.googleTv ? "Google TV" : info.tv === false ? "Android" : "Android TV",
    browser: "אוטריקס TV",
    screen: size(n("screenW"), n("screenH")),
    view: size(n("viewW"), n("viewH")),
    portrait: n("viewH") > n("viewW"),
    app: "tv",
    // כדי שהניהול ידע אחרי כמה זמן בלי דיווח הטלוויזיה כבר לא מחוברת
    pingSeconds: TV_PING_SECONDS,
    recent: recent.slice(-6),
  };
}

export const json = (body: unknown, status = 200) =>
  NextResponse.json(body, { status, headers: { "cache-control": "no-store" } });

/** הטבלה עוד לא קיימת — צריך להריץ את scripts/020_tv_app.sql */
export const missingTable = (msg: string | undefined) => /tv_devices|relation|schema cache/i.test(msg ?? "");
