package com.ottrix.tv

import android.annotation.SuppressLint
import android.app.Activity
import android.app.AlertDialog
import android.content.ActivityNotFoundException
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.graphics.Bitmap
import android.graphics.Color
import android.graphics.Typeface
import android.net.ConnectivityManager
import android.net.Network
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.provider.Settings
import android.util.Log
import android.util.TypedValue
import android.view.Gravity
import android.view.KeyEvent
import android.view.View
import android.view.ViewGroup
import android.view.WindowInsets
import android.view.WindowInsetsController
import android.view.WindowManager
import android.webkit.JavascriptInterface
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.Executors

/**
 * אוטריקס TV: מציגה את המסך של המחלקה במסך מלא, ושומרת עליו.
 *
 * - חיבור: בפעם הראשונה מוצג קוד של 6 ספרות; המנהל מקליד אותו בעמוד המסכים ובוחר מחלקה.
 * - שומר: כל חצי דקה בודקים שהדף חי (שעון קטן שמוזרק לדף). דף שקפא נטען מחדש,
 *   ודף שלא עונה בכלל — הדפדפן הפנימי נבנה מחדש.
 * - דיווח: כל דקה, ומיד כשמשהו קורה — מצב המכשיר, הרשת, הגדרות השינה והאירועים.
 *   התשובה אומרת מה להציג, ואם ביקשו "רענון" בניהול.
 */
class MainActivity : Activity() {

    companion object {
        const val EXTRA_FROM_BOOT = "from_boot"
        /** נפתחה מחדש אחרי קריסה (ראו App) */
        const val EXTRA_FROM_CRASH = "from_crash"
        /** לבדיקה אוטומטית: קריסה מכוונת (רק בטלוויזיה שלא חוברה) — לוודא שהאפליקציה עולה מחדש לבד */
        const val EXTRA_SELFTEST_CRASH = "selftest_crash"
        /** חזרה ללוח אחרי שיצאו מהאפליקציה (ראו Comeback) */
        const val EXTRA_COMEBACK = "comeback"
        /** יצאו מהאפליקציה ("בית" בשלט, אפליקציה אחרת) — חוזרים ללוח אחרי דקה */
        private const val RETURN_MS = 60_000L
        /** יציאה מכוונת מהתפריט — חוזרים אחרי חצי שעה */
        private const val EXIT_PAUSE_MS = 30 * 60_000L
        /** פתיחת הגדרות המכשיר מהתפריט — חמש דקות לסדר */
        private const val SETTINGS_PAUSE_MS = 5 * 60_000L
        /** המסך כבה: זו לא יציאה. תזכורת רחוקה ליתר ביטחון, אם כשיידלק יופיע משהו אחר */
        private const val ASLEEP_RETURN_MS = 5 * 60_000L
        /** לבדיקה אוטומטית (אמולטור): להציג כתובת מסוימת בלי חיבור */
        const val EXTRA_TEST_PATH = "test_path"
        private const val TAG = "OttrixTV"
        /** הדיווח לשרת: ברירת המחדל, עד שהשרת קובע אחרת (pingSeconds בתשובה) */
        private const val PING_MS = 60_000L
        private const val WATCH_MS = 30_000L
        private const val STALE_SEC = 90L
        /** הרקע של הלוח (מאחורי הדף, בזמן שהוא נטען) */
        private val PAPER = Color.parseColor("#F6F2EE")
        /** המסכים של האפליקציה עצמה (חיבור, הודעות, פרטי המכשיר) — בצבעים של הלוגו */
        private val NIGHT = Color.parseColor("#0C3E4F")
        private val WHITE = Color.parseColor("#F2F5F6")
        private val TEAL = Color.parseColor("#41B4A8")
        private val SOFT = Color.parseColor("#D3E0E4")
        private val MUTED = Color.parseColor("#8FA9B2")
        private val SCREEN_PATH = Regex("^/(display|o)/[A-Za-z0-9%._~-]+(\\?preview=1)?$")
        private val PHYSIO_PATH = Regex("^/physio(\\?dept=[A-Za-z0-9%._~-]+)?$")
        fun validPath(p: String?): Boolean = p != null && (SCREEN_PATH.matches(p) || PHYSIO_PATH.matches(p))
    }

    private enum class Mode { STARTING, PAIRING, MESSAGE, SHOWING }

    private val base = BuildConfig.BASE_URL
    private val main = Handler(Looper.getMainLooper())
    private val io = Executors.newSingleThreadExecutor()
    private lateinit var store: Store

