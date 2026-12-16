package com.ottrix.tv

import android.app.ActivityManager
import android.app.UiModeManager
import android.content.Context
import android.content.res.Configuration
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.wifi.WifiManager
import android.os.Build
import android.os.PowerManager
import android.os.SystemClock
import android.provider.Settings
import android.util.DisplayMetrics
import android.view.WindowManager
import android.webkit.WebView
import org.json.JSONObject
import java.net.Inet4Address

/**
 * הדיווח על המכשיר: דגם, גרסאות, מסך, זיכרון, רשת, והגדרות השינה והכיבוי של המערכת.
 * זה מה שמאפשר להבין בניהול למה מסך נכבה (למשל: "המכשיר מוגדר להירדם אחרי 4 שעות").
 */
object Device {
    fun info(ctx: Context): JSONObject {
        val o = JSONObject()
        o.put("appVersion", BuildConfig.VERSION_NAME)
        o.put("versionCode", BuildConfig.VERSION_CODE)
        o.put("manufacturer", Build.MANUFACTURER)
        o.put("brand", Build.BRAND)
        o.put("model", Build.MODEL)
        o.put("device", Build.DEVICE)
        o.put("android", Build.VERSION.RELEASE)
        o.put("sdk", Build.VERSION.SDK_INT)
        if (Build.VERSION.SDK_INT >= 26) {
            try { WebView.getCurrentWebViewPackage()?.versionName?.let { o.put("webview", it) } } catch (_: Throwable) {}
        }

        val ui = ctx.getSystemService(Context.UI_MODE_SERVICE) as UiModeManager
        o.put("tv", ui.currentModeType == Configuration.UI_MODE_TYPE_TELEVISION)

        try {
            val wm = ctx.getSystemService(Context.WINDOW_SERVICE) as WindowManager
            val dm = DisplayMetrics()
            @Suppress("DEPRECATION")
            wm.defaultDisplay.getRealMetrics(dm)
            o.put("screenW", dm.widthPixels)
            o.put("screenH", dm.heightPixels)
            o.put("density", dm.density.toDouble())
            o.put("viewW", Math.round(dm.widthPixels / dm.density))
            o.put("viewH", Math.round(dm.heightPixels / dm.density))
        } catch (_: Throwable) {}

        val pm = ctx.getSystemService(Context.POWER_SERVICE) as PowerManager
        o.put("screenOn", pm.isInteractive)
        o.put("uptimeMin", SystemClock.elapsedRealtime() / 60_000)

        try {
            val am = ctx.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
            val mi = ActivityManager.MemoryInfo()
            am.getMemoryInfo(mi)
            o.put("memTotalMb", mi.totalMem / 1_048_576)
            o.put("memAvailMb", mi.availMem / 1_048_576)
            o.put("lowMemory", mi.lowMemory)
        } catch (_: Throwable) {}

        try {
            val cm = ctx.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
            val net = cm.activeNetwork
            val caps = net?.let { cm.getNetworkCapabilities(it) }
            val type = when {
                caps == null -> "none"
                caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET) -> "ethernet"
                caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) -> "wifi"
                else -> "other"
            }
            o.put("net", type)
            o.put("online", caps?.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED) == true)
            if (type == "wifi") {
                val wifi = ctx.applicationContext.getSystemService(Context.WIFI_SERVICE) as WifiManager
                @Suppress("DEPRECATION")
                val wi = wifi.connectionInfo
                if (wi != null) {
                    o.put("wifiRssi", wi.rssi)
                    o.put("wifiMbps", wi.linkSpeed)
                    o.put("wifiMhz", wi.frequency)
                }
            }
            val ip = net?.let { cm.getLinkProperties(it) }?.linkAddresses?.firstOrNull { it.address is Inet4Address }
            if (ip != null) o.put("ip", ip.address.hostAddress)
        } catch (_: Throwable) {}

        // הגדרות המערכת שקובעות מתי המסך נכבה (לא בכל מכשיר אפשר לקרוא את כולן)
        secureInt(ctx, "attentive_timeout")?.let { o.put("attentiveTimeoutMs", it) }
        secureInt(ctx, "sleep_timeout")?.let { o.put("sleepTimeoutMs", it) }
        secureInt(ctx, "screensaver_enabled")?.let { o.put("screensaver", it == 1) }
        try { o.put("screenOffTimeoutMs", Settings.System.getInt(ctx.contentResolver, Settings.System.SCREEN_OFF_TIMEOUT)) } catch (_: Throwable) {}
        try { o.put("stayOn", Settings.Global.getInt(ctx.contentResolver, Settings.Global.STAY_ON_WHILE_PLUGGED_IN)) } catch (_: Throwable) {}
        o.put("canAutoStart", canAutoStart(ctx))
        return o
    }

    /** האם האפליקציה יכולה להיפתח לבד כשהמכשיר עולה (מאנדרואיד 10 צריך אישור "הצגה מעל אפליקציות אחרות") */
    fun canAutoStart(ctx: Context): Boolean =
        Build.VERSION.SDK_INT < 29 || try { Settings.canDrawOverlays(ctx) } catch (_: Throwable) { false }

    private fun secureInt(ctx: Context, key: String): Int? =
        try { Settings.Secure.getInt(ctx.contentResolver, key) } catch (_: Throwable) { null }
}
