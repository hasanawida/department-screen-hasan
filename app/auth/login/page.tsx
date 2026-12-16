'use client'

import { useState, Suspense } from 'react'
import { useSearchParams } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'

// דף הכניסה של אוטריקס — אחד לכל בתי האבות. אחרי הכניסה כל אחד מגיע למערכת של הבית שלו
// (המסד יודע לאיזה בית שייך כל מנהל), עם השם והלוגו של הבית.
const INK = '#0C3E4F'
const inputCls =
  'h-12 w-full rounded-xl border border-[#0C3E4F]/15 bg-white px-4 text-base text-[#0C3E4F] outline-none placeholder:text-[#0C3E4F]/40 focus:border-[#2BB3A3] focus:ring-2 focus:ring-[#2BB3A3]/25'

function hebrewError(message: string) {
  if (/invalid login credentials/i.test(message)) return 'האימייל או הסיסמה לא נכונים.'
  if (/email not confirmed/i.test(message)) return 'צריך לאשר את כתובת האימייל לפני ההתחברות.'
  if (/fetch|network/i.test(message)) return 'אין חיבור לשרת. בודקים את האינטרנט ומנסים שוב.'
  if (/rate limit|too many/i.test(message)) return 'יותר מדי ניסיונות כניסה. מחכים כמה דקות ומנסים שוב.'
  // שירות ההתחברות החזיר דף שגיאה במקום תשובה (תקלה רגעית אצל Supabase)
  if (/json|unexpected token|unavailable|gateway|timeout/i.test(message)) return 'שירות ההתחברות לא זמין כרגע. מנסים שוב בעוד דקה.'
  return message
}

/**
 * לאן חוזרים אחרי הכניסה: רק לעמוד בתוך המערכת, אף פעם לא לאתר אחר.
 * הבדיקה נעשית עם מפענח הכתובות של הדפדפן עצמו — בדיקה של התווים בלבד אפשר לעקוף
 * (למשל ‎/%09/evil.com‎: הדפדפן מוחק את הטאב, והכתובת הופכת ל-‎//evil.com‎ = אתר אחר).
 */
function safeRedirect(back: string): string {
  const base = 'https://app.invalid'
  try {
    const target = new URL(back, base)
    if (back.startsWith('/') && target.origin === base) return target.pathname + target.search + target.hash
  } catch {
    // כתובת לא תקינה → לניהול
  }
  return '/admin'
}

function LoginForm() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const searchParams = useSearchParams()
  // בלי עמוד לחזור אליו: לניהול (והבעלים של המערכת — לרשימת בתי האבות, ראו app/admin/page)
  const back = searchParams.get('redirectTo')
  const redirectTo = back ? safeRedirect(back) : '/admin?from=login'
  const notAllowed = searchParams.get('error') === 'not_allowed'

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    const supabase = createClient()
    setIsLoading(true)
    setError(null)
    try {
      const { error } = await supabase.auth.signInWithPassword({ email, password })
      if (error) throw error
      // טעינה מלאה של הדף (ולא מעבר בתוך האפליקציה): כך לא נשאר כלום מהמשתמש הקודם —
      // לא התפריט שלו, לא ההרשאות שלו ולא עמודים שהדפדפן שמר
      window.location.assign(redirectTo)
    } catch (err: unknown) {
      setError(err instanceof Error ? hebrewError(err.message) : 'ההתחברות לא הצליחה')
      setIsLoading(false)
    }
  }

  return (
    <div className="grid min-h-svh w-full bg-[#F3F7F7] md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]" style={{ color: INK }} dir="rtl">
      {/* טופס */}
      <div className="flex items-center justify-center px-6 py-10">
        <div className="w-full max-w-sm">
          <div className="mb-10 flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/ottrix-mark.png" alt="" width={52} height={52} className="h-[52px] w-[52px] rounded-2xl shadow-sm" />
            <div className="leading-tight">
              <div className="text-2xl font-extrabold tracking-tight">אוטריקס</div>
              <div className="text-sm font-semibold text-[#2BB3A3]">מסכים לבתי אבות</div>
            </div>
          </div>
          <h1 className="text-3xl font-extrabold tracking-tight">כניסה למערכת</h1>
          <p className="mt-2 text-[15px] text-[#0C3E4F]/65">לוחות הפעילות, התפריט והמסכים של בית האבות שלכם.</p>

          <form onSubmit={handleLogin} className="mt-8 flex flex-col gap-5">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="email" className="text-sm font-semibold text-[#1E8C80]">אימייל</label>
              <input id="email" type="email" dir="ltr" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} required className={inputCls + ' text-left'} />
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="password" className="text-sm font-semibold text-[#1E8C80]">סיסמה</label>
              <input id="password" type="password" dir="ltr" autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} required className={inputCls + ' text-left'} />
            </div>
            {(error || notAllowed) && (
              <p role="alert" className="rounded-xl bg-[#FDE8E1] px-4 py-3 text-[15px] text-[#7a2e22]">
                {error ?? 'החשבון הזה לא מורשה לניהול. פונים למנהל של בית האבות כדי לקבל הרשאה.'}
              </p>
            )}
            <button type="submit" disabled={isLoading}
              className="mt-1 h-12 w-full rounded-xl bg-[#0C3E4F] text-base font-semibold text-white hover:bg-[#0C3E4F]/90 disabled:opacity-60">
              {isLoading ? 'נכנסים…' : 'כניסה'}
            </button>
          </form>
          <p className="mt-6 text-sm leading-relaxed text-[#0C3E4F]/55">
            כל אחד נכנס עם המייל שלו, ומגיע ישר למערכת של בית האבות שלו.
          </p>
        </div>
      </div>

      {/* צד מותג: אוטריקס */}
      <div className="relative hidden overflow-hidden md:block" aria-hidden="true"
        style={{ background: 'radial-gradient(ellipse at 50% 50%, #0E4354 0%, #0A3746 50%, #062D3A 100%)' }}>
        <div className="absolute inset-0 flex items-center justify-center px-[8%]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/ottrix-tv.webp" alt="" className="w-full max-w-[760px]" />
        </div>
        <p className="absolute bottom-10 right-10 left-10 text-2xl font-bold leading-snug text-white/90">
          מה שקורה היום בבית האבות,<br />על המסך, בגדול וברור.
        </p>
      </div>
    </div>
  )
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  )
}
