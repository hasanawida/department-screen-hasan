// הקישור הקצר להורדת האפליקציה לטלוויזיה: מקלידים אותו באפליקציה Downloader בטלוויזיה,
// והוא מוביל לגרסה האחרונה שנבנתה (GitHub Releases).

import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const LATEST_APK = "https://github.com/hasanawida/department-screen-hasan/releases/latest/download/eshkolot-tv.apk";

export function GET() {
  return NextResponse.redirect(LATEST_APK, { status: 302, headers: { "cache-control": "no-store" } });
}
