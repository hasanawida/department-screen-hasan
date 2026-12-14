/** @type {import('next').NextConfig} */
const nextConfig = {
  images: {
    unoptimized: true,
  },
  async headers() {
    return [
      {
        source: '/display/:path*',
        headers: [
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
          { key: 'Cache-Control', value: 'no-store' },
        ],
      },
      // מסכים ועמודי צוות — תמיד הנתונים העדכניים, בלי מטמון
      ...['/orientation/:path*', '/physio', '/staff/:path*', '/view/:path*'].map(source => ({
        source,
        headers: [{ key: 'Cache-Control', value: 'no-store' }],
      })),
      // תמונות הפעילויות, המנות והארוחות: הטלוויזיה שומרת אותן אצלה ליום שלם.
      // בלי זה היא בודקת מול השרת כל תמונה בכל החלפת תצוגה (מאות אלפי בקשות ביום מכל המסכים),
      // וכשהרשת נופלת לרגע — התמונות נעלמות מהלוח.
      {
        source: '/:folder(activities|dishes|meals)/:file*',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=86400, stale-while-revalidate=604800' }],
      },
      // ה-service worker של המסכים: תמיד הגרסה העדכנית
      {
        source: '/sw.js',
        headers: [{ key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' }],
      },
      // אבטחה: הדפדפן לא "מנחש" סוג של קובץ
      {
        source: '/:path*',
        headers: [{ key: 'X-Content-Type-Options', value: 'nosniff' }],
      },
      // עמודי הניהול ועמודי הצוות לא נפתחים בתוך מסגרת של אתר אחר (הגנה מהטעיית לחיצות)
      ...['/admin/:path*', '/auth/:path*', '/staff/:path*', '/view/:path*', '/settings/:path*'].map(source => ({
        source,
        headers: [{ key: 'X-Frame-Options', value: 'SAMEORIGIN' }],
      })),
      // עמודים שהכתובת שלהם היא קישור אישי: הכתובת לא נשלחת לאתרים אחרים (תמונות, חדשות, מזג אוויר)
      ...['/staff/:path*', '/view/:path*', '/settings/:path*', '/orientation/:path*'].map(source => ({
        source,
        headers: [{ key: 'Referrer-Policy', value: 'no-referrer' }],
      })),
    ]
  },
}

export default nextConfig
