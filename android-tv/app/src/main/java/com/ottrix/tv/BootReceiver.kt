package com.ottrix.tv

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/**
 * המכשיר עלה (או שהאפליקציה עודכנה) — פותחים את המסך.
 * מאנדרואיד 10 זה עובד רק אם אושר "הצגה מעל אפליקציות אחרות" (הניהול מציג אזהרה אם לא).
 */
class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val open = Intent(context, MainActivity::class.java)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            .putExtra(MainActivity.EXTRA_FROM_BOOT, intent.action ?: "boot")
        try {
            context.startActivity(open)
        } catch (_: Throwable) {
            // בלי אישור — האפליקציה תיפתח כשמישהו יפתח אותה
        }
    }
}
