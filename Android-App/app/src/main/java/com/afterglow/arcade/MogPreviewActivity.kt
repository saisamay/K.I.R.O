package com.afterglow.arcade

import android.app.Activity
import android.os.Build
import android.os.Bundle
import android.util.Base64
import android.graphics.Color
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import android.view.View
import android.view.ViewGroup
import android.view.WindowInsets
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import android.webkit.CookieManager
import android.webkit.PermissionRequest
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.webkit.WebViewRenderProcess
import android.webkit.WebViewRenderProcessClient
import java.io.ByteArrayInputStream

/**
 * Source-only pilot: a separate app process and WebView profile.
 * No auth cookies, gameHost, file access, network, downloads or rewards.
 * This is defense in depth, not a claim of perfect malicious-code isolation.
 */
class MogPreviewActivity : Activity() {
    companion object {
        const val EXTRA_SOURCE = "kiro.mog.html"
        const val EXTRA_TITLE = "kiro.mog.title"
        private var profileReady = false
        private const val POLICY = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; media-src data:; font-src data:; connect-src 'none'; frame-src 'none'; worker-src 'none'; object-src 'none'; form-action 'none'; base-uri 'none'"
    }
    private var game: WebView? = null
    private lateinit var root: LinearLayout
    private lateinit var notice: TextView
    private lateinit var recoveryBar: LinearLayout
    private var loadDeadline: Runnable? = null
    private fun fail(text: String) {
        loadDeadline?.let(notice::removeCallbacks)
        loadDeadline = null
        setGameplayVisible(false)
        notice.text = text
        setResult(RESULT_CANCELED)
        game?.visibility = View.INVISIBLE
    }

