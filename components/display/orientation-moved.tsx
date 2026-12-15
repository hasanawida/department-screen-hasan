"use client";

// מסך התמצאות שנפתח בכתובת ישנה (הקישור של המחלקה הוחלף): אם הטלוויזיה הזו כבר הציגה מסך
// התמצאות של מחלקה — עוברים לבד לכתובת הקצרה שלה (‎/o/<קוד>‎). אחרת מוצגים שעה ותאריך והודעה קטנה.

import { useEffect } from "react";
import ScreenRecovering from "@/components/display/screen-recovering";
import { deviceId } from "@/lib/screen-devices";

export default function OrientationMoved() {
  useEffect(() => {
    let stopped = false;
    const tryMove = async () => {
      try {
        const res = await fetch("/api/screens/home?device=" + encodeURIComponent(deviceId()), { cache: "no-store" });
        const { code } = (await res.json()) as { code: string | null };
        if (!stopped && code) window.location.replace("/o/" + encodeURIComponent(code));
      } catch {
        /* ננסה שוב */
      }
    };
    tryMove();
    const id = setInterval(tryMove, 5 * 60 * 1000);
    return () => { stopped = true; clearInterval(id); };
  }, []);

  return <ScreenRecovering note="הכתובת של המסך הזה השתנתה. פותחים אותו מחדש מעמוד מסכי ההתמצאות בניהול" retrySeconds={120} />;
}
