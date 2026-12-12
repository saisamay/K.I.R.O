package com.afterglow.arcade

import android.graphics.Color
import android.net.Uri
import android.net.http.SslError
import android.os.Build
import android.os.Bundle
import android.text.InputType
import android.view.View
import android.view.ViewGroup
import android.view.inputmethod.InputMethodManager
import android.webkit.CookieManager
import android.webkit.SslErrorHandler
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import java.net.URI

internal object StagingAccessLink {
    private val queryShape = Regex("_vercel_share=[A-Za-z0-9_-]{16,256}")
    fun validated(origin: String, input: String): String? {
        if (input.length > 2048) return null
        val base = runCatching { URI.create(origin) }.getOrNull() ?: return null
        val link = runCatching { URI.create(input.trim()) }.getOrNull() ?: return null
        val query = link.rawQuery ?: return null
        if (base.scheme != "https" || base.host == null || link.scheme != "https" ||
            base.rawAuthority != link.rawAuthority || link.rawFragment != null ||
            link.rawPath !in listOf("", "/", "/scroll.html") || !queryShape.matches(query)) return null
        return origin + "/scroll.html?" + query
    }
}

/** QA-only launcher; show native inputs without instantiating an embedded browser. */
class EmailQaActivity : ComponentActivity() {
    private var web: WebView? = null
    private val origin get() = BuildConfig.CLUB_URL
    // The native insets are outside the WebView and must match its black canvas.
    private val pageColor get() = getColor(R.color.kiro_chrome_edge)
    private val front = Color.rgb(247, 244, 255)
    private val accent = Color.rgb(198, 180, 255)
    private fun dp(n: Int) = (n * resources.displayMetrics.density + .5f).toInt()
    private fun box(padding: Int) = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        setPadding(dp(padding), dp(padding), dp(padding), dp(padding))
        setBackgroundColor(pageColor)
    }
    private fun text(value: String, sp: Float = 16f, tint: Int = front) = TextView(this).apply {
        this.text = value
        textSize = sp
        setTextColor(tint)
        setPadding(0, dp(8), 0, dp(8))
    }
    private fun show(view: View) {
        setContentView(view)
        ViewCompat.setOnApplyWindowInsetsListener(view) { v, insets ->
            val x = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout() or WindowInsetsCompat.Type.ime())
            v.setPadding(x.left, x.top, x.right, x.bottom)
            insets
        }
        ViewCompat.requestApplyInsets(view)
    }
    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        if (Build.VERSION.SDK_INT >= 29) window.isNavigationBarContrastEnforced = false
        showAccess()
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                val current = web
                if (current == null) { finish(); return }
                current.evaluateJavascript("typeof window.KiroBack==='function' && window.KiroBack()") { result ->
                    if (web === current && result != "true") showAccess()
                }
            }
        })
    }
    private fun releaseWeb() {
        web?.let {
            web = null
            it.stopLoading()
            (it.parent as? ViewGroup)?.removeView(it)
            it.destroy()
        }
    }
    private fun showAccess(problem: String? = null) {
        releaseWeb()
        val form = box(24)
        form.addView(text("Kiro Email QA", 27f, accent))
        form.addView(text("Paste the new private staging link. Kiro login opens after you connect."))
        val prompt = EditText(this).apply {
            hint = "Paste staging link"
            contentDescription = "Paste staging link"
            setSingleLine(true)
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD
            setTextColor(front)
            setHintTextColor(Color.LTGRAY)
            isSaveEnabled = false
        }
        form.addView(prompt)
        val hint = text(problem.orEmpty(), 15f, accent)
        form.addView(hint)
        form.addView(Button(this).apply {
            text = "Connect to staging"
            setOnClickListener {
                val approved = StagingAccessLink.validated(origin, prompt.text.toString())
                if (approved == null) hint.text = "Use the new link for this exact Kiro preview."
                else {
                    (getSystemService(INPUT_METHOD_SERVICE) as InputMethodManager).hideSoftInputFromWindow(prompt.windowToken, 0)
                    prompt.text.clear()
                    openStaging(approved)
                }
            }
        })
        show(ScrollView(this).apply { setBackgroundColor(pageColor); addView(form); isFocusableInTouchMode = true; requestFocus() })
    }
    private fun openStaging(url: String) {
        val container = box(0)
        val status = text("Connecting to Kiro staging…", 18f, accent).apply {
            setPadding(dp(20), dp(14), dp(20), dp(14))
        }
        container.addView(status)
        val view = WebView(this)
        container.addView(view, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f))
        web = view
        var ready = false
        fun failed() { view.post { if (web === view && !ready) showAccess("Kiro didn’t open. Check your connection and paste the current staging link again.") } }
        val expected = Uri.parse(origin)
        fun allowed(uri: Uri) = uri.scheme == "https" && uri.encodedAuthority == expected.encodedAuthority
        CookieManager.getInstance().setAcceptCookie(true)
        CookieManager.getInstance().setAcceptThirdPartyCookies(view, false)
        view.setBackgroundColor(pageColor)
        view.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            allowFileAccess = false
            allowContentAccess = false
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            setSupportMultipleWindows(false)
            setGeolocationEnabled(false)
        }
        view.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                val blocked = !allowed(request.url)
                if (blocked && request.isForMainFrame && !ready) failed()
                return blocked
            }
            override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
                if (request.isForMainFrame) failed()
            }
            override fun onReceivedHttpError(view: WebView, request: WebResourceRequest, response: WebResourceResponse) {
                if (request.isForMainFrame) failed()
            }
            override fun onReceivedSslError(view: WebView, handler: SslErrorHandler, error: SslError) {
                handler.cancel()
                failed()
            }
            override fun onPageFinished(view: WebView, url: String) {
                val current = Uri.parse(url)
                if (!allowed(current) || current.path != "/scroll.html" || current.query != null) return
                // This QA shell has no gameHost bridge. Its container already
                // applies system-bar, display-cutout and IME insets in show().
                view.evaluateJavascript("window.KiroHosted === true && Boolean(document.getElementById('login')) && (window.KiroSyncSystemBars?.(true), true)") { result ->
                    if (web === view && result == "true") {
                        ready = true
                        status.visibility = View.GONE
                        view.clearHistory()
                    }
                }
            }
        }
        show(container)
        view.postDelayed({ if (web === view && !ready) failed() }, 16000)
        view.loadUrl(url)
    }
    override fun onPause() { web?.onPause(); super.onPause() }
    override fun onResume() { super.onResume(); web?.onResume() }
    override fun onDestroy() { releaseWeb(); super.onDestroy() }
}
