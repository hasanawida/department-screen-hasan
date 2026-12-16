import type { Metadata } from 'next'
import { Analytics } from '@vercel/analytics/next'
import './globals.css'
// גופן הזהות (Rubik) לכל המערכת — עברית, ערבית, רוסית ואנגלית, בלי תלות ב-Google Fonts
import '@/components/orientation/orientation-fonts.css'

export const metadata: Metadata = {
  title: 'אוטריקס',
  description: 'ניהול המסכים של בית האבות',
  manifest: '/manifest.json',
  // מערכת פנימית: שום עמוד שלה לא אמור להופיע במנועי חיפוש
  robots: { index: false, follow: false },
  icons: {
    icon: [{ url: '/icon.png', type: 'image/png', sizes: '64x64' }, { url: '/icon.svg', type: 'image/svg+xml' }],
    apple: '/apple-icon.png',
  },
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="he" dir="rtl">
      <head>
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
        <meta name="theme-color" content="#0C3E4F" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-title" content="אוטריקס" />
      </head>
      <body suppressHydrationWarning={true} className="font-sans antialiased">
        {children}
        <Analytics />
      </body>
    </html>
  )
}
