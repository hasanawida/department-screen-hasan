# לוח הפעילות של אשכולות

מערכת המסכים של המחלקות: לוח פעילויות שבועי, "היום", תפריט, פיזיותרפיה, מסכי התמצאות, נוכחות ודוחות.

Next.js 16 (App Router) · React 19 · Supabase (Postgres, Auth, Storage, Realtime) · Vercel.

## כתובות

| כתובת | מה זה | מי נכנס |
|---|---|---|
| `/display/<קוד מחלקה>` | מסך המחלקה בטלוויזיה | בלי התחברות |
| `/o/<קוד מחלקה>` ← `/orientation/<token>` | מסך התמצאות | בלי התחברות |
| `/physio` (או `/physio?dept=<קוד>`) | מסך חדר הפיזיותרפיה | בלי התחברות |
| `/view/<token>` | העמוד האישי של מפעיל/ה — סימון נוכחות | קישור אישי |
| `/staff/<token>` | הדיאטנית (תפריט) / צוות הפיזיותרפיה (זימונים) | קישור אישי |
| `/settings/<token>` | הגדרות מסך ההתמצאות של מחלקה | קישור אישי |
| `/admin` | ניהול | התחברות (מנהלים בלבד) |

## מבנה

```
app/                 עמודים (admin, display, orientation, o, physio, view, staff, settings, auth, api/admins, api/health)
components/admin/    עמודי הניהול (עורך הלוח, יומן, דיירים, מפעילים, דוחות, אייקונים…)
components/display/  מסך המחלקה (לוח שבועי, טבלה, היום, תפריט, פיזיותרפיה)
components/orientation/  מסך ההתמצאות והלוגו
components/staff/    עורך התפריט ועורך הפיזיותרפיה (משמשים גם בניהול)
components/view/     העמוד של המפעיל/ה
lib/                 לוגיקה משותפת: שבועות ותאריכים (week.ts), לוח עברי וזמני שבת, דוחות, אייקונים ומנות
public/sw.js         דף המתנה למסכים כשאין רשת (ראו "מסכים שנשארים דולקים")
scripts/             עדכוני מסד הנתונים (לפי מספר), ו-schema-snapshot.sql — המבנה כפי שהוא בפרודקשן
```

## מסכים שנשארים דולקים

הטלוויזיות עובדות 24/7 בלי שמישהו עומד לידן, ולכן מסך לא אמור להיתקע על דף שגיאה:

- לפני כל רענון או טעינה מחדש המסך בודק ב-`/api/health` שהשרת והמסד זמינים. אם לא — הלוח שכבר מוצג
  נשאר, והוא מנסה שוב כל דקה (`lib/screen-recovery.ts`).
- תקלה בטעינת הנתונים מציגה שעון ותאריך ("המסך יתעדכן מעצמו בעוד רגע") וחוזרת לבד
  (`components/display/screen-recovering.tsx`, קובצי `error.tsx` / `not-found.tsx` של המסכים).
- כשאין רשת בדיוק בזמן טעינת הדף (למשל אחרי הפסקת חשמל), `public/sw.js` מציג את אותו דף המתנה
  במקום דף השגיאה של הדפדפן, ומנסה שוב כל 20 שניות.
- תמונות הפעילויות והמנות נשמרות בטלוויזיה ליום שלם (`next.config.mjs`), כך שהן לא נעלמות בנפילת רשת קצרה.

## הפעלה מקומית

```bash
npm install
cp .env.local.example .env.local   # ולמלא את הערכים
npm run dev
```

## משתני סביבה (Vercel ← Settings ← Environment Variables)

| משתנה | חובה | למה |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | כן | כתובת הפרויקט ב-Supabase |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | כן | המפתח הציבורי |
| `SUPABASE_SERVICE_ROLE_KEY` | כן | הוספה והסרה של מנהלים בעמוד "מנהלי מערכת" (נשאר בשרת בלבד) |
| `ADMIN_EMAILS` | מומלץ | אימיילים של מנהלים ראשיים, מופרדים בפסיקים |
| `ANTHROPIC_API_KEY` | לא | תרגום שם המחלקה לערבית, רוסית ואנגלית במסך ההתמצאות (בלעדיו השם מוצג בעברית) |

מי נכנס לניהול: מי שמופיע ב-`ADMIN_EMAILS` או בטבלת `admins`. ב-Supabase צריך לכבות
הרשמה חופשית (Authentication ← Sign In / Providers ← Allow new users to sign up).

## פריסה

כל דחיפה ל-`main` ב-GitHub נפרסת ל-Vercel — כל עוד החיבור בין השניים תקין (Vercel ← Settings ← Git;
אם כתוב שם "Project Link not found" לוחצים Reconnect). כשדחיפה לא נפרסת לבד, פורסים ידנית:
Vercel ← Deployments ← התפריט "..." ← Create Deployment ← `main`.

שינויים במסד הנתונים מריצים ב-Supabase ← SQL Editor
(הקבצים בתיקיית `scripts/`, לפי הסדר; בראש כל קובץ כתוב מה הוא עושה ומתי להריץ אותו).

לפני דחיפה: `npm run typecheck` ו-`npm run build`.