    private lateinit var root: FrameLayout
    private lateinit var overlay: LinearLayout
    private lateinit var titleView: TextView
    private lateinit var codeView: TextView
    private lateinit var bodyView: TextView
    private lateinit var footView: TextView
    private var web: WebView? = null

    private var mode = Mode.STARTING
    /** הלוח גלוי (בין onStart ל-onStop) */
    private var started = false
    /** יצאו מהלוח כשהמסך דלוק (ולא רק המסך כבה) — כשנחזור, זו "חזרה ללוח" */
    private var away = false
    private var testPath: String? = null
    private var shownPath: String? = null
    private var session = Store.randomKey(9)
    private var pageLoadedAt = 0L
    private var pageFinished = false
    private var tickAgeSec = -1L
    private var noTick = 0
    private var reloads = 0
    private var lastError: String? = null
    private var retryPending = false
    private var checking = false
    private var pinging = false
    private var requestingCode = false
    private var hadNetwork: Boolean? = null
    private var infoUntil = 0L
    private val events = JSONArray()
    private var netCallback: ConnectivityManager.NetworkCallback? = null

    // ───────────── מחזור החיים ─────────────

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        store = Store(this)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        buildUi()
        hideSystemBars()
        registerSignals()
        App.takeCrashInfo(this)?.let { event("crash", it) }
        val comeback = intent?.getBooleanExtra(EXTRA_COMEBACK, false) == true
        when {
            intent?.hasExtra(EXTRA_FROM_BOOT) == true -> event("boot")
            intent?.getBooleanExtra(EXTRA_FROM_CRASH, false) == true -> event("restart")
            comeback && screenOn() -> Unit  // onComeback רושם "returned"
            else -> event("app_start")
        }
        testPath = intent?.getStringExtra(EXTRA_TEST_PATH)?.takeIf { validPath(it) }
        start()
        selfTestCrash(intent)
        onComeback(intent, fresh = true)
        pingMs = store.pingSeconds.takeIf { it in 30..600 }?.let { it * 1000L } ?: PING_MS
        main.postDelayed(heartbeat, pingMs)
        main.postDelayed(watchdog, WATCH_MS)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        intent.getStringExtra(EXTRA_TEST_PATH)?.takeIf { validPath(it) }?.let {
            testPath = it
            showScreen(it)
        }
        selfTestCrash(intent)
        onComeback(intent, fresh = false)
    }

    /** ההתראה של Comeback הגיעה: הלוח חזר למסך */
    private fun onComeback(i: Intent?, fresh: Boolean) {
        if (i == null || !i.getBooleanExtra(EXTRA_COMEBACK, false)) return
        i.removeExtra(EXTRA_COMEBACK)
        val back = fresh || away
        away = false
        // כשהמסך כבוי — רק מחזירים את הלוח לראש, בשקט. הוא יופיע כשהמסך יידלק.
        if (back && screenOn()) {
            event("returned")
            ping()
        }
    }

    /** יש לוח לשמור עליו: המכשיר מחובר למחלקה (או מציג לוח). לפני החיבור יוצאים בחופשיות. */
    private fun keepsBoard(): Boolean = store.token != null || mode == Mode.SHOWING

    private fun scheduleReturn(minMs: Long) {
        val pause = store.returnPausedUntil - System.currentTimeMillis()
        Comeback.schedule(this, maxOf(minMs, pause))
    }

    override fun onStart() {
        super.onStart()
        started = true
        Comeback.cancel(this)
        if (store.returnPausedUntil != 0L) store.returnPausedUntil = 0
    }

    override fun onStop() {
        super.onStop()
        started = false
        if (!keepsBoard()) return
        if (screenOn()) {
            // יצאו מהלוח: "בית" בשלט, אפליקציה אחרת, הגדרות — חוזרים אחרי דקה
            away = true
            scheduleReturn(RETURN_MS)
        } else {
            // המסך כבה (כיבוי בשלט, המתנה). כשיידלק — screenReceiver בודק שהלוח מוצג.
            scheduleReturn(ASLEEP_RETURN_MS)
        }
    }

    private fun selfTestCrash(i: Intent?) {
        if (i?.getBooleanExtra(EXTRA_SELFTEST_CRASH, false) == true && store.token == null) {
            main.postDelayed({ throw IllegalStateException("selftest crash") }, 2_000)
        }
    }

    override fun onResume() {
        super.onResume()
        hideSystemBars()
        away = false
        web?.onResume()
        // חזרה לאפליקציה: נותנים לדף כמה שניות להתעורר, ואז בודקים שהוא חי
        main.postDelayed({ checkPage(wake = true) }, 12_000)
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) hideSystemBars()
    }

    override fun onDestroy() {
        main.removeCallbacksAndMessages(null)
        try { unregisterReceiver(screenReceiver) } catch (_: Throwable) {}
        netCallback?.let {
            try { (getSystemService(CONNECTIVITY_SERVICE) as ConnectivityManager).unregisterNetworkCallback(it) } catch (_: Throwable) {}
        }
        destroyWeb()
        io.shutdown()
        super.onDestroy()
    }

    private fun start() {
        val t = testPath
        val saved = store.path
        when {
            t != null -> showScreen(t)
            store.token == null -> startPairing()
            else -> {
                if (saved != null && validPath(saved)) showScreen(saved) else showMessage("מתחבר…", "טוען את ההגדרות של הטלוויזיה")
                ping()
            }
        }
    }

    // ───────────── חיבור בקוד ─────────────

    private fun startPairing() {
        mode = Mode.PAIRING
        destroyWeb()
        showPairing(null, "מתחבר לשרת…")
        if (store.pairSecret == null) store.pairSecret = Store.randomKey()
        requestCode()
    }

    private fun requestCode() {
        if (requestingCode || mode != Mode.PAIRING) return
        val secret = store.pairSecret ?: return
        requestingCode = true
        val req = JSONObject().put("secret", secret).put("info", info())
        io.execute {
            val r = Net.post("$base/api/tv/pair/start", req)
            main.post {
                requestingCode = false
                if (mode == Mode.PAIRING) {
                    val c = r.json?.optString("code").orEmpty()
                    if (r.code == 200 && c.length == 6) {
                        showPairing(c, null)
                        main.removeCallbacks(pollPairing)
                        main.postDelayed(pollPairing, 4_000)
                    } else {
                        showPairing(null, serverProblem(r))
                        main.postDelayed({ requestCode() }, 30_000)
                    }
                }
            }
        }
    }

    private val pollPairing: Runnable = object : Runnable {
        override fun run() {
            if (mode != Mode.PAIRING) return
            val secret = store.pairSecret ?: return
            val again = this
            io.execute {
                val r = Net.post("$base/api/tv/pair/poll", JSONObject().put("secret", secret))
                main.post { onPairPoll(r, again) }
            }
        }
    }

    private fun onPairPoll(r: Reply, again: Runnable) {
        if (mode != Mode.PAIRING) return
        when (r.json?.optString("status")) {
            "paired" -> {
                val token = r.json?.optString("token").orEmpty()
                if (token.isNotEmpty()) {
                    store.token = token
                    store.pairSecret = null
                    event("paired")
                    mode = Mode.STARTING
                    showMessage("מחובר!", "טוען את המסך…")
                    ping()
                    return
                }
            }
            "expired" -> {
                // הקוד פג — קוד חדש
                store.pairSecret = Store.randomKey()
                requestCode()
                return
            }
        }
        main.postDelayed(again, 4_000)
    }

    private fun serverProblem(r: Reply): String = when {
        r.code == 0 -> "אין חיבור לאינטרנט. בודקים את הרשת של הטלוויזיה — ננסה שוב בעוד חצי דקה."
        r.json?.optString("error") == "setup" -> "המערכת עוד לא מוכנה לחיבור טלוויזיות. ננסה שוב בעוד חצי דקה."
        else -> "השרת לא זמין כרגע. ננסה שוב בעוד חצי דקה."
    }

    // ───────────── הצגת המסך ─────────────

    private fun showScreen(path: String) {
        if (!validPath(path)) {
            showMessage("כתובת לא תקינה", path)
            return
        }
        mode = Mode.SHOWING
        if (System.currentTimeMillis() > infoUntil) overlay.visibility = View.GONE
        val w = web ?: createWeb()
        if (shownPath != path) {
            shownPath = path
            load(w, null)
        }
    }

    /** טעינה של הכתובת. reason — למה (לאירוע "טעינה מחדש"); null בטעינה הראשונה */
    private fun load(w: WebView, reason: String?) {
        val p = shownPath ?: return
        session = Store.randomKey(9)
        pageFinished = false
        pageLoadedAt = System.currentTimeMillis()
        noTick = 0
        tickAgeSec = -1
        lastError = null
        if (reason != null) {
            reloads++
            event("reload", reason)
        }
        Log.i(TAG, "load $p ($reason)")
        w.loadUrl(base + p)
    }

    private fun reloadPage(reason: String) {
        val w = web ?: return
        load(w, reason)
    }

    @SuppressLint("SetJavaScriptEnabled", "AddJavascriptInterface")
    private fun createWeb(): WebView {
        val w = WebView(this)
        w.setBackgroundColor(PAPER)
        // השלט לא מפעיל את הדף: הלחצנים מגיעים לאפליקציה (תפריט בלחיצה ארוכה)
        w.isFocusable = false
        w.isFocusableInTouchMode = false
        w.isVerticalScrollBarEnabled = false
        w.isHorizontalScrollBarEnabled = false
        val s = w.settings
        s.javaScriptEnabled = true
        s.domStorageEnabled = true
        s.mediaPlaybackRequiresUserGesture = false
        s.textZoom = 100
        s.cacheMode = WebSettings.LOAD_DEFAULT
        s.mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
        s.allowFileAccess = false
        s.allowContentAccess = false
        s.userAgentString = s.userAgentString + " OttrixTV/" + BuildConfig.VERSION_NAME
        w.addJavascriptInterface(Bridge(), "OttrixTV")
        w.webViewClient = Client()
        w.webChromeClient = WebChromeClient()
        root.addView(w, 0, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
        web = w
        return w
    }

    private fun destroyWeb() {
        val w = web ?: return
        web = null
        shownPath = null
        root.removeView(w)
        try {
            w.stopLoading()
            w.destroy()
        } catch (_: Throwable) {}
    }

    /** הדפדפן הפנימי נפל או לא עונה — בונים אותו מחדש ומציגים שוב את אותה כתובת */
    private fun rebuildWeb(why: String) {
        val p = shownPath
        val old = web
        web = null
        if (old != null) {
            if (Build.VERSION.SDK_INT >= 29) {
                try { old.webViewRenderProcess?.terminate() } catch (_: Throwable) {}
            }
            root.removeView(old)
            try { old.destroy() } catch (_: Throwable) {}
        }
        event(why)
        checking = false
        if (p != null && mode == Mode.SHOWING) {
            val w = createWeb()
            shownPath = p
            load(w, if (why == "renderer_hung") "hung" else "error")
        }
    }

    private inner class Client : WebViewClient() {
        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
            val u = request.url
            // רק האתר של המערכת. קישורים החוצה לא נפתחים בטלוויזיה
            return !(u.scheme == "https" && u.host == Uri.parse(base).host)
        }

        override fun onPageStarted(view: WebView, url: String?, favicon: Bitmap?) {
            if (view !== web) return
            // כל טעינה של הדף (גם כשהדף טוען את עצמו מחדש, למשל ברענון הלילי) — "פתוח מאז" מתעדכן בניהול
            pageFinished = false
            pageLoadedAt = System.currentTimeMillis()
            session = Store.randomKey(9)
        }

        override fun onPageFinished(view: WebView, url: String?) {
            if (view !== web) return
            pageFinished = true
            injectTicker(view)
        }

        override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
            if (view !== web || !request.isForMainFrame) return
            lastError = "net:" + error.errorCode
            event("page_error", error.description?.toString())
            retrySoon()
        }

        override fun onReceivedHttpError(view: WebView, request: WebResourceRequest, response: WebResourceResponse) {
            if (view !== web || !request.isForMainFrame || response.statusCode < 500) return
            lastError = "http:" + response.statusCode
            event("page_error", "HTTP " + response.statusCode)
            retrySoon()
        }

        override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
            // דפדפן ישן שכבר הוחלף — לא עושים כלום
            if (view === web) main.post { rebuildWeb("renderer_gone") }
            return true
        }
    }

    private fun retrySoon() {
        if (retryPending) return
        retryPending = true
        main.postDelayed({
            retryPending = false
            if (mode == Mode.SHOWING) web?.let { load(it, "error") }
        }, 30_000)
    }

    /** הממשק שהדף רואה (window.OttrixTV) */
    inner class Bridge {
        @JavascriptInterface
        fun rowId(): String = store.rowId ?: ""

        @JavascriptInterface
        fun pingNow() {
            main.post { ping() }
        }

        @JavascriptInterface
        fun version(): String = BuildConfig.VERSION_NAME
    }

    // ───────────── השומר: האם הדף חי ─────────────

    private val tickerJs =
        "(function(){if(!window.__tvTicker){window.__tvTick=Date.now();" +
            "window.__tvTicker=setInterval(function(){window.__tvTick=Date.now()},5000);}return 1})()"

    private fun injectTicker(w: WebView) {
        try { w.evaluateJavascript(tickerJs, null) } catch (_: Throwable) {}
    }

    private val watchdog: Runnable = object : Runnable {
        override fun run() {
            main.postDelayed(this, WATCH_MS)
            checkPage(wake = false)
        }
    }

    private fun screenOn(): Boolean = (getSystemService(POWER_SERVICE) as PowerManager).isInteractive

    private fun checkPage(wake: Boolean) {
        val w = web ?: return
        if (mode != Mode.SHOWING || checking || !screenOn()) return
        if (!pageFinished) {
            // דף שלא נטען תוך שתי דקות — טוענים שוב
            if (System.currentTimeMillis() - pageLoadedAt > 120_000) load(w, "stale")
            return
        }
        checking = true
        var answered = false
        w.evaluateJavascript("(function(){return String(window.__tvTick||0)})()") { v ->
            answered = true
            checking = false
            if (w === web) onTick(w, v, wake)
        }
        // הדף לא ענה בכלל תוך 15 שניות — הדפדפן הפנימי תקוע
        main.postDelayed({
            if (!answered && w === web) rebuildWeb("renderer_hung")
        }, 15_000)
    }

    private fun onTick(w: WebView, value: String?, wake: Boolean) {
        val tick = value?.trim('"')?.toLongOrNull() ?: 0L
        if (tick == 0L) {
            tickAgeSec = -1
            injectTicker(w)
            noTick++
            if (noTick >= 3) load(w, "stale")
            return
        }
        noTick = 0
        tickAgeSec = (System.currentTimeMillis() - tick) / 1000
        if (tickAgeSec > STALE_SEC) {
            Log.w(TAG, "page stale ${tickAgeSec}s")
            load(w, if (wake) "wake" else "stale")
        }
    }

    // ───────────── דיווח לשרת ─────────────

    /** כל כמה זמן לדווח — השרת קובע (כך משנים לכל הטלוויזיות בלי להתקין מחדש) */
    private var pingMs = PING_MS

    private val heartbeat: Runnable = object : Runnable {
        override fun run() {
            main.postDelayed(this, pingMs)
            ping()
        }
    }

    private fun applyPingRate(seconds: Int) {
        if (seconds !in 30..600) return
        val ms = seconds * 1000L
        if (ms == pingMs) return
        pingMs = ms
        store.pingSeconds = seconds
        main.removeCallbacks(heartbeat)
        main.postDelayed(heartbeat, pingMs)
    }

    private fun info(): JSONObject {
        val o = Device.info(this)
        o.put("mode", mode.name.lowercase())
        shownPath?.let { o.put("page", it) }
        if (pageLoadedAt > 0) o.put("pageAgeMin", (System.currentTimeMillis() - pageLoadedAt) / 60_000)
        o.put("tickAgeSec", tickAgeSec)
        o.put("reloads", reloads)
        lastError?.let { o.put("lastError", it) }
        return o
    }

    private fun event(type: String, detail: String? = null) {
        val e = JSONObject().put("t", System.currentTimeMillis()).put("type", type)
        if (!detail.isNullOrEmpty()) e.put("detail", detail.take(200))
        synchronized(events) {
            events.put(e)
            while (events.length() > 40) events.remove(0)
        }
        Log.i(TAG, "event $type ${detail ?: ""}")
    }

    private fun ping() {
        val token = store.token ?: return
        if (testPath != null || pinging) return
        pinging = true
        val sent = synchronized(events) { JSONArray(events.toString()) }
        val req = JSONObject().put("session", session).put("info", info()).put("events", sent)
        io.execute {
            val r = Net.post("$base/api/tv/ping", req, token)
            main.post {
                pinging = false
                onPing(r, sent.length())
            }
        }
    }

    private fun onPing(r: Reply, sentEvents: Int) {
        if (r.code == 401) {
            // הוסרה בניהול — חוזרים למסך החיבור
            store.clearPairing()
            event("unpaired")
            startPairing()
            return
        }
        val j = r.json
        if (r.code != 200 || j == null) {
            if (mode != Mode.SHOWING && shownPath == null) showMessage("מתחבר…", serverProblem(r))
            return
        }
        synchronized(events) { repeat(minOf(sentEvents, events.length())) { events.remove(0) } }
        applyPingRate(j.optInt("pingSeconds", 0))
        if (!j.isNull("rowId")) store.rowId = j.optString("rowId")
        store.department = if (j.isNull("name")) null else j.optString("name")

        val path = if (j.isNull("path")) null else j.optString("path")
        if (path == null) {
            showMessage("הטלוויזיה מחוברת", "עוד לא נבחר לה מסך. בוחרים מחלקה בעמוד המסכים בניהול.")
            return
        }
        if (path != store.path) store.path = path
        if (mode != Mode.SHOWING || shownPath != path) showScreen(path)
        else if (j.optBoolean("reload")) reloadPage("admin")

        when (if (j.isNull("command")) "" else j.optString("command")) {
            "reload" -> reloadPage("admin")
            "rebuild" -> rebuildWeb("renderer_gone")
            "clear_cache" -> {
                web?.clearCache(true)
                reloadPage("admin")
            }
            "unpair" -> {
                store.clearPairing()
                startPairing()
            }
        }
    }

    // ───────────── אותות מהמערכת: המסך והרשת ─────────────

    private val screenReceiver = object : BroadcastReceiver() {
        override fun onReceive(c: Context, i: Intent) {
            when (i.action) {
                Intent.ACTION_SCREEN_OFF -> event("screen_off")
                Intent.ACTION_SCREEN_ON -> {
                    event("screen_on")
                    main.postDelayed({ ping() }, 3_000)
                    main.postDelayed({ checkPage(wake = true) }, 12_000)
                    // הטלוויזיה נדלקה על משהו אחר (מסך הבית, ערוץ) — חוזרים ללוח אחרי דקה.
                    // אם הלוח עולה בעצמו, onStart מבטל.
                    if (!started && keepsBoard()) {
                        away = true
                        scheduleReturn(RETURN_MS)
                    }
                }
            }
        }
    }

    private fun registerSignals() {
        val f = IntentFilter().apply {
            addAction(Intent.ACTION_SCREEN_ON)
            addAction(Intent.ACTION_SCREEN_OFF)
        }
        if (Build.VERSION.SDK_INT >= 33) registerReceiver(screenReceiver, f, Context.RECEIVER_NOT_EXPORTED)
        else registerReceiver(screenReceiver, f)

        val cm = getSystemService(CONNECTIVITY_SERVICE) as ConnectivityManager
        hadNetwork = cm.activeNetwork != null
        val cb = object : ConnectivityManager.NetworkCallback() {
            override fun onAvailable(network: Network) {
                main.post { onNetworkBack() }
            }

            override fun onLost(network: Network) {
                main.post {
                    if ((getSystemService(CONNECTIVITY_SERVICE) as ConnectivityManager).activeNetwork == null) {
                        hadNetwork = false
                        event("net_lost")
                    }
                }
            }
        }
        try {
            cm.registerDefaultNetworkCallback(cb)
            netCallback = cb
        } catch (_: Throwable) {}
    }

    private fun onNetworkBack() {
        if (hadNetwork == false) {
            event("net_back")
            if (mode == Mode.SHOWING && lastError != null) web?.let { load(it, "error") }
            if (mode == Mode.PAIRING && codeView.visibility != View.VISIBLE) requestCode()
            ping()
        }
        hadNetwork = true
    }

    // ───────────── השלט: תפריט בלחיצה ארוכה ─────────────

    override fun onKeyDown(keyCode: Int, event: KeyEvent): Boolean {
        when (keyCode) {
            KeyEvent.KEYCODE_MENU -> {
                openMenu()
                return true
            }
            KeyEvent.KEYCODE_BACK, KeyEvent.KEYCODE_DPAD_CENTER, KeyEvent.KEYCODE_ENTER -> {
                event.startTracking()
                return true
            }
        }
        return super.onKeyDown(keyCode, event)
    }

    override fun onKeyLongPress(keyCode: Int, event: KeyEvent): Boolean {
        if (keyCode == KeyEvent.KEYCODE_BACK || keyCode == KeyEvent.KEYCODE_DPAD_CENTER || keyCode == KeyEvent.KEYCODE_ENTER) {
            openMenu()
            return true
        }
        return super.onKeyLongPress(keyCode, event)
    }

    override fun onKeyUp(keyCode: Int, event: KeyEvent): Boolean {
        if (keyCode == KeyEvent.KEYCODE_BACK) {
            // לחיצה קצרה על "חזרה": במסך החיבור — יציאה; כשהמסך מוצג — לא קורה כלום (שלא ייסגר בטעות)
            if (event.isTracking && !event.isCanceled && mode == Mode.PAIRING) finish()
            return true
        }
        if (keyCode == KeyEvent.KEYCODE_DPAD_CENTER || keyCode == KeyEvent.KEYCODE_ENTER) {
            if (event.isTracking && !event.isCanceled) showDeviceInfo(8_000)
            return true
        }
        return super.onKeyUp(keyCode, event)
    }

    private fun openMenu() {
        val labels = mutableListOf<CharSequence>()
        val actions = mutableListOf<() -> Unit>()
        fun add(label: String, action: () -> Unit) {
            labels.add(label)
            actions.add(action)
        }
        if (mode == Mode.SHOWING) add("רענון המסך") { reloadPage("menu") }
        add("פרטי המכשיר") { showDeviceInfo(30_000) }
        if (!Device.canAutoStart(this)) add("אישור פתיחה אוטומטית") { openOverlaySettings() }
        if (store.token != null) add("ניתוק מהמחלקה") { confirmUnpair() }
        add(if (keepsBoard()) "יציאה (הלוח יחזור לבד אחרי חצי שעה)" else "יציאה מהאפליקציה") { exitForAWhile() }
        AlertDialog.Builder(this)
            .setTitle("אוטריקס TV")
            .setItems(labels.toTypedArray()) { _, which -> actions[which]() }
            .setNegativeButton("סגירה", null)
            .show()
    }

    private fun exitForAWhile() {
        store.returnPausedUntil = System.currentTimeMillis() + EXIT_PAUSE_MS
        event("exit")
        ping()
        finish()
    }

    private fun confirmUnpair() {
        AlertDialog.Builder(this)
            .setTitle("לנתק את הטלוויזיה?")
            .setMessage("המסך יפסיק להופיע, ויוצג קוד חדש לחיבור.")
            .setPositiveButton("ניתוק") { _, _ ->
                store.clearPairing()
                event("unpaired")
                startPairing()
            }
            .setNegativeButton("ביטול", null)
            .show()
    }

    private fun openOverlaySettings() {
        store.returnPausedUntil = System.currentTimeMillis() + SETTINGS_PAUSE_MS
        try {
            startActivity(Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:$packageName")))
        } catch (_: ActivityNotFoundException) {
            showDeviceInfo(30_000)
            bodyView.text = "במכשיר הזה מאשרים בהגדרות: אפליקציות ← גישה מיוחדת ← הצגה מעל אפליקציות אחרות ← אוטריקס TV."
        }
    }

    // ───────────── התצוגה של האפליקציה (מעל הדף) ─────────────

    private fun buildUi() {
        root = FrameLayout(this)
        root.setBackgroundColor(PAPER)
        overlay = LinearLayout(this)
        overlay.orientation = LinearLayout.VERTICAL
        overlay.gravity = Gravity.CENTER
        overlay.setBackgroundColor(NIGHT)
        overlay.layoutDirection = View.LAYOUT_DIRECTION_RTL
        overlay.setPadding(dp(48), dp(24), dp(48), dp(24))
        val logo = ImageView(this)
        logo.setImageResource(R.drawable.logo_wide)
        logo.adjustViewBounds = true
        logo.scaleType = ImageView.ScaleType.FIT_CENTER
        logo.contentDescription = "Ottrix TV"
        overlay.addView(logo, LinearLayout.LayoutParams(dp(400), ViewGroup.LayoutParams.WRAP_CONTENT).apply { bottomMargin = dp(4) })
        titleView = label(30f, true, WHITE)
        codeView = label(76f, true, TEAL)
        codeView.textDirection = View.TEXT_DIRECTION_LTR
        codeView.letterSpacing = 0.12f
        codeView.typeface = Typeface.create(Typeface.MONOSPACE, Typeface.BOLD)
        bodyView = label(20f, false, SOFT)
        footView = label(14f, false, MUTED)
        overlay.addView(titleView)
        overlay.addView(codeView)
        overlay.addView(bodyView)
        overlay.addView(footView)
        root.addView(overlay, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT))
        setContentView(root)
    }

    private fun label(sp: Float, bold: Boolean, color: Int): TextView {
        val t = TextView(this)
        t.setTextSize(TypedValue.COMPLEX_UNIT_SP, sp)
        t.setTextColor(color)
        t.gravity = Gravity.CENTER
        t.textDirection = View.TEXT_DIRECTION_RTL
        if (bold) t.typeface = Typeface.DEFAULT_BOLD
        t.setPadding(0, dp(6), 0, dp(6))
        t.setLineSpacing(0f, 1.15f)
        return t
    }

    private fun dp(v: Int): Int = Math.round(v * resources.displayMetrics.density)

    private fun footer(): String =
        "אוטריקס TV · גרסה ${BuildConfig.VERSION_NAME} · ${Build.MODEL} · אנדרואיד ${Build.VERSION.RELEASE}"

    private fun showPairing(c: String?, problem: String?) {
        titleView.text = "חיבור הטלוויזיה למערכת"
        codeView.text = if (c != null) c.substring(0, 3) + " " + c.substring(3) else ""
        codeView.visibility = if (c != null) View.VISIBLE else View.GONE
        bodyView.text = problem ?: "בניהול, בעמוד ״מסכי מחלקות״, מקלידים את הקוד בכרטיס ״חיבור טלוויזיה עם האפליקציה״ ובוחרים מחלקה."
        footView.text = footer()
        overlay.visibility = View.VISIBLE
        overlay.bringToFront()
    }

    private fun showMessage(t: String, b: String) {
        if (mode != Mode.SHOWING) mode = Mode.MESSAGE
        titleView.text = t
        codeView.text = ""
        codeView.visibility = View.GONE
        bodyView.text = b
        footView.text = footer()
        overlay.visibility = View.VISIBLE
        overlay.bringToFront()
    }

    /** פרטי המכשיר על המסך, לכמה שניות: מה מחובר, הרשת, והגדרות שכדאי לתקן */
    private fun showDeviceInfo(ms: Long) {
        val i = Device.info(this)
        val lines = mutableListOf<String>()
        val dept = store.department
        lines.add(if (store.token == null) "לא מחובר" else if (dept != null) "מחובר · $dept" else "מחובר")
        val net = when (i.optString("net")) {
            "wifi" -> "Wi‑Fi" + (if (i.has("wifiRssi")) " (⁦" + i.optInt("wifiRssi") + " dBm⁩)" else "")
            "ethernet" -> "כבל רשת"
            "none" -> "אין רשת"
            else -> "רשת"
        }
        val ip = if (i.has("ip")) " · ⁦" + i.optString("ip") + "⁩" else ""
        lines.add(net + ip + (if (i.optBoolean("online")) "" else " · אין אינטרנט"))
        val sleepMs = i.optInt("attentiveTimeoutMs", 0)
        if (sleepMs > 0) lines.add("המכשיר מוגדר להירדם אחרי " + (sleepMs / 60_000) + " דקות בלי לחיצה בשלט. כדאי לכבות: הגדרות ← מערכת ← חשמל ואנרגיה")
        if (!Device.canAutoStart(this)) lines.add("פתיחה וחזרה אוטומטית ללוח: לא מאושרות (בתפריט: ״אישור פתיחה אוטומטית״)")
        lines.add("לחיצה ארוכה על OK או על ״חזרה״ פותחת את התפריט")
        val wasShowing = mode == Mode.SHOWING
        titleView.text = "פרטי המכשיר"
        codeView.text = ""
        codeView.visibility = View.GONE
        bodyView.text = lines.joinToString("\n")
        footView.text = footer()
        overlay.visibility = View.VISIBLE
        overlay.bringToFront()
        infoUntil = System.currentTimeMillis() + ms
        if (wasShowing) main.postDelayed({ restoreAfterInfo() }, ms)
    }

    private fun restoreAfterInfo() {
        if (System.currentTimeMillis() < infoUntil - 500) return
        infoUntil = 0
        if (mode == Mode.SHOWING) overlay.visibility = View.GONE
    }

    private fun hideSystemBars() {
        if (Build.VERSION.SDK_INT >= 30) {
            window.insetsController?.let {
                it.hide(WindowInsets.Type.systemBars())
                it.systemBarsBehavior = WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            }
        } else {
            @Suppress("DEPRECATION")
            window.decorView.systemUiVisibility = (View.SYSTEM_UI_FLAG_FULLSCREEN or View.SYSTEM_UI_FLAG_HIDE_NAVIGATION or
                View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY or View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN or
                View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION or View.SYSTEM_UI_FLAG_LAYOUT_STABLE)
        }
    }
}
