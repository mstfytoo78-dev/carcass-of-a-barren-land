package com.zombiesurvival.game

import android.accounts.AccountManager
import android.annotation.SuppressLint
import android.app.ActivityManager
import android.app.Dialog
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.view.Display
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.view.Window
import android.view.WindowManager
import android.webkit.CookieManager
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AppCompatActivity
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.webkit.WebViewAssetLoader
import org.json.JSONObject
import java.io.BufferedInputStream
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.IOException
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.URL
import java.nio.charset.StandardCharsets

class MainActivity : AppCompatActivity() {

    private val updateChannelId = "jeefat_updates"
    private val fileChooserReq = 902
    private val googlePickReq = 903
    private lateinit var webView: WebView
    private var authDialog: Dialog? = null
    @Volatile private var downloadCancelled = false
    @Volatile private var downloadActive = false
    private var pendingInstallApk: File? = null
    private var fileChooserCallback: android.webkit.ValueCallback<Array<Uri>>? = null

    private inner class AndroidBridge {
        @JavascriptInterface
        fun exitApp() {
            runOnUiThread { finishAffinity() }
        }

        @JavascriptInterface
        fun setTargetFps(fps: Int) {
            runOnUiThread { applyDisplayRefreshRate(fps) }
        }

        @JavascriptInterface
        fun trimMemory() {
            runOnUiThread {
                try {
                    if (::webView.isInitialized) webView.clearCache(false)
                } catch (_: Throwable) {}
            }
            try { System.gc() } catch (_: Throwable) {}
        }

        @JavascriptInterface
        fun getMemoryInfo(): String {
            return try {
                val am = getSystemService(ACTIVITY_SERVICE) as? ActivityManager
                if (am != null) {
                    val mi = ActivityManager.MemoryInfo()
                    am.getMemoryInfo(mi)
                    val availMb = mi.availMem / (1024L * 1024L)
                    val totalMb = mi.totalMem / (1024L * 1024L)
                    "{\"availMb\":$availMb,\"totalMb\":$totalMb,\"lowMem\":${mi.lowMemory}}"
                } else ""
            } catch (_: Throwable) {
                ""
            }
        }

        @JavascriptInterface
        fun getAppVersion(): String {
            return try {
                packageManager.getPackageInfo(packageName, 0).versionName ?: "1.6.1"
            } catch (_: Throwable) {
                "1.6.1"
            }
        }

        @JavascriptInterface
        fun startNativeAuth(provider: String?) {
            val p = provider?.trim()?.lowercase() ?: return
            runOnUiThread {
                when (p) {
                    "google" -> launchGoogleAccountPicker()
                    "discord" -> openAuthBrowserDialog("discord", "https://discord.com/login", "تسجيل الدخول عبر Discord")
                    "github" -> openAuthBrowserDialog("github", "https://github.com/login", "تسجيل الدخول عبر GitHub")
                    else -> emitNativeAuthResult(p, "", "", "", false, "مزود غير مدعوم")
                }
            }
        }

        @JavascriptInterface
        fun saveAccountBackup(key: String?, json: String?): Boolean {
            if (key == null || json == null) return false
            val safeKey = key.replace(Regex("[^a-zA-Z0-9_-]"), "")
            if (safeKey.isEmpty()) return false
            var ok = false
            try {
                getSharedPreferences("jeefat_accounts", MODE_PRIVATE).edit().putString(safeKey, json).apply()
                ok = true
            } catch (_: Throwable) {}
            try {
                val dir = File(filesDir, "accounts").apply { if (!exists()) mkdirs() }
                File(dir, "$safeKey.json").writeText(json, StandardCharsets.UTF_8)
                ok = true
            } catch (_: Throwable) {}
            try {
                @Suppress("DEPRECATION")
                val docs = android.os.Environment.getExternalStoragePublicDirectory(
                    android.os.Environment.DIRECTORY_DOCUMENTS
                )
                val pubDir = File(File(docs, "JeefatAlQahl"), "accounts").apply { if (!exists()) mkdirs() }
                File(pubDir, "$safeKey.json").writeText(json, StandardCharsets.UTF_8)
                ok = true
            } catch (_: Throwable) {}
            return ok
        }

        @JavascriptInterface
        fun loadAccountBackup(key: String?): String {
            if (key == null) return ""
            val safeKey = key.replace(Regex("[^a-zA-Z0-9_-]"), "")
            if (safeKey.isEmpty()) return ""
            val candidates = mutableListOf<String>()
            try {
                getSharedPreferences("jeefat_accounts", MODE_PRIVATE).getString(safeKey, null)?.let { candidates.add(it) }
            } catch (_: Throwable) {}
            try {
                val f = File(File(filesDir, "accounts"), "$safeKey.json")
                if (f.isFile) candidates.add(f.readText(StandardCharsets.UTF_8))
            } catch (_: Throwable) {}
            try {
                @Suppress("DEPRECATION")
                val docs = android.os.Environment.getExternalStoragePublicDirectory(
                    android.os.Environment.DIRECTORY_DOCUMENTS
                )
                val f = File(File(File(docs, "JeefatAlQahl"), "accounts"), "$safeKey.json")
                if (f.isFile) candidates.add(f.readText(StandardCharsets.UTF_8))
            } catch (_: Throwable) {}
            var best = ""
            var bestXp = -1L
            var bestTs = -1L
            for (c in candidates) {
                if (!c.trim().startsWith("{")) continue
                try {
                    val obj = JSONObject(c)
                    val ach = obj.optJSONObject("achievements")
                    val xp = ach?.optLong("xp", 0L) ?: 0L
                    val ts = obj.optLong("updatedAt", 0L)
                    if (best.isEmpty() || xp > bestXp || (xp == bestXp && ts > bestTs)) {
                        best = c
                        bestXp = xp
                        bestTs = ts
                    }
                } catch (_: Throwable) {}
            }
            return best
        }

        @JavascriptInterface
        fun cloudSyncRequest(apiUrl: String?, method: String?, token: String?, body: String?): String {
            if (apiUrl == null || !apiUrl.startsWith("https://api.github.com/")) return ""
            var conn: HttpURLConnection? = null
            return try {
                conn = (URL(apiUrl).openConnection() as HttpURLConnection).apply {
                    val m = (method ?: "GET").uppercase()
                    try {
                        requestMethod = m
                    } catch (_: Throwable) {
                        requestMethod = "POST"
                        setRequestProperty("X-HTTP-Method-Override", m)
                    }
                    connectTimeout = 8000
                    readTimeout = 10000
                    setRequestProperty("Accept", "application/vnd.github+json")
                    setRequestProperty("User-Agent", "JeefatAlQahl-Android/${getAppVersion()}")
                    if (!token.isNullOrEmpty()) setRequestProperty("Authorization", "Bearer $token")
                    if (!body.isNullOrEmpty() && m != "GET") {
                        doOutput = true
                        setRequestProperty("Content-Type", "application/json; charset=utf-8")
                        outputStream.use { it.write(body.toByteArray(StandardCharsets.UTF_8)) }
                    }
                }
                val code = conn.responseCode
                if (code in 200..299) readStreamUtf8(conn.inputStream) else ""
            } catch (_: Throwable) {
                ""
            } finally {
                conn?.disconnect()
            }
        }

        @JavascriptInterface
        fun rankingsServerRequest(reqId: String?, reqUrl: String?, method: String?, body: String?) {
            if (reqUrl == null || (!reqUrl.startsWith("https://ntfy.sh/")
                    && !reqUrl.startsWith("https://raw.githubusercontent.com/mstfytoo78-dev/"))) {
                emitRankServerResp(reqId ?: "", 0, "")
                return
            }
            Thread({
                var conn: HttpURLConnection? = null
                try {
                    val m = (method ?: "GET").uppercase()
                    conn = (URL(reqUrl).openConnection() as HttpURLConnection).apply {
                        requestMethod = m
                        connectTimeout = 6000
                        readTimeout = 8000
                        setRequestProperty("User-Agent", "JeefatAlQahl-Android/${getAppVersion()}")
                        if (m == "POST" && reqUrl.startsWith("https://ntfy.sh/")) {
                            setRequestProperty("Cache", "yes")
                        }
                        if (!body.isNullOrEmpty() && m != "GET") {
                            doOutput = true
                            setRequestProperty("Content-Type", "text/plain; charset=utf-8")
                            outputStream.use { it.write(body.toByteArray(StandardCharsets.UTF_8)) }
                        }
                    }
                    val code = conn.responseCode
                    val resp = if (code in 200..299) readStreamUtf8(conn.inputStream) else ""
                    emitRankServerResp(reqId ?: "", code, resp)
                } catch (_: Throwable) {
                    emitRankServerResp(reqId ?: "", 0, "")
                } finally {
                    conn?.disconnect()
                }
            }, "rank-sync").start()
        }

        @JavascriptInterface
        fun requestNotificationPermission() {
            runOnUiThread { ensureNotificationPermission() }
        }

        @JavascriptInterface
        fun showUpdateNotification(version: String?, title: String?, body: String?) {
            runOnUiThread { postUpdateNotification(version, title, body) }
        }

        @JavascriptInterface
        fun checkGithubUpdate(apiUrl: String?) {
            if (apiUrl == null || !apiUrl.startsWith("https://api.github.com/")) {
                emitUpdateCheck(0, "invalid_url")
                return
            }
            Thread({
                var conn: HttpURLConnection? = null
                try {
                    conn = (URL(apiUrl).openConnection() as HttpURLConnection).apply {
                        requestMethod = "GET"
                        connectTimeout = 10000
                        readTimeout = 12000
                        setRequestProperty("Accept", "application/vnd.github+json")
                        setRequestProperty("User-Agent", "JeefatAlQahl-Android/${getAppVersion()}")
                    }
                    val code = conn.responseCode
                    val stream = if (code in 200..299) conn.inputStream else conn.errorStream
                    emitUpdateCheck(code, readStreamUtf8(stream))
                } catch (e: Throwable) {
                    emitUpdateCheck(-1, e.message ?: "network_error")
                } finally {
                    conn?.disconnect()
                }
            }, "github-update-check").start()
        }

        @JavascriptInterface
        fun downloadAndInstallUpdate(apkUrl: String?, versionName: String?) {
            if (downloadActive) return
            if (apkUrl == null || !(apkUrl.startsWith("https://github.com/")
                        || apkUrl.startsWith("https://objects.githubusercontent.com/")
                        || apkUrl.startsWith("https://release-assets.githubusercontent.com/"))) {
                emitUpdateProgress(0, 0, 0, "error", "رابط التنزيل غير موثوق")
                return
            }
            downloadCancelled = false
            downloadActive = true
            Thread({ runApkDownload(apkUrl, versionName) }, "github-apk-download").start()
        }

        @JavascriptInterface
        fun cancelUpdateDownload() {
            downloadCancelled = true
        }

        @JavascriptInterface
        fun openExternalUrl(url: String?) {
            if (url == null || !url.startsWith("https://")) return
            runOnUiThread {
                try {
                    startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
                } catch (_: Throwable) {}
            }
        }
    }

