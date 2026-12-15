"use client"

import Link from "next/link"
import { useEffect, useState } from "react"
import { usePathname } from "next/navigation"
import { createClient } from "@/lib/supabase/client"
import {
  Activity, Building2, CalendarDays, CalendarRange, ClipboardCheck, ClipboardList, Compass, GraduationCap, HeartPulse, LayoutDashboard,
  Images, KeyRound, LogOut, Menu, Monitor, ShieldCheck, Sparkles, UserRound, Users, UtensilsCrossed, X,
} from "lucide-react"
import { EshkolotLogo } from "@/components/orientation/eshkolot-logo"
import { cn } from "@/lib/utils"
import { FULL_ACCESS, canOpen, canSection, type AdminAccess } from "@/lib/admin-access"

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

export function AdminSidebar({ userEmail, access = FULL_ACCESS }: { userEmail: string; access?: AdminAccess }) {
  const pathname = usePathname()
  const [open, setOpen] = useState(false)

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
        <Link href="/admin" aria-label="לוח בקרה"><EshkolotLogo className="h-8 w-auto" /></Link>
        <button type="button" aria-label="תפריט" aria-expanded={open} onClick={() => setOpen(true)} className="rounded-xl p-2 hover:bg-[#E3ECE7]">
          <Menu className="h-6 w-6" />
        </button>
      </div>
      {open && (
        <div className="fixed inset-0 z-40 md:hidden" role="dialog" aria-modal="true" aria-label="תפריט ניהול">
          <button type="button" aria-label="סגירה" className="absolute inset-0 bg-[#3F2F2D]/40" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 right-0 flex w-[280px] flex-col bg-white shadow-xl">
            <div className="flex items-center justify-between px-5 py-4">
              <EshkolotLogo className="h-9 w-auto" />
              <button type="button" aria-label="סגירה" onClick={() => setOpen(false)} className="rounded-xl p-2 hover:bg-[#E3ECE7]"><X className="h-5 w-5" /></button>
            </div>
            {nav}
            {footer}
          </aside>
        </div>
      )}

      {/* מחשב */}
      <aside className="sticky top-0 hidden h-screen w-[260px] shrink-0 flex-col border-l border-[#3F2F2D]/10 bg-white md:flex print:hidden">
        <Link href="/admin" className="block px-6 pb-3 pt-5" aria-label="לוח בקרה">
          <EshkolotLogo className="h-10 w-auto" />
          <div className="mt-1.5 text-sm font-semibold text-[#3F2F2D]/60">ניהול המסכים</div>
        </Link>
        {nav}
        {footer}
      </aside>
    </>
  )
}
