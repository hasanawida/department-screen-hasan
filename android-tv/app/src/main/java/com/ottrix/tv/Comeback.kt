package com.ottrix.tv

import android.app.ActivityOptions
import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build

/**
 * חזרה ללוח: אם יצאו מהאפליקציה (כפתור "בית" בשלט, או אפליקציה אחרת נפתחה) — היא חוזרת לבד.
 * משתמשים בהתראה של המערכת (AlarmManager), כי אנדרואיד מקפיא אפליקציה שברקע ושעון רגיל לא ירוץ.
 * כמו הפתיחה כשהמכשיר עולה — עובד רק עם אישור "הצגה מעל אפליקציות אחרות".
 */
object Comeback {
    private const val REQUEST = 11

    private fun pending(ctx: Context): PendingIntent {
        val open = Intent(ctx, MainActivity::class.java)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_REORDER_TO_FRONT)
            .putExtra(MainActivity.EXTRA_COMEBACK, true)
        val flags = PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        return if (Build.VERSION.SDK_INT >= 34) {
            val options = ActivityOptions.makeBasic()
                .setPendingIntentCreatorBackgroundActivityStartMode(ActivityOptions.MODE_BACKGROUND_ACTIVITY_START_ALLOWED)
            PendingIntent.getActivity(ctx, REQUEST, open, flags, options.toBundle())
        } else {
            PendingIntent.getActivity(ctx, REQUEST, open, flags)
        }
    }

    /** לחזור ללוח בעוד delayMs (בחלון של עד חצי דקה — בלי הרשאה לשעון מדויק) */
    fun schedule(ctx: Context, delayMs: Long) {
        val am = ctx.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        am.setWindow(AlarmManager.RTC, System.currentTimeMillis() + delayMs, 30_000, pending(ctx))
    }

    fun cancel(ctx: Context) {
        val am = ctx.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        am.cancel(pending(ctx))
    }
}
