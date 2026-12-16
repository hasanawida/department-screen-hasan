package com.ottrix.tv

import android.app.ActivityOptions
import android.app.AlarmManager
import android.app.Application
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Process
import android.util.Log
import kotlin.system.exitProcess

/**
 * האפליקציה כולה. כאן רק דבר אחד: אם האפליקציה קורסת — היא נפתחת מחדש לבד אחרי כמה שניות,
 * ובדיווח הבא לשרת מופיע אירוע "crash" עם הסיבה. אחרי 3 קריסות תוך שתי דקות מפסיקים לנסות
 * (כדי לא להיכנס ללולאה), והמסך יופיע בניהול כמסך שהפסיק לדווח.
 * (הפתיחה מחדש עובדת כמו הפתיחה כשהמכשיר עולה: צריך אישור "הצגה מעל אפליקציות אחרות".)
 */
class App : Application() {
    override fun onCreate() {
        super.onCreate()
        Thread.setDefaultUncaughtExceptionHandler { _, e ->
            try {
                Log.e("OttrixTV", "crash", e)
                rememberCrash(this, e)
                scheduleRestart(this)
            } catch (_: Throwable) {
            }
            Process.killProcess(Process.myPid())
            exitProcess(10)
        }
    }

    companion object {
        private const val PREFS = "ottrix_tv"
        private const val WINDOW_MS = 120_000L
        private const val MAX_STREAK = 3

        private fun rememberCrash(ctx: Context, e: Throwable) {
            val p = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            val now = System.currentTimeMillis()
            val streak = if (now - p.getLong("crash_at", 0) < WINDOW_MS) p.getInt("crash_streak", 0) + 1 else 1
            val what = (e.javaClass.simpleName + ": " + (e.message ?: "")).take(180)
            p.edit().putLong("crash_at", now).putInt("crash_streak", streak).putString("crash_info", what).commit()
        }

        private fun scheduleRestart(ctx: Context) {
            val p = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            if (p.getInt("crash_streak", 0) > MAX_STREAK) return
            val open = Intent(ctx, MainActivity::class.java)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK)
                .putExtra(MainActivity.EXTRA_FROM_CRASH, true)
            val flags = PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_CANCEL_CURRENT
            val pi = if (Build.VERSION.SDK_INT >= 34) {
                val options = ActivityOptions.makeBasic()
                    .setPendingIntentCreatorBackgroundActivityStartMode(ActivityOptions.MODE_BACKGROUND_ACTIVITY_START_ALLOWED)
                PendingIntent.getActivity(ctx, 7, open, flags, options.toBundle())
            } else {
                PendingIntent.getActivity(ctx, 7, open, flags)
            }
            val am = ctx.getSystemService(Context.ALARM_SERVICE) as AlarmManager
            am.setWindow(AlarmManager.RTC, System.currentTimeMillis() + 3_000, 10_000, pi)
        }

        /** הקריסה האחרונה (אם הייתה) — לדיווח הבא. נקרא פעם אחת ונמחק */
        fun takeCrashInfo(ctx: Context): String? {
            val p = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            val info = p.getString("crash_info", null) ?: return null
            p.edit().remove("crash_info").apply()
            return info
        }
    }
}
