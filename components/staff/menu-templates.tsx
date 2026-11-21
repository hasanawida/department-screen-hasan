"use client";

// החלקים של "תפריטים קבועים" בעורך התפריט (components/staff/menu-editor.tsx):
// המעבר בין שבועות לתפריטים קבועים, בחירת תפריט קבוע ושמו, והחלונית "תפריט קבוע" של שבוע רגיל
// (מילוי השבוע מתפריט קבוע / שמירת השבוע כתפריט קבוע). איך התפריטים נשמרים — lib/menu-templates.ts

import React, { useEffect, useState } from "react";
import { btnGhost, inputCls } from "@/components/admin/brand-ui";
import { TEMPLATE_SLOTS, defaultTemplateName, freeTemplateSlot, type MenuTemplate } from "@/lib/menu-templates";

export type EditorMode = "weeks" | "templates";

const mealsText = (n: number) => (n === 0 ? "ריק" : n === 1 ? "ארוחה אחת" : `${n} ארוחות`);

/** מה עורכים: תפריט של שבוע, או אחד התפריטים הקבועים */
export function ModeSwitch({ mode, count, onWeeks, onTemplates }: {
  mode: EditorMode; count: number; onWeeks: () => void; onTemplates: () => void;
}) {
  const pill = (on: boolean) =>
    "rounded-xl px-4 py-2 text-[15px] font-bold transition-colors " + (on ? "bg-[#3F2F2D] text-[#F6F2EE]" : "text-[#3F2F2D] hover:bg-[#E3ECE7]");
  return (
    <div className="inline-flex gap-1 rounded-2xl bg-white p-1 shadow-[0_1px_2px_rgba(63,47,45,0.06)]" role="tablist" aria-label="מה עורכים">
      <button type="button" role="tab" aria-selected={mode === "weeks"} className={pill(mode === "weeks")} onClick={onWeeks}>תפריט לפי שבוע</button>
      <button type="button" role="tab" aria-selected={mode === "templates"} className={pill(mode === "templates")} onClick={onTemplates}>
        תפריטים קבועים{count > 0 ? ` (${count})` : ""}
      </button>
    </div>
  );
}

/** בחירת התפריט הקבוע שרואים ועורכים, ותפריט קבוע חדש */
export function TemplateTabs({ templates, failed, current, busy, onPick, onNew, onRetry }: {
  templates: MenuTemplate[] | null; failed: boolean; current: number | null; busy: boolean;
  onPick: (slot: number) => void; onNew: () => void; onRetry: () => void;
}) {
  const list = templates ?? [];
  const full = list.length >= TEMPLATE_SLOTS;
  return (
    <section className="rounded-2xl bg-[#E3ECE7]/70 p-4" aria-label="התפריטים הקבועים">
      <p className="text-[15px] leading-relaxed text-[#2c4037]">
        התפריטים הקבועים הם התפריטים שחוזרים על עצמם. הם נשמרים כאן תמיד, ולא משתנים כשעורכים שבוע — מכאן משכפלים אותם לשבועות.
      </p>
      {failed && !templates ? (
        <div className="mt-3 flex flex-wrap items-center gap-3 text-[15px] text-[#7a2e22]" role="alert">
          <span>התפריטים הקבועים לא נטענו. בדקו את החיבור לאינטרנט.</span>
          <button type="button" className="rounded-xl bg-white px-4 py-2 font-semibold ring-1 ring-[#B56262]/40" onClick={onRetry}>ניסיון נוסף</button>
        </div>
      ) : !templates ? (
        <p className="mt-3 text-sm text-[#3F2F2D]/60">טוען…</p>
      ) : (
        <>
          {list.length === 0 && (
            <p className="mt-3 text-[15px] font-semibold">
              עדיין אין תפריטים קבועים. אפשר ליצור כאן תפריט חדש ולכתוב אותו, או לעבור לשבוע שכבר כתוב ולבחור שם ״תפריט קבוע״ ← ״שמירה כתפריט קבוע״.
            </p>
          )}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {list.map(t => {
              const on = t.slot === current;
              return (
                <button key={t.slot} type="button" aria-pressed={on} onClick={() => onPick(t.slot)}
                  className={"rounded-xl px-4 py-2 text-[15px] font-bold transition-colors " + (on ? "bg-[#5A826F] text-white" : "bg-white text-[#3F2F2D] hover:bg-[#F6F2EE]")}>
                  {t.name}
                </button>
              );
            })}
            <button type="button" onClick={onNew} disabled={busy || full}
              className="rounded-xl border border-dashed border-[#5A826F] px-4 py-2 text-[15px] font-bold text-[#2c4037] hover:bg-white disabled:opacity-50">
              ＋ תפריט קבוע חדש
            </button>
          </div>
          {full && <p className="mt-2 text-sm text-[#3F2F2D]/65">אפשר לשמור עד {TEMPLATE_SLOTS} תפריטים קבועים. כדי להוסיף חדש מוחקים אחד.</p>}
        </>
      )}
    </section>
  );
}