    private fun setGameplayVisible(visible: Boolean) {
        recoveryBar.visibility = if (visible) View.GONE else View.VISIBLE
        notice.visibility = if (visible) View.GONE else View.VISIBLE
        val controller = WindowCompat.getInsetsController(window, window.decorView)
        val bars = WindowInsetsCompat.Type.systemBars()
        if (visible) {
            controller.systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            controller.hide(bars)
        } else {
            controller.show(bars)
            controller.systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_DEFAULT
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(android.view.WindowManager.LayoutParams.FLAG_SECURE)
        root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(Color.rgb(16, 16, 24))
            if (Build.VERSION.SDK_INT >= 26) importantForAutofill = View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS
            if (Build.VERSION.SDK_INT >= 30) {
                setOnApplyWindowInsetsListener { view, insets ->
                    val safe = insets.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout() or WindowInsets.Type.ime())
                    view.setPadding(safe.left, safe.top, safe.right, safe.bottom)
                    insets
                }
            } else fitsSystemWindows = true
        }
        val title = intent.getStringExtra(EXTRA_TITLE)?.filterNot(Char::isISOControl)
            ?.take(100)?.takeIf(String::isNotBlank) ?: "Game preview"
        val bar = LinearLayout(this).apply { gravity = android.view.Gravity.CENTER_VERTICAL }
        val close = Button(this).apply { text = "Close game"; setOnClickListener { finish() } }
        val restart = Button(this).apply { text = "Restart"; isEnabled = false }
        val label = TextView(this).apply {
            text = title
            setTextColor(Color.WHITE)
            maxLines = 2
            ellipsize = android.text.TextUtils.TruncateAt.END
        }
        bar.addView(close)
        bar.addView(label, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
        bar.addView(restart)
        notice = TextView(this).apply { text = "Loading game…"; setTextColor(Color.WHITE); setPadding(8, 8, 8, 8) }
        recoveryBar = bar
        root.addView(recoveryBar); root.addView(notice); setContentView(root)
        val source = intent.getStringExtra(EXTRA_SOURCE)
        intent.removeExtra(EXTRA_SOURCE)
        if (Build.VERSION.SDK_INT < 28 || source.isNullOrBlank() || source.toByteArray(Charsets.UTF_8).size > 120000) {
            fail("Preview unavailable on this device or source exceeds the limit.")
            return
        }
        try {
            if (!profileReady) { WebView.setDataDirectorySuffix("mog-preview"); profileReady = true }
            WebView.setWebContentsDebuggingEnabled(false)
            CookieManager.getInstance().setAcceptCookie(false)
            val web = WebView(this)
            game = web
            web.setBackgroundColor(Color.BLACK)
            web.settings.apply {
                javaScriptEnabled = true
                domStorageEnabled = false
                databaseEnabled = false
                allowFileAccess = false
                allowContentAccess = false
                @Suppress("DEPRECATION")
                allowFileAccessFromFileURLs = false
                @Suppress("DEPRECATION")
                allowUniversalAccessFromFileURLs = false
                blockNetworkLoads = true
                blockNetworkImage = true
                cacheMode = WebSettings.LOAD_NO_CACHE
                mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
                setGeolocationEnabled(false)
                setSupportMultipleWindows(false)
                javaScriptCanOpenWindowsAutomatically = false
                mediaPlaybackRequiresUserGesture = true
                saveFormData = false
            }
            CookieManager.getInstance().setAcceptThirdPartyCookies(web, false)
            web.setDownloadListener { _, _, _, _, _ -> notice.text = "Downloads are disabled in isolated preview." }
            web.webChromeClient = object : WebChromeClient() {
                override fun onPermissionRequest(request: PermissionRequest) { request.deny() }
                override fun onShowFileChooser(webView: WebView, filePathCallback: android.webkit.ValueCallback<Array<android.net.Uri>>, fileChooserParams: FileChooserParams): Boolean { filePathCallback.onReceiveValue(null); return true }
                override fun onCreateWindow(view: WebView, isDialog: Boolean, isUserGesture: Boolean, resultMsg: android.os.Message): Boolean = false
                override fun onJsAlert(view: WebView, url: String, message: String, result: android.webkit.JsResult): Boolean { result.cancel(); return true }
                override fun onJsConfirm(view: WebView, url: String, message: String, result: android.webkit.JsResult): Boolean { result.cancel(); return true }
                override fun onJsPrompt(view: WebView, url: String, message: String, defaultValue: String, result: android.webkit.JsPromptResult): Boolean { result.cancel(); return true }
            }
            // The initial document is local, opaque-origin data, not a network resource.
            // Permit only that exact main-frame load; all other requests remain denied.
            val cleanSource = source.replaceFirst(Regex("^\\s*<!doctype\\s+html\\s*>", RegexOption.IGNORE_CASE), "")
            val secured = "<!doctype html><meta charset=\"utf-8\"><meta http-equiv=\"Content-Security-Policy\" content=\"$POLICY\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">" +
                "<style>html,body{-webkit-tap-highlight-color:transparent}</style>" + cleanSource
            val encoded = Base64.encodeToString(secured.toByteArray(Charsets.UTF_8), Base64.NO_WRAP)
            val documentUrl = "data:text/html;base64,$encoded"
            web.webViewClient = object : WebViewClient() {
                override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean = true
                override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
                    if (request.isForMainFrame && request.url.toString() == documentUrl) return null
                    return WebResourceResponse("text/plain", "UTF-8", 403, "Blocked", emptyMap(), ByteArrayInputStream(ByteArray(0)))
                }
                override fun onPageFinished(view: WebView, url: String) {
                    if (game !== view || loadDeadline == null || url != documentUrl) return
                    loadDeadline?.let(notice::removeCallbacks)
                    loadDeadline = null
                    // The shared instruction screen already discloses practice / rewards.
                    // In actual play, reserve the whole safe viewport for authored content.
                    setGameplayVisible(true)
                    setResult(RESULT_OK)
                }
                override fun onReceivedError(view: WebView, request: WebResourceRequest, error: android.webkit.WebResourceError) {
                    if (request.isForMainFrame) fail("Game could not load. Restart or close to retry.")
                }
                override fun onReceivedSslError(view: WebView, handler: android.webkit.SslErrorHandler, error: android.net.http.SslError) { handler.cancel() }
                override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
                    discard(view); restart.isEnabled = false; fail("Game renderer stopped. Close and retry.")
                    return true
                }
            }
            if (Build.VERSION.SDK_INT >= 29) {
                web.webViewRenderProcessClient = object : WebViewRenderProcessClient() {
                    override fun onRenderProcessUnresponsive(view: WebView, renderer: WebViewRenderProcess?) {
                        fail("Game is unresponsive. Close and retry.")
                        renderer?.terminate()
                    }
                    override fun onRenderProcessResponsive(view: WebView, renderer: WebViewRenderProcess?) {}
                }
            }
            root.addView(web, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f))
            fun load() {
                loadDeadline?.let(notice::removeCallbacks)
                val timeout = Runnable {
                    web.stopLoading()
                    fail("Game timed out. Restart or close to retry.")
                }
                loadDeadline = timeout
                setGameplayVisible(false)
                web.visibility = View.VISIBLE
                notice.text = "Loading game…"
                setResult(RESULT_CANCELED)
                notice.postDelayed(timeout, 10_000)
                web.loadData(encoded, "text/html", "base64")
            }
            restart.isEnabled = true
            restart.setOnClickListener { load() }
            load()
        } catch (_: Exception) {
            game?.let { discard(it) }
            fail("Could not start isolated game.")
        }
    }
    private fun discard(web: WebView) {
        (web.parent as? ViewGroup)?.removeView(web)
        if (game === web) game = null
        web.destroy()
    }
    override fun onPause() { game?.onPause(); super.onPause() }
    override fun onResume() { super.onResume(); game?.onResume() }
    override fun onDestroy() {
        loadDeadline?.let(notice::removeCallbacks)
        game?.let { discard(it) }
        super.onDestroy()
    }
}