    private fun ensureNotificationPermission() {
        try {
            if (Build.VERSION.SDK_INT >= 33
                && checkSelfPermission("android.permission.POST_NOTIFICATIONS") != PackageManager.PERMISSION_GRANTED) {
                requestPermissions(arrayOf("android.permission.POST_NOTIFICATIONS"), 901)
            }
        } catch (_: Throwable) {}
    }

    private fun postUpdateNotification(version: String?, title: String?, body: String?) {
        try {
            if (Build.VERSION.SDK_INT >= 33
                && checkSelfPermission("android.permission.POST_NOTIFICATIONS") != PackageManager.PERMISSION_GRANTED) {
                requestPermissions(arrayOf("android.permission.POST_NOTIFICATIONS"), 901)
                return
            }
            val nm = getSystemService(NOTIFICATION_SERVICE) as? NotificationManager ?: return
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                val ch = NotificationChannel(updateChannelId, "تحديثات جيفة القحل", NotificationManager.IMPORTANCE_HIGH).apply {
                    description = "إشعارات عند توفر إصدار جديد للعبة جيفة القحل"
                }
                nm.createNotificationChannel(ch)
            }
            val openIntent = Intent(this, MainActivity::class.java).apply {
                addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP)
            }
            val pFlags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            val pi = PendingIntent.getActivity(this, 701, openIntent, pFlags)
            val nb = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                Notification.Builder(this, updateChannelId)
            } else {
                @Suppress("DEPRECATION")
                Notification.Builder(this)
            }
            nb.setSmallIcon(R.mipmap.ic_launcher)
                .setContentTitle(if (!title.isNullOrEmpty()) title else "تحديث جديد v${version ?: ""}")
                .setContentText(if (!body.isNullOrEmpty()) body else "اضغط لفتح اللعبة وتنزيل التحديث")
                .setStyle(Notification.BigTextStyle().bigText(body ?: ""))
                .setAutoCancel(true)
                .setContentIntent(pi)
            nm.notify(1400, nb.build())
        } catch (_: Throwable) {}
    }

    private fun emitUpdateCheck(status: Int, payload: String?) {
        val js = "if(window.__onUpdateCheckResult){window.__onUpdateCheckResult(" +
                "$status,${JSONObject.quote(payload ?: "")});}"
        runOnUiThread { if (::webView.isInitialized) webView.evaluateJavascript(js, null) }
    }

    private fun emitUpdateProgress(pct: Int, downloaded: Long, total: Long, state: String, msg: String?) {
        val js = "if(window.__onUpdateProgress){window.__onUpdateProgress(" +
                "$pct,$downloaded,$total,${JSONObject.quote(state)},${JSONObject.quote(msg ?: "")});}"
        runOnUiThread { if (::webView.isInitialized) webView.evaluateJavascript(js, null) }
    }

    private fun readStreamUtf8(isStream: InputStream?): String {
        if (isStream == null) return ""
        val out = ByteArrayOutputStream()
        val buf = ByteArray(4096)
        isStream.use { inp ->
            while (true) {
                val n = inp.read(buf)
                if (n == -1) break
                out.write(buf, 0, n)
            }
        }
        return String(out.toByteArray(), StandardCharsets.UTF_8)
    }

    private fun cleanOldUpdates() {
        try {
            File(cacheDir, "updates").listFiles()?.forEach {
                if (it.isFile && it.name.endsWith(".apk")) it.delete()
            }
        } catch (_: Throwable) {}
    }

    private fun runApkDownload(startUrl: String, versionName: String?) {
        var conn: HttpURLConnection? = null
        var outFile: File? = null
        try {
            emitUpdateProgress(0, 0, 0, "downloading", "جاري الاتصال بخادم GitHub...")
            var curUrl = startUrl
            var redirects = 0
            var code: Int
            while (true) {
                val u = URL(curUrl)
                conn = (u.openConnection() as HttpURLConnection).apply {
                    instanceFollowRedirects = false
                    connectTimeout = 15000
                    readTimeout = 20000
                    setRequestProperty("User-Agent", "JeefatAlQahl-Android")
                }
                code = conn.responseCode
                if (code in listOf(301, 302, 303, 307, 308) && redirects < 8) {
                    val loc = conn.getHeaderField("Location")
                    conn.disconnect()
                    if (loc.isNullOrEmpty()) throw IOException("Redirect without Location")
                    curUrl = URL(u, loc).toString()
                    redirects++
                    continue
                }
                break
            }
            if (code !in 200..299) throw IOException("HTTP $code")

            val total = conn!!.contentLengthLong
            val dir = File(cacheDir, "updates").apply { if (!exists()) mkdirs() }
            cleanOldUpdates()
            val safeVer = (versionName ?: "latest").replace(Regex("[^0-9A-Za-z._-]"), "").ifEmpty { "latest" }
            outFile = File(dir, "JeefatAlQahl-$safeVer.apk")

            var done = 0L
            var lastEmit = 0L
            BufferedInputStream(conn.inputStream, 16384).use { inp ->
                FileOutputStream(outFile).use { fos ->
                    val buf = ByteArray(16384)
                    while (true) {
                        val n = inp.read(buf)
                        if (n == -1) break
                        if (downloadCancelled) {
                            outFile.delete()
                            emitUpdateProgress(0, 0, total, "cancelled", "تم إلغاء التنزيل")
                            return
                        }
                        fos.write(buf, 0, n)
                        done += n
                        val now = System.currentTimeMillis()
                        if (now - lastEmit >= 120) {
                            lastEmit = now
                            val pct = if (total > 0) ((done * 100L) / total).toInt().coerceAtMost(99) else 50
                            emitUpdateProgress(pct, done, total, "downloading", "جاري التنزيل...")
                        }
                    }
                    fos.flush()
                }
            }

            val magic = ByteArray(4)
            FileInputStream(outFile).use { fis ->
                if (fis.read(magic) != 4 || magic[0] != 0x50.toByte() || magic[1] != 0x4B.toByte()
                    || magic[2] != 0x03.toByte() || magic[3] != 0x04.toByte()) {
                    throw IOException("ملف التحديث غير صالح")
                }
            }

            emitUpdateProgress(100, done, if (total > 0) total else done, "installing", "اكتمل التنزيل! جاري فتح المثبّت...")
            val ready = outFile
            runOnUiThread { requestInstallApk(ready) }
        } catch (e: Throwable) {
            outFile?.delete()
            emitUpdateProgress(0, 0, 0, "error", "فشل تنزيل التحديث: ${e.message ?: "خطأ في الاتصال"}")
        } finally {
            conn?.disconnect()
            downloadActive = false
        }
    }

    private fun requestInstallApk(apkFile: File) {
        if (!apkFile.isFile) return
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !packageManager.canRequestPackageInstalls()) {
            pendingInstallApk = apkFile
            emitUpdateProgress(100, apkFile.length(), apkFile.length(), "permission",
                "اسمح بتثبيت التطبيقات من «جيفة القحل» ثم اضغط رجوع لإكمال التثبيت تلقائياً")
            try {
                startActivity(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:$packageName")))
            } catch (_: Throwable) {
                emitUpdateProgress(100, apkFile.length(), apkFile.length(), "error", "يرجى تفعيل إذن تثبيت التطبيقات من الإعدادات")
            }
            return
        }
        launchApkInstaller(apkFile)
    }

    private fun launchApkInstaller(apkFile: File) {
        try {
            val uri = UpdateFileProvider.uriFor(apkFile)
            val intent = Intent(Intent.ACTION_VIEW).apply {
                setDataAndType(uri, "application/vnd.android.package-archive")
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            startActivity(intent)
        } catch (e: Throwable) {
            emitUpdateProgress(0, 0, 0, "error", "تعذّر فتح مثبّت أندرويد: ${e.message}")
        }
    }

    @Suppress("DEPRECATION")
    private fun applyDisplayRefreshRate(fps: Int) {
        try {
            val disp: Display = (if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) display else windowManager.defaultDisplay) ?: return
            val cur = disp.mode
            val modes = disp.supportedModes
            var best = cur
            var bestRate = cur.refreshRate
            for (m in modes) {
                if (m.physicalWidth != cur.physicalWidth || m.physicalHeight != cur.physicalHeight) continue
                val r = m.refreshRate
                if (fps <= 0) {
                    if (r > bestRate) { best = m; bestRate = r }
                } else {
                    if (r >= fps - 1f && (bestRate < fps - 1f || r < bestRate)) {
                        best = m; bestRate = r
                    } else if (bestRate < fps - 1f && r > bestRate) {
                        best = m; bestRate = r
                    }
                }
            }
            val lp = window.attributes
            lp.preferredDisplayModeId = best.modeId
            lp.preferredRefreshRate = best.refreshRate
            window.attributes = lp
        } catch (_: Throwable) {}
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        cleanOldUpdates()

        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        hideSystemBars()

        webView = WebView(this).apply {
            setLayerType(View.LAYER_TYPE_HARDWARE, null)
            setBackgroundColor(0xFF0B1015.toInt())
        }
        setContentView(webView)

        val assetLoader = WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()

        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            mediaPlaybackRequiresUserGesture = false
            allowFileAccess = false
            allowContentAccess = false
            cacheMode = WebSettings.LOAD_DEFAULT
            useWideViewPort = true
            loadWithOverviewMode = true
            setSupportZoom(false)
            builtInZoomControls = false
            displayZoomControls = false
        }

        webView.addJavascriptInterface(AndroidBridge(), "AndroidBridge")
        webView.webChromeClient = object : WebChromeClient() {
            override fun onShowFileChooser(
                view: WebView?,
                cb: android.webkit.ValueCallback<Array<Uri>>?,
                params: FileChooserParams?
            ): Boolean {
                fileChooserCallback?.onReceiveValue(null)
                fileChooserCallback = cb
                return try {
                    val pick = Intent(Intent.ACTION_GET_CONTENT).apply {
                        addCategory(Intent.CATEGORY_OPENABLE)
                        type = "image/*"
                    }
                    @Suppress("DEPRECATION")
                    startActivityForResult(Intent.createChooser(pick, "اختر صورة"), fileChooserReq)
                    true
                } catch (_: Throwable) {
                    fileChooserCallback = null
                    false
                }
            }
        }
        webView.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(
                view: WebView,
                request: WebResourceRequest
            ): WebResourceResponse? {
                return assetLoader.shouldInterceptRequest(request.url)
            }
        }

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                webView.evaluateJavascript(
                    "if(window.__GAME && window.__GAME.ui && window.__GAME.started){" +
                        "if(window.__GAME.ui.craftOpen){window.__GAME.ui.toggleCraft(false);}" +
                        "else{window.__GAME.ui.togglePause();}" +
                    "}",
                    null
                )
            }
        })

        webView.loadUrl("https://appassets.androidplatform.net/assets/www/index.html")
    }

    private fun emitRankServerResp(reqId: String, status: Int, body: String) {
        val js = "if(window.__onRankServerResp){window.__onRankServerResp(" +
                "${JSONObject.quote(reqId)},$status,${JSONObject.quote(body)});}"
        runOnUiThread { if (::webView.isInitialized) webView.evaluateJavascript(js, null) }
    }

    private fun emitNativeAuthResult(
        provider: String,
        identifier: String,
        displayName: String,
        token: String,
        ok: Boolean,
        errMsg: String
    ) {
        val js = "if(window.__onNativeAuthResult){window.__onNativeAuthResult(" +
                "${JSONObject.quote(provider)},${JSONObject.quote(identifier)}," +
                "${JSONObject.quote(displayName)},${JSONObject.quote(token)}," +
                "${if (ok) "true" else "false"},${JSONObject.quote(errMsg)});}"
        runOnUiThread { if (::webView.isInitialized) webView.evaluateJavascript(js, null) }
    }

    private fun launchGoogleAccountPicker() {
        try {
            val intent = AccountManager.newChooseAccountIntent(
                null,
                null,
                arrayOf("com.google"),
                "اختر حساب Google للتسجيل في جيفة القحل",
                null,
                null,
                null
            )
            @Suppress("DEPRECATION")
            startActivityForResult(intent, googlePickReq)
        } catch (_: Throwable) {
            openAuthBrowserDialog("google", "https://accounts.google.com/", "تسجيل الدخول عبر Google")
        }
    }

    private inner class AuthBrowserBridge(private val provider: String) {
        @Volatile private var completed = false

        @JavascriptInterface
        fun complete(identifier: String?, displayName: String?, token: String?) {
            if (completed || identifier.isNullOrBlank()) return
            completed = true
            runOnUiThread {
                closeAuthDialog()
                emitNativeAuthResult(
                    provider,
                    identifier.trim(),
                    displayName?.trim() ?: "",
                    token?.trim() ?: "",
                    true,
                    ""
                )
            }
        }
    }

    private fun closeAuthDialog() {
        try {
            authDialog?.dismiss()
            authDialog = null
        } catch (_: Throwable) {}
        hideSystemBars()
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun openAuthBrowserDialog(provider: String, startUrl: String, titleText: String) {
        closeAuthDialog()
        val dlg = Dialog(this, android.R.style.Theme_Black_NoTitleBar_Fullscreen)
        dlg.requestWindowFeature(Window.FEATURE_NO_TITLE)
        authDialog = dlg

        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(Color.parseColor("#0b121b"))
        }
        val pad = (10 * resources.displayMetrics.density).toInt()
        val bar = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setBackgroundColor(Color.parseColor("#111b27"))
            setPadding(pad, pad / 2, pad, pad / 2)
        }
        val title = TextView(this).apply {
            text = "🔒 $titleText"
            setTextColor(Color.WHITE)
            textSize = 14f
        }
        bar.addView(title, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
        val closeBtn = Button(this).apply {
            text = "✕ رجوع للعبة"
            setTextColor(Color.WHITE)
            setBackgroundColor(Color.parseColor("#dc2626"))
            setOnClickListener {
                closeAuthDialog()
                emitNativeAuthResult(provider, "", "", "", false, "تم إلغاء تسجيل الدخول")
            }
        }
        bar.addView(closeBtn)
        root.addView(bar, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))

        val awv = WebView(this)
        awv.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            useWideViewPort = true
            loadWithOverviewMode = true
            userAgentString = userAgentString?.replace("; wv", "")?.replace("Version/4.0 ", "")
        }
        try {
            val cm = CookieManager.getInstance()
            cm.setAcceptCookie(true)
            cm.setAcceptThirdPartyCookies(awv, true)
        } catch (_: Throwable) {}
        awv.addJavascriptInterface(AuthBrowserBridge(provider), "AuthCallback")

        val injectProbe = {
            when (provider) {
                "github" -> awv.evaluateJavascript(
                    "(function(){try{" +
                    "var m=document.querySelector('meta[name=\"user-login\"]');" +
                    "var u=m&&m.content?m.content.trim():'';" +
                    "if(u){var nm=document.querySelector('meta[name=\"user-name\"]');" +
                    "AuthCallback.complete(u,(nm&&nm.content)?nm.content.trim():u,'');}" +
                    "}catch(e){}})();", null
                )
                "discord" -> awv.evaluateJavascript(
                    "(function(){try{" +
                    "if(window.__dcProbeStarted)return;window.__dcProbeStarted=1;" +
                    "var tries=0;var iv=setInterval(function(){tries++;if(tries>40){clearInterval(iv);return;}" +
                    "try{var rawTok=null;try{rawTok=window.localStorage&&window.localStorage.getItem('token');}catch(e){}" +
                    "if(!rawTok){try{var fr=document.createElement('iframe');fr.style.display='none';document.body.appendChild(fr);rawTok=fr.contentWindow.localStorage.getItem('token');fr.remove();}catch(e){}}" +
                    "if(rawTok){var tok=rawTok.replace(/\"/g,'');if(tok&&tok.length>20){clearInterval(iv);" +
                    "fetch('https://discord.com/api/v9/users/@me',{headers:{Authorization:tok}}).then(function(r){return r.json();})" +
                    ".then(function(d){if(d&&d.username){AuthCallback.complete(d.username,d.global_name||d.username,'');}}).catch(function(){});return;}}" +
                    "var el=document.querySelector('[class*=\"panelTitleContainer\"],[class*=\"nameTag\"] [class*=\"username\"]');" +
                    "if(el&&el.textContent&&el.textContent.trim().length>=2){clearInterval(iv);var un=el.textContent.trim();AuthCallback.complete(un,un,'');}" +
                    "}catch(e){}},650);}catch(e){}})();", null
                )
                "google" -> awv.evaluateJavascript(
                    "(function(){try{var txt=document.body?document.body.innerText:'';" +
                    "var m=txt.match(/[a-zA-Z0-9._%+-]+@gmail\\.com/i);" +
                    "if(m&&m[0]){AuthCallback.complete(m[0],m[0].split('@')[0],'');}}catch(e){}})();", null
                )
            }
        }

        awv.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                val u = request?.url
                if (u != null && "jeefatalqahl".equals(u.scheme, ignoreCase = true)) {
                    closeAuthDialog()
                    handleAuthDeepLinkUri(u)
                    return true
                }
                return false
            }
            override fun onPageFinished(view: WebView?, url: String?) {
                if (url == null) return
                if (provider == "github" && url.startsWith("https://github.com/")
                    && !url.contains("/login") && !url.contains("/sessions")) {
                    injectProbe()
                } else if (provider == "discord"
                    && (url.contains("discord.com/channels") || url.contains("discord.com/app") || url.contains("discord.com/discovery"))) {
                    injectProbe()
                } else if (provider == "google" && url.contains("myaccount.google.com")) {
                    injectProbe()
                }
            }
            override fun doUpdateVisitedHistory(view: WebView?, url: String?, isReload: Boolean) {
                super.doUpdateVisitedHistory(view, url, isReload)
                if (url != null && provider == "discord"
                    && (url.contains("discord.com/channels") || url.contains("discord.com/app"))) {
                    injectProbe()
                }
            }
        }

        root.addView(awv, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f))
        dlg.setContentView(root)
        dlg.setOnDismissListener {
            try { awv.destroy() } catch (_: Throwable) {}
            hideSystemBars()
        }
        dlg.show()
        awv.loadUrl(startUrl)
    }

    private fun handleAuthDeepLinkUri(u: Uri?) {
        if (u == null || !"jeefatalqahl".equals(u.scheme, ignoreCase = true)) return
        val prov = u.getQueryParameter("provider")
        val id = u.getQueryParameter("id")
        val name = u.getQueryParameter("name") ?: ""
        val tok = u.getQueryParameter("token") ?: ""
        if (!prov.isNullOrBlank() && !id.isNullOrBlank()) {
            emitNativeAuthResult(prov.trim().lowercase(), id.trim(), name.trim(), tok.trim(), true, "")
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        intent.data?.let { handleAuthDeepLinkUri(it) }
    }

    @Deprecated("Deprecated in Java")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        @Suppress("DEPRECATION")
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode == googlePickReq) {
            if (resultCode == RESULT_OK && data != null) {
                val email = data.getStringExtra(AccountManager.KEY_ACCOUNT_NAME)
                if (!email.isNullOrBlank()) {
                    val clean = email.trim()
                    val name = if (clean.contains("@")) clean.substringBefore("@") else clean
                    emitNativeAuthResult("google", clean, name, "", true, "")
                    return
                }
            }
            emitNativeAuthResult("google", "", "", "", false, "تم إلغاء اختيار حساب Google")
            return
        }
        if (requestCode == fileChooserReq && fileChooserCallback != null) {
            val res = if (resultCode == RESULT_OK && data?.data != null) arrayOf(data.data!!) else null
            fileChooserCallback?.onReceiveValue(res)
            fileChooserCallback = null
        }
    }

    private fun hideSystemBars() {
        WindowCompat.setDecorFitsSystemWindows(window, false)
        val controller = WindowInsetsControllerCompat(window, window.decorView)
        controller.hide(WindowInsetsCompat.Type.systemBars())
        controller.systemBarsBehavior =
            WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) hideSystemBars()
    }

    override fun onPause() {
        super.onPause()
        webView.evaluateJavascript("if(window.__GAME){window.__GAME.save();if(window.__GAME.audio){window.__GAME.audio.pauseApp();}}", null)
        webView.onPause()
    }

    override fun onResume() {
        super.onResume()
        webView.onResume()
        webView.evaluateJavascript("if(window.__GAME && window.__GAME.audio){window.__GAME.audio.resumeApp();}", null)
        hideSystemBars()
        val pending = pendingInstallApk
        if (pending != null && pending.isFile) {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O || packageManager.canRequestPackageInstalls()) {
                pendingInstallApk = null
                emitUpdateProgress(100, pending.length(), pending.length(), "installing", "جاري فتح مثبّت التحديث...")
                launchApkInstaller(pending)
            }
        }
    }

    override fun onDestroy() {
        downloadCancelled = true
        webView.destroy()
        super.onDestroy()
    }
}