/** השם של התפריט הקבוע שעורכים, שכפול לשבועות ומחיקה */
export function TemplateHeader({ slot, name, placeholder, canDuplicate, busy, saveChip, onName, onDuplicate, onDelete }: {
  slot: number; name: string; placeholder: string; canDuplicate: boolean; busy: boolean; saveChip: React.ReactNode;
  onName: (value: string) => void; onDuplicate: () => void; onDelete: () => void;
}) {
  const [ask, setAsk] = useState(false);
  useEffect(() => { setAsk(false); }, [slot]);
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <label className="block min-w-[220px] max-w-md flex-1">
        <span className="mb-1 block text-sm font-semibold text-[#3F2F2D]/75">שם התפריט הקבוע</span>
        <input className={inputCls} value={name} placeholder={placeholder} maxLength={40} onChange={e => onName(e.target.value)} />
      </label>
      <div className="flex flex-wrap items-center gap-3">
        {saveChip}
        <button type="button" onClick={onDuplicate} disabled={!canDuplicate}
          title={canDuplicate ? undefined : "אין עדיין מה לשכפל — התפריט הקבוע ריק"}
          className="rounded-xl bg-[#5A826F] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#5A826F]/90 disabled:opacity-60">
          שכפול לשבועות
        </button>
        {ask ? (
          <span className="flex flex-wrap items-center gap-2 text-sm" role="alert">
            למחוק את התפריט הקבוע הזה? השבועות ששוכפלו ממנו לא ישתנו.
            <button type="button" className="rounded-xl bg-[#B56262] px-3 py-2 font-semibold text-white disabled:opacity-60" disabled={busy}
              onClick={() => { setAsk(false); onDelete(); }}>כן, למחוק</button>
            <button type="button" className={btnGhost + " !py-2"} onClick={() => setAsk(false)}>לא</button>
          </span>
        ) : (
          <button type="button" className={btnGhost} onClick={() => setAsk(true)} disabled={busy}>מחיקה</button>
        )}
      </div>
    </div>
  );
}

type Ask = { kind: "fill" | "replace"; slot: number };

