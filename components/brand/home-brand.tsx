"use client";

// הלוגו של בית האבות — בכל מקום שהיה בו הלוגו של אשכולות: הניהול, הלוחות, מסכי ההתמצאות, עמודי הצוות.
// הבית מגיע מהעמוד (HomeBrandProvider), או ישירות (home). אשכולות — הלוגו המקורי שבקוד;
// בית שהעלה לוגו — התמונה שלו; בלי לוגו — השם של הבית בכתב.

import { createContext, useContext, useEffect, type CSSProperties, type ReactNode } from "react";
import { BRAND, EshkolotLogo } from "@/components/orientation/eshkolot-logo";
import type { HomeBrand } from "@/lib/homes";
import { setSignalHome } from "@/lib/screen-signals";

const HomeContext = createContext<HomeBrand | null>(null);

export function HomeBrandProvider({ home, children }: { home: HomeBrand | null; children: ReactNode }) {
  // אותות הרענון למסכים (אחרי שמירה) נושאים את הבית — כך מסכים של בתים אחרים לא מתרעננים לחינם
  useEffect(() => { setSignalHome(home?.id); }, [home?.id]);
  return <HomeContext.Provider value={home}>{children}</HomeContext.Provider>;
}

export function useHomeBrand(): HomeBrand | null {
  return useContext(HomeContext);
}

/** השם של הבית לכותרות ("אשכולות"). בלי בית — ריק */
export function useHomeName(): string {
  return useContext(HomeContext)?.name ?? "";
}

export function HomeLogo({ home, className, style }: { home?: HomeBrand | null; className?: string; style?: CSSProperties }) {
  const fromPage = useContext(HomeContext);
  const h = home === undefined ? fromPage : home;
  if (!h || h.builtin_logo === "eshkolot") return <EshkolotLogo className={className} style={style} />;
  if (h.logo_url) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={h.logo_url} alt={h.name} className={className} style={{ objectFit: "contain", ...style }} />;
  }
  return <HomeWordmark name={h.name} className={className} style={style} />;
}

/** השם של הבית בכתב, כשאין לו לוגו */
export function HomeWordmark({ name, className, style }: { name: string; className?: string; style?: CSSProperties }) {
  const text = name.trim() || "בית אבות";
  const width = Math.max(60, Math.round(text.length * 21 + 12));
  return (
    <svg className={className} style={style} xmlns="http://www.w3.org/2000/svg" viewBox={`0 0 ${width} 44`} role="img" aria-label={text}>
      <text x={width / 2} y="32" textAnchor="middle" fontSize="32" fontWeight="800" fill={BRAND.ink} fontFamily="inherit">
        {text}
      </text>
    </svg>
  );
}
