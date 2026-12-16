import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { FULL_ACCESS, canOpen, deptCodeInUrl, parseAccess, ruleForPath, type AdminAccess } from '@/lib/admin-access'

/** מנהלים שמוגדרים בשרת (משתנה הסביבה ADMIN_EMAILS, מופרדים בפסיקים) */
export function envAdminEmails(): string[] {
  return (process.env.ADMIN_EMAILS || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)
}

export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
          supabaseResponse = NextResponse.next({ request })
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          )
        },
      },
    }
  )

  const { data: { user } } = await supabase.auth.getUser()

  const pathname = request.nextUrl.pathname
  const isAuthPage = pathname.startsWith('/auth')
  const isAdminPage = pathname.startsWith('/admin')
  const isAdminApi = pathname.startsWith('/api/admins')

  // הפניה שלא מאבדת את עוגיות ההתחברות שהתעדכנו (או נמחקו) בבקשה הזו
  const redirectTo = (path: string, params: Record<string, string> = {}) => {
    const url = request.nextUrl.clone()
    url.pathname = path
    url.search = ''
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v)
    const res = NextResponse.redirect(url)
    supabaseResponse.cookies.getAll().forEach((c) => res.cookies.set(c))
    return res
  }

  // מי מורשה לניהול: מי שמופיע ב-ADMIN_EMAILS בשרת, או מי שרשום בטבלת admins.
  // רק כשעוד לא הוגדר אף מנהל (אין ADMIN_EMAILS והטבלה ריקה) כל משתמש מחובר נכנס,
  // כדי שאפשר יהיה להגדיר את המנהל הראשון. מרגע שהוגדר מנהל אחד — הכניסה נעולה לכל השאר.
  let isAllowedUser = false
  // הבעלים של המערכת (ADMIN_EMAILS): מכאן נכנסים לכל בתי האבות
  const isOwner = !!user?.email && envAdminEmails().includes(user.email.toLowerCase())
  // הבדיקה מול המסד נכשלה (תקלה רגעית) — אז לא יודעים, ולא מנתקים בגלל זה מנהל אמיתי
  let lookupFailed = false
  // מה מותר למנהל הזה: גישה מלאה, או רק חלקים / מחלקות שנבחרו לו בעמוד "מנהלי מערכת"
  let access: AdminAccess = FULL_ACCESS
  if (user?.email && (isAdminPage || isAdminApi || isAuthPage)) {
    const emailLc = user.email.toLowerCase()
    const envAdmins = envAdminEmails()

    if (envAdmins.includes(emailLc)) {
      isAllowedUser = true
    } else {
      const { data: adminRow, error: adminError } = await supabase
        .from('admins')
        .select('email')
        .eq('email', emailLc)
        .maybeSingle()

      if (adminError) {
        lookupFailed = true
      } else if (adminRow) {
        isAllowedUser = true
        access = parseAccess(user.app_metadata?.admin_access)
      } else if (envAdmins.length === 0) {
        // האם הוגדר מנהל כלשהו, בכל בתי האבות (הרשימה עצמה גלויה רק בתוך הבית של המנהל)
        const { data: anyAdmin, error } = await supabase.rpc('any_admin')
        if (error) lookupFailed = true
        else if (anyAdmin !== true) isAllowedUser = true
      }
    }
  }

  // המסד לא ענה (למשל בזמן תחזוקה של Supabase): דף "נסו שוב" שמתרענן לבד — בלי לנתק את המנהל
  // (פעם תקלה כזו נראתה כמו "אין הרשאה", והמנהל נותק מכל המכשירים)
  if (user && lookupFailed && (isAdminPage || isAdminApi)) {
    if (isAdminApi) {
      return NextResponse.json({ error: 'המערכת לא זמינה כרגע. מנסים שוב בעוד דקה.' }, { status: 503, headers: { 'retry-after': '30' } })
    }
    return new NextResponse(
      '<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">' +
      '<meta http-equiv="refresh" content="30"><title>המערכת לא זמינה כרגע</title></head>' +
      '<body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#F6F2EE;color:#3F2F2D;font-family:system-ui,sans-serif;font-size:20px;text-align:center;padding:24px">' +
      '<div>המערכת לא זמינה לרגע (תקלה זמנית בשרת הנתונים).<br>הדף ינסה שוב לבד בעוד חצי דקה.</div></body></html>',
      { status: 503, headers: { 'content-type': 'text/html; charset=utf-8', 'retry-after': '30', 'cache-control': 'no-store' } },
    )
  }

  // לא מחובר ומנסה להיכנס לניהול → כניסה
  if (!user && isAdminPage) {
    const back = pathname + request.nextUrl.search
    return redirectTo('/auth/login', back === '/admin' ? {} : { redirectTo: back })
  }

  // מחובר אבל לא מנהל → יציאה וחזרה לעמוד הכניסה
  if (user && isAdminPage && !isAllowedUser) {
    await supabase.auth.signOut()
    return redirectTo('/auth/login', { error: 'not_allowed' })
  }

  // ניהול המנהלים — רק למנהל מאושר עם גישה מלאה
  if (isAdminApi && (!isAllowedUser || !access.full)) {
    return new NextResponse(JSON.stringify({ error: isAllowedUser ? 'רק מנהל עם גישה מלאה מנהל את המנהלים' : 'Unauthorized' }), {
      status: isAllowedUser ? 403 : 401, headers: { 'Content-Type': 'application/json' },
    })
  }

  // מנהל עם גישה חלקית: רק לחלקים שנבחרו לו, ורק למחלקות שלו
  if (user && isAdminPage && !access.full) {
    if (!canOpen(access, pathname)) return redirectTo('/admin', { denied: '1' })
    const code = deptCodeInUrl(pathname, request.nextUrl.searchParams)
    const rule = ruleForPath(pathname)
    if (code && access.departments && rule.kind === 'section') {
      const { data: dept } = await supabase.from('departments').select('id').eq('code', code).maybeSingle()
      if (dept && !access.departments.includes(dept.id)) return redirectTo(rule.section.href)
    }
  }

  // מנהל מחובר שנכנס לעמוד הכניסה → ישר לניהול (לעמוד שממנו הגיע, אם יש)
  if (user && isAuthPage && isAllowedUser) {
    const back = request.nextUrl.searchParams.get('redirectTo') || ''
    if (back.startsWith('/admin')) {
      const target = new URL(back, request.nextUrl.origin)
      if (target.origin === request.nextUrl.origin) {
        const res = NextResponse.redirect(target)
        supabaseResponse.cookies.getAll().forEach((c) => res.cookies.set(c))
        return res
      }
    }
    return redirectTo(isOwner ? '/admin/homes' : '/admin')
  }

  return supabaseResponse
}
