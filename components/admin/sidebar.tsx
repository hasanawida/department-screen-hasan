"use client"

import Link from "next/link"
import { useEffect, useState } from "react"
import { usePathname } from "next/navigation"
import { createClient } from "@/lib/supabase/client"
import {
  Activity, Building2, CalendarDays, CalendarRange, ClipboardCheck, ClipboardList, Compass, GraduationCap, HeartPulse, Hotel, LayoutDashboard,
  Images, KeyRound, LogOut, Menu, Monitor, ShieldCheck, Sparkles, UserRound, Users, UtensilsCrossed, X,
} from "lucide-react"
import { HomeLogo } from "@/components/brand/home-brand"
import { cn } from "@/lib/utils"
import { FULL_ACCESS, canOpen, canSection, type AdminAccess } from "@/lib/admin-access"
import type { HomeBrand } from "@/lib/homes"

type Item = { href: string; label: string; icon: React.ComponentType<{ className?: string }> }

const GROUPS: { title?: string; items: Item[] }[] = [
  { items: [{ href: "/admin", label: "לוח בקרה", icon: LayoutDashboard }] },
  {
    title: "מסכים",
    items: [
      { href: "/admin/weekly", label: "לוח שבועי", icon: CalendarDays },
      { href: "/admin/calendar", label: "יומן", icon: CalendarRange },
      { href: "/admin/display", label: "מסכי מחלקות", icon: Monitor },
      { href: "/admin/orientation", label: "מסכי התמצאות", icon: Compass },
      { href: "/admin/menu", label: "תפריט שבועי", icon: UtensilsCrossed },
      { href: "/admin/physio", label: "פיזיותרפיה", icon: HeartPulse },
    ],
  },
  {
    title: "תוכן",
    items: [
      { href: "/admin/topics", label: "תוכנית נושאים", icon: Sparkles },
      { href: "/admin/icons", label: "אייקונים ותמונות", icon: Images },
    ],
  },
  {
    title: "אנשים ומחלקות",
    items: [
      { href: "/admin/departments", label: "מחלקות", icon: Building2 },
      { href: "/admin/residents", label: "דיירים", icon: UserRound },
      { href: "/admin/instructors", label: "מפעילים", icon: Users },
      { href: "/admin/occupation", label: "מדריכות תעסוקה", icon: GraduationCap },
      { href: "/admin/users", label: "מנהלי מערכת", icon: ShieldCheck },
    ],
  },
  {
    title: "נוכחות",
    items: [
      { href: "/admin/reports/occupation", label: "נוכחות תעסוקה", icon: ClipboardList },
      { href: "/admin/reports/instructors", label: "נוכחות מפעילים", icon: ClipboardCheck },
      { href: "/admin/reports/physio", label: "נוכחות פיזיותרפיה", icon: Activity },
    ],
  },
]

/** הבעלים של המערכת: כל בתי האבות (בראש התפריט) */
const OWNER_GROUP: { title?: string; items: Item[] } = {
  title: "אוטריקס",
  items: [{ href: "/admin/homes", label: "כל בתי האבות", icon: Hotel }],
}

/** הסמל והשם של אוטריקס — בעמוד בתי האבות, שמעל כל הבתים */
function OttrixBrand({ small = false }: { small?: boolean }) {
  return (
    <span className="flex items-center gap-2.5">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/brand/ottrix-mark.png" alt="" className={(small ? "h-8 w-8" : "h-10 w-10") + " rounded-xl"} />
      <span className={(small ? "text-lg" : "text-xl") + " font-extrabold tracking-tight text-[#0C3E4F]"}>אוטריקס</span>
    </span>
  )
}