/** החלונית "תפריט קבוע" של שבוע רגיל: למלא את השבוע מתפריט קבוע, או לשמור את השבוע כתפריט קבוע */
export function WeekTemplatePanel({ templates, failed, weekRange, weekEmpty, busy, onFill, onSaveNew, onReplace, onManage, onRetry, onClose }: {
  templates: MenuTemplate[] | null; failed: boolean;
  /** התאריכים של השבוע המוצג, למשל "22.11–28.11" */
  weekRange: string; weekEmpty: boolean; busy: boolean;
  onFill: (slot: number) => void; onSaveNew: (name: string) => void; onReplace: (slot: number) => void;
  onManage: () => void; onRetry: () => void; onClose: () => void;
}) {
  const [ask, setAsk] = useState<Ask | null>(null);
  const [name, setName] = useState("");
  const list = templates ?? [];
  const full = list.length >= TEMPLATE_SLOTS;
  // השם שתפריט קבוע חדש יקבל אם לא כותבים שם אחר: תפריט 1, תפריט 2, …
  const nextName = full ? "" : defaultTemplateName(freeTemplateSlot(list));
  const asked = ask ? list.find(t => t.slot === ask.slot) : undefined;
  const chip = "rounded-xl border border-[#3F2F2D]/15 bg-white px-3 py-2 text-start text-sm hover:bg-[#E3ECE7] disabled:opacity-50";

  return (
    <section className="rounded-2xl border border-[#5A826F]/30 bg-white p-4 shadow-[0_1px_2px_rgba(63,47,45,0.06)] sm:p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-bold">תפריט קבוע</h2>
        <button type="button" className="text-sm font-semibold text-[#5A826F] hover:underline" onClick={onManage}>לצפייה ולעריכה של התפריטים הקבועים ←</button>
      </div>

      {failed && !templates ? (
        <div className="mt-3 flex flex-wrap items-center gap-3 text-[15px] text-[#7a2e22]" role="alert">
          <span>התפריטים הקבועים לא נטענו. בדקו את החיבור לאינטרנט.</span>
          <button type="button" className="rounded-xl bg-[#FDE8E1] px-4 py-2 font-semibold" onClick={onRetry}>ניסיון נוסף</button>
        </div>
      ) : !templates ? (
        <p className="mt-3 text-sm text-[#3F2F2D]/60">טוען…</p>
      ) : (
        <div className="mt-3 grid gap-5 md:grid-cols-2">
          {/* מילוי השבוע מתפריט קבוע */}
          <div>
            <h3 className="text-[15px] font-bold">למלא את השבוע הזה מתפריט קבוע</h3>
            <p className="mt-0.5 text-sm text-[#3F2F2D]/65">השבוע <span dir="ltr">{weekRange}</span> יקבל את התפריט הקבוע שתבחרו, עם ההערות. התפריט הקבוע עצמו לא משתנה.</p>
            {list.length === 0 ? (
              <p className="mt-2 text-sm font-semibold text-[#3F2F2D]/70">עדיין אין תפריטים קבועים.</p>
            ) : (
              <ul className="mt-2 flex flex-wrap gap-2" aria-label="תפריטים קבועים למילוי">
                {list.map(t => (
                  <li key={t.slot}>
                    <button type="button" className={chip} disabled={busy || t.meals === 0} onClick={() => setAsk({ kind: "fill", slot: t.slot })}>
                      <span className="block font-bold">{t.name}</span>
                      <span className="block text-xs text-[#3F2F2D]/55">{mealsText(t.meals)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {ask?.kind === "fill" && asked && (
              <p className="mt-3 flex flex-wrap items-center gap-2 rounded-xl bg-[#FDF0CC] px-3 py-2 text-sm font-semibold" role="alert">
                {weekEmpty ? `למלא את השבוע מ״${asked.name}״?` : `״${asked.name}״ יחליף את מה שכבר כתוב בשבוע הזה. להמשיך?`}
                <button type="button" className="rounded-xl bg-[#5A826F] px-3 py-2 text-white disabled:opacity-60" disabled={busy}
                  onClick={() => { const s = ask.slot; setAsk(null); onFill(s); }}>כן, למלא</button>
                <button type="button" className={btnGhost + " !py-2"} onClick={() => setAsk(null)}>לא</button>
              </p>
            )}
          </div>

          {/* שמירת השבוע כתפריט קבוע */}
          <div>
            <h3 className="text-[15px] font-bold">לשמור את השבוע הזה כתפריט קבוע</h3>
            {weekEmpty ? (
              <p className="mt-0.5 text-sm text-[#3F2F2D]/65">בשבוע הזה עדיין לא כתוב תפריט, אז אין מה לשמור.</p>
            ) : (
              <>
                <p className="mt-0.5 text-sm text-[#3F2F2D]/65">התפריט של <span dir="ltr">{weekRange}</span> יישמר כמו שהוא, ואפשר יהיה לשכפל ממנו תמיד.</p>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <input className={inputCls + " max-w-[220px]"} value={name} maxLength={40} placeholder={nextName} aria-label="שם לתפריט הקבוע החדש"
                    onChange={e => setName(e.target.value)} disabled={full} />
                  <button type="button" disabled={busy || full} onClick={() => { onSaveNew(name); setName(""); }}
                    className="rounded-xl bg-[#5A826F] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#5A826F]/90 disabled:opacity-60">
                    שמירה כתפריט קבוע חדש
                  </button>
                </div>
                {full && <p className="mt-1 text-sm text-[#3F2F2D]/65">כבר שמורים {TEMPLATE_SLOTS} תפריטים קבועים. אפשר לשמור במקום אחד מהם.</p>}
                {list.length > 0 && (
                  <>
                    <p className="mt-3 text-sm font-semibold text-[#3F2F2D]/75">או במקום תפריט קבוע שכבר קיים:</p>
                    <ul className="mt-1.5 flex flex-wrap gap-2" aria-label="תפריטים קבועים להחלפה">
                      {list.map(t => (
                        <li key={t.slot}>
                          <button type="button" className={chip + " font-bold"} disabled={busy} onClick={() => setAsk({ kind: "replace", slot: t.slot })}>{t.name}</button>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
                {ask?.kind === "replace" && asked && (
                  <p className="mt-3 flex flex-wrap items-center gap-2 rounded-xl bg-[#FDF0CC] px-3 py-2 text-sm font-semibold" role="alert">
                    {`מה שכתוב ב״${asked.name}״ יוחלף בתפריט של השבוע הזה. להמשיך?`}
                    <button type="button" className="rounded-xl bg-[#5A826F] px-3 py-2 text-white disabled:opacity-60" disabled={busy}
                      onClick={() => { const s = ask.slot; setAsk(null); onReplace(s); }}>כן, להחליף</button>
                    <button type="button" className={btnGhost + " !py-2"} onClick={() => setAsk(null)}>לא</button>
                  </p>
                )}
              </>
            )}
          </div>
        </div>
      )}

      <div className="mt-4">
        <button type="button" className={btnGhost} onClick={onClose}>סגירה</button>
      </div>
    </section>
  );
}
