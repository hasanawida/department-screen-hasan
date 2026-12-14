"use client"

// בחירת ההרשאות של מנהל: גישה מלאה, או חלקים נבחרים במערכת — ואפשר גם רק מחלקות נבחרות
import { SECTIONS, SECTION_GROUPS, type AdminAccess, type SectionKey } from "@/lib/admin-access"

type Dept = { id: string; name: string }

const PER_DEPT = SECTIONS.filter(s => s.perDept).map(s => s.label)
const SHARED = SECTIONS.filter(s => !s.perDept).map(s => s.label)

function Chip({ on, label, onToggle }: { on: boolean; label: string; onToggle: () => void }) {
  return (
    <label className={"inline-flex cursor-pointer select-none items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm transition-colors " +
      (on ? "border-[#5A826F] bg-[#E3ECE7] font-semibold text-[#375044]" : "border-[#3F2F2D]/15 bg-white hover:bg-[#F6F2EE]")}>
      <input type="checkbox" checked={on} onChange={onToggle} aria-label={label} className="h-4 w-4 accent-[#5A826F]" />
      {label}
    </label>
  )
}

function Segmented({ label, value, options, onChange }: { label: string; value: string; options: [string, string][]; onChange: (v: string) => void }) {
  return (
    <div role="radiogroup" aria-label={label} className="grid grid-cols-2 gap-1 rounded-xl bg-[#F6F2EE] p-1 text-sm font-semibold">
      {options.map(([v, text]) => (
        <button key={v} type="button" role="radio" aria-checked={value === v} onClick={() => onChange(v)}
          className={"rounded-lg px-3 py-2 " + (value === v ? "bg-white shadow-sm" : "text-[#3F2F2D]/60 hover:text-[#3F2F2D]")}>
          {text}
        </button>
      ))}
    </div>
  )
}

export function AccessEditor({ value, onChange, departments }: { value: AdminAccess; onChange: (a: AdminAccess) => void; departments: Dept[] }) {
  const toggleSection = (key: SectionKey) => {
    const sections = value.sections.includes(key) ? value.sections.filter(k => k !== key) : [...value.sections, key]
    onChange({ ...value, full: false, sections })
  }
  const toggleDept = (id: string) => {
    const cur = value.departments ?? []
    onChange({ ...value, full: false, departments: cur.includes(id) ? cur.filter(d => d !== id) : [...cur, id] })
  }
  const allPicked = value.sections.length === SECTIONS.length

  return (
    <div className="space-y-3">
      <Segmented
        label="רמת הגישה"
        value={value.full ? "full" : "part"}
        options={[["full", "גישה מלאה"], ["part", "רק חלקים נבחרים"]]}
        onChange={v => onChange(v === "full" ? { full: true, sections: SECTIONS.map(s => s.key), departments: null } : { full: false, sections: [], departments: null })}
      />

      {value.full ? (
        <p className="text-sm text-[#3F2F2D]/65">כל המערכת, כולל ניהול המנהלים ומחיקת מחלקות.</p>
      ) : (
        <div className="space-y-3 rounded-xl border border-[#3F2F2D]/10 p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-bold">מה מותר</span>
            <button type="button" onClick={() => onChange({ ...value, sections: allPicked ? [] : SECTIONS.map(s => s.key) })}
              className="text-sm font-semibold text-[#5A826F] hover:underline">
              {allPicked ? "ניקוי הבחירה" : "סימון של הכל"}
            </button>
          </div>
          {SECTION_GROUPS.map(group => (
            <fieldset key={group}>
              <legend className="mb-1.5 text-[13px] font-semibold text-[#5A826F]">{group}</legend>
              <div className="flex flex-wrap gap-1.5">
                {SECTIONS.filter(s => s.group === group).map(s => (
                  <Chip key={s.key} on={value.sections.includes(s.key)} label={s.label} onToggle={() => toggleSection(s.key)} />
                ))}
              </div>
              {group === "תוכן" && (
                <p className="mt-1.5 text-xs text-[#3F2F2D]/60">״אייקונים ותמונות״ — כל העמוד. ״תמונות המנות״ — רק התמונות של התפריט (למשל לדיאטנית).</p>
              )}
            </fieldset>
          ))}
          {!value.sections.length && <p className="text-sm font-medium text-[#9e4f4f]">עוד לא נבחר אף חלק — המנהל יראה רק את לוח הבקרה.</p>}

          <fieldset className="border-t border-[#3F2F2D]/10 pt-3">
            <legend className="mb-1.5 text-sm font-bold">מחלקות</legend>
            <Segmented
              label="מחלקות"
              value={value.departments === null ? "all" : "some"}
              options={[["all", "כל המחלקות"], ["some", "רק מחלקות נבחרות"]]}
              onChange={v => onChange({ ...value, departments: v === "all" ? null : [] })}
            />
            {value.departments !== null && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {departments.map(d => (
                  <Chip key={d.id} on={value.departments!.includes(d.id)} label={d.name} onToggle={() => toggleDept(d.id)} />
                ))}
                {!departments.length && <span className="text-sm text-[#3F2F2D]/60">אין מחלקות</span>}
              </div>
            )}
            <p className="mt-2 text-xs leading-relaxed text-[#3F2F2D]/60">
              ההגבלה למחלקות חלה על: {PER_DEPT.join(", ")}. {SHARED.join(", ")} — משותפים לכל הבית.
            </p>
          </fieldset>
        </div>
      )}
    </div>
  )
}