export function AdminSidebar({ userEmail, access = FULL_ACCESS, home = null, homes = null }: {
  userEmail: string
  access?: AdminAccess
  /** בית האבות של המנהל */
  home?: HomeBrand | null
  /** לבעלים של המערכת — כל בתי האבות (לאחרים: null) */
  homes?: HomeBrand[] | null
}) {
  const pathname = usePathname()
  const [open, setOpen] = useState(false)
  const [switching, setSwitching] = useState(false)
  const [switchError, setSwitchError] = useState("")

  // מעבר לבית אחר (רק לבעלים): נשמר בשרת, וכל הניהול נטען מחדש עם הנתונים של הבית שנבחר
  const switchHome = async (id: string) => {
    if (!id || id === home?.id) return
    setSwitching(true)
    setSwitchError("")
    try {
      const res = await fetch("/api/homes/switch", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id }) })
      if (!res.ok) throw new Error(((await res.json().catch(() => null)) as { error?: string } | null)?.error || "המעבר לא הצליח")
      window.location.assign("/admin")
    } catch (e) {
      setSwitchError(e instanceof Error ? e.message : "המעבר לא הצליח")
      setSwitching(false)
    }
  }

  const homePicker = homes && homes.length > 1 ? (
    <div className="px-6 pb-2">
      <label className="sr-only" htmlFor="home-picker">בית האבות</label>
      <select id="home-picker" value={home?.id ?? ""} disabled={switching} onChange={e => switchHome(e.target.value)}
        className="h-9 w-full rounded-xl border border-[#3F2F2D]/15 bg-[#F6F2EE] px-2 text-sm font-semibold text-[#3F2F2D] focus:outline-none focus:ring-2 focus:ring-[#5A826F]/30">
        {!home && <option value="">בחירת בית אבות</option>}
        {homes.map(h => <option key={h.id} value={h.id}>{h.name}</option>)}
      </select>
      {switchError && <p role="alert" className="mt-1 text-xs text-[#9b2c2c]">{switchError}</p>}
    </div>
  ) : null

  useEffect(() => { setOpen(false) }, [pathname])

  const handleSignOut = async () => {
    // רק מהמכשיר הזה (ברירת המחדל של Supabase מנתקת את החשבון מכל המכשירים — גם מהטלפון)
    await createClient().auth.signOut({ scope: "local" })
    // טעינה מלאה של הדף: שום דבר מהמשתמש הקודם (התפריט, ההרשאות, עמודים שמורים בדפדפן) לא נשאר
    window.location.assign("/auth/login")
  }

  const isActive = (href: string) => pathname === href || (href !== "/admin" && pathname.startsWith(href + "/")) || (href !== "/admin" && pathname === href)

  // רק מה שמותר למנהל הזה (מנהל עם גישה חלקית לא רואה את שאר החלקים)
  const groups = GROUPS.map(g => ({
    ...g,
    items: g.items.filter(item => canOpen(access, item.href))
      // מי שמורשה רק לתמונות המנות רואה בעמוד האייקונים רק אותן
      .map(item => (item.href === "/admin/icons" && !canSection(access, "icons") ? { ...item, label: "תמונות המנות" } : item)),
  })).filter(g => g.items.length)
  // הבעלים: "כל בתי האבות" בראש התפריט. בעמוד בתי האבות עצמו — רק הוא (עוד לא נכנסו לבית)
  const platform = !!homes && (pathname === "/admin/homes" || pathname.startsWith("/admin/homes/"))
  if (platform) groups.splice(0, groups.length, { ...OWNER_GROUP, title: undefined })
  else if (homes) groups.unshift(OWNER_GROUP)

  const nav = (
    <nav className="flex-1 overflow-y-auto px-3 pb-4" aria-label="ניהול">
      {groups.map((g, gi) => (
        <div key={gi} className={gi ? "mt-4" : "mt-1"}>
          {g.title && <div className="mb-1.5 px-3 text-[13px] font-semibold text-[#5A826F]">{g.title}</div>}
          <ul className="space-y-0.5">
            {g.items.map(item => {
              const on = isActive(item.href)
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={on ? "page" : undefined}
                    className={cn(
                      "flex items-center gap-3 rounded-xl px-3 py-[7px] text-[15px] transition-colors",
                      on ? "bg-[#3F2F2D] font-semibold text-[#F6F2EE]" : "text-[#3F2F2D]/80 hover:bg-[#E3ECE7] hover:text-[#3F2F2D]",
                    )}
                  >
                    <item.icon className={cn("h-[18px] w-[18px] shrink-0", on ? "text-[#FAB822]" : "text-[#5A826F]")} />
                    {item.label}
                  </Link>
                </li>
              )
            })}
          </ul>
        </div>
      ))}
    </nav>
  )

  const footer = (
    <div className="flex items-center gap-2 border-t border-[#3F2F2D]/10 px-4 py-3">
      <div className="min-w-0 flex-1 truncate text-sm text-[#3F2F2D]/60" dir="ltr" title={userEmail}>{userEmail}</div>
      <Link href="/admin/account" title="שינוי סיסמה" aria-label="שינוי סיסמה"
        className="flex shrink-0 items-center rounded-xl border border-[#3F2F2D]/15 bg-white p-1.5 text-[#3F2F2D] hover:bg-[#F6F2EE]">
        <KeyRound className="h-4 w-4" />
      </Link>
      <button type="button" onClick={handleSignOut}
        className="flex shrink-0 items-center gap-1.5 rounded-xl border border-[#3F2F2D]/15 bg-white px-3 py-1.5 text-sm font-semibold text-[#3F2F2D] hover:bg-[#F6F2EE]">
        <LogOut className="h-4 w-4" />
        התנתקות
      </button>
    </div>
  )

  return (
    <>
      {/* טלפון / מסך צר */}
      <div className="sticky top-0 z-30 flex items-center justify-between border-b border-[#3F2F2D]/10 bg-white px-4 py-2.5 md:hidden print:hidden">
        {platform
          ? <Link href="/admin/homes" aria-label="כל בתי האבות"><OttrixBrand small /></Link>
          : <Link href="/admin" aria-label="לוח בקרה"><HomeLogo home={home} className="h-8 w-auto max-w-[180px]" /></Link>}
        <button type="button" aria-label="תפריט" aria-expanded={open} onClick={() => setOpen(true)} className="rounded-xl p-2 hover:bg-[#E3ECE7]">
          <Menu className="h-6 w-6" />
        </button>
      </div>
      {open && (
        <div className="fixed inset-0 z-40 md:hidden" role="dialog" aria-modal="true" aria-label="תפריט ניהול">
          <button type="button" aria-label="סגירה" className="absolute inset-0 bg-[#3F2F2D]/40" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 right-0 flex w-[280px] flex-col bg-white shadow-xl">
            <div className="flex items-center justify-between px-5 py-4">
              {platform ? <OttrixBrand small /> : <HomeLogo home={home} className="h-9 w-auto max-w-[180px]" />}
              <button type="button" aria-label="סגירה" onClick={() => setOpen(false)} className="rounded-xl p-2 hover:bg-[#E3ECE7]"><X className="h-5 w-5" /></button>
            </div>
            {!platform && homePicker}
            {nav}
            {footer}
          </aside>
        </div>
      )}

      {/* מחשב */}
      <aside className="sticky top-0 hidden h-screen w-[260px] shrink-0 flex-col border-l border-[#3F2F2D]/10 bg-white md:flex print:hidden">
        {platform ? (
          <Link href="/admin/homes" className="block px-6 pb-3 pt-5" aria-label="כל בתי האבות">
            <OttrixBrand />
            <div className="mt-1.5 text-sm font-semibold text-[#3F2F2D]/60">בתי האבות</div>
          </Link>
        ) : (
          <Link href="/admin" className="block px-6 pb-3 pt-5" aria-label="לוח בקרה">
            <HomeLogo home={home} className="h-10 w-auto max-w-[200px]" />
            <div className="mt-1.5 text-sm font-semibold text-[#3F2F2D]/60">ניהול המסכים</div>
          </Link>
        )}
        {!platform && homePicker}
        {nav}
        {footer}
      </aside>
    </>
  )
}
