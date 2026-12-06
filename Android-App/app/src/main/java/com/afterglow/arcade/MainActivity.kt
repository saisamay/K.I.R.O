package com.afterglow.arcade

import android.os.Bundle
import android.content.Intent
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.viewinterop.AndroidView
import androidx.webkit.WebViewAssetLoader
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import org.json.JSONObject

private const val LOCAL_ORIGIN = "https://appassets.androidplatform.net"
private const val LOCAL_HOST = "appassets.androidplatform.net"
private val GAME_IDS = setOf("afterglow", "moss", "frost", "tile", "moon", "echo", "flare",
    "firefly", "fakes", "comet", "harvest", "dock", "beat", "slide", "vault")

class MainActivity : ComponentActivity() {
    private var arcade: WebView? = null
    private val nativeNav = mutableStateOf(false)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            Column(Modifier.fillMaxSize().background(Color(0xFF0D0C17)).safeDrawingPadding().imePadding()) {
                AndroidView(
                    modifier = Modifier.fillMaxWidth().weight(1f),
                    factory = {
                        val loader = WebViewAssetLoader.Builder()
                            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(it)).build()
                        WebView(it).apply {
                            arcade = this
                            setBackgroundColor(android.graphics.Color.rgb(13, 12, 23))
                            settings.javaScriptEnabled = true
                            settings.domStorageEnabled = true
                            settings.allowFileAccess = false
                            settings.allowContentAccess = false
                            settings.setSupportMultipleWindows(false)
                            webViewClient = object : WebViewClient() {
                                override fun onPageFinished(view: WebView, url: String) {
                                    val parsed = android.net.Uri.parse(url)
                                    nativeNav.value = parsed.host == LOCAL_HOST && parsed.path?.endsWith("/arcade.html") == true
                                    if (nativeNav.value) view.evaluateJavascript(
                                        "document.documentElement.classList.add('native-shell')", null
                                    )
                                }
                                override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest) =
                                    loader.shouldInterceptRequest(request.url) ?: if (BuildConfig.CLUB_URL.isBlank())
                                        android.webkit.WebResourceResponse("text/plain", "UTF-8", 403, "Blocked", emptyMap(),
                                            "Offline app asset only".byteInputStream())
                                    else null
                                override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                                    val url = request.url
                                    if (url.scheme != "https") return true
                                    if (url.host == LOCAL_HOST && url.path?.startsWith("/assets/") == true) return false
                                    return BuildConfig.CLUB_URL.isBlank() ||
                                        url.authority != android.net.Uri.parse(BuildConfig.CLUB_URL).authority
                                }
                            }
                            if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
                                WebViewCompat.addWebMessageListener(this, "gameHost", setOf(LOCAL_ORIGIN)) {
                                    _, message, sourceOrigin, isMainFrame, _ ->
                                    if (isMainFrame && sourceOrigin.scheme == "https" && sourceOrigin.host == LOCAL_HOST) {
                                        try {
                                            val data = message.data ?: return@addWebMessageListener
                                            if (data.length <= 2048) {
                                                val evt = JSONObject(data)
                                                // Preview-only data. Never treat a WebView event as reward proof.
                                                when (evt.optString("type")) {
                                                    "session:end" -> android.util.Log.d("Afterglow", "Preview score: " + evt.optInt("score", 0))
                                                    "share:game" -> {
                                                        val id = evt.optString("gameId")
                                                        if (id in GAME_IDS) {
                                                            val share = Intent(Intent.ACTION_SEND).apply {
                                                                type = "text/plain"
                                                                putExtra(Intent.EXTRA_TEXT, "Play my Afterglow Arcade challenge (with the preview app installed): afterglow://play/" + id)
                                                            }
                                                            startActivity(Intent.createChooser(share, "Share game challenge"))
                                                        }
                                                    }
                                                }
                                            }
                                        } catch (_: org.json.JSONException) { }
                                    }
                                }
                            }
                            loadUrl(entry(intent))
                        }
                    },
                    onRelease = { it.destroy(); if (arcade === it) arcade = null }
                )
                if (nativeNav.value) {
                    Row(Modifier.fillMaxWidth().background(Color(0xFF1B162C))) {
                        for ((tab, label) in listOf("home" to "Home", "discover" to "Discover", "saved" to "My Games", "profile" to "Profile")) {
                            Box(
                                Modifier.weight(1f).clickable {
                                    arcade?.evaluateJavascript("window.AfterglowNavigate?.('$tab')", null)
                                }.padding(vertical = 14.dp),
                                contentAlignment = androidx.compose.ui.Alignment.Center
                            ) {
                                BasicText(label, style = TextStyle(
                                    color = Color(0xFFECDFFF), fontSize = 13.sp, fontWeight = FontWeight.SemiBold
                                ))
                            }
                        }
                    }
                }
            }
        }
    }

    private fun entry(intent: Intent?): String {
        val uri = intent?.data
        val id = uri?.lastPathSegment
        return if (uri?.scheme == "afterglow" && uri.host == "play" && id in GAME_IDS)
            "$LOCAL_ORIGIN/assets/scroll.html#play=$id" else
            if (BuildConfig.CLUB_URL.isBlank()) "$LOCAL_ORIGIN/assets/scroll.html"
            else BuildConfig.CLUB_URL + "/scroll.html"
    }
    override fun onPause() { arcade?.onPause(); super.onPause() }
    override fun onResume() { super.onResume(); arcade?.onResume() }
}
