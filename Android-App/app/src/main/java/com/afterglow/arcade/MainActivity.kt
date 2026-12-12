package com.afterglow.arcade

import android.os.Bundle
import android.Manifest
import android.content.pm.PackageManager
import android.webkit.PermissionRequest
import android.content.Intent
import android.provider.Settings
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.webkit.WebChromeClient
import android.webkit.ValueCallback
import android.net.Uri
import android.media.AudioDeviceInfo
import android.media.AudioManager
import android.media.AudioAttributes
import android.media.Ringtone
import android.media.RingtoneManager
import android.util.Log
import android.graphics.Bitmap
import android.util.Base64
import java.io.ByteArrayOutputStream
import android.os.Build
import androidx.activity.result.contract.ActivityResultContracts
import android.webkit.WebSettings
import android.webkit.SslErrorHandler
import android.net.http.SslError
import android.webkit.WebResourceError
import android.webkit.WebResourceResponse
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.compose.BackHandler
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
    "firefly", "fakes", "comet", "harvest", "dock", "beat", "slide", "vault",
    "sudoku", "tic-tac-toe", "chess", "hidden-objects", "multiplication-master", "tower-stack",
    "2048", "block-puzzle", "water-sort", "word-connect", "match-three", "snake",
    "bubble-shooter", "connect-four", "color-flow")

class MainActivity : ComponentActivity() {
    private val playerDiagnosticPattern = Regex(
        "[a-z0-9-]{1,40} (player-open|sdk-init|player-controls|game-assets|rules|engine-registration|" +
            "console-script|console-open|engine-start-requested|engine-create|engine-start|first-frame|isolated-source|isolated-dispatch|isolated-return) " +
            "(ok|failed) [0-9]{1,6}ms [0-9]{1,5}x[0-9]{1,5} [0-9]{1,5}x[0-9]{1,5} " +
            "(none|Error|TypeError|ReferenceError|RangeError|TimeoutError|AbortError)( Phase failed)?"
    )
    private var arcade: WebView? = null
    private var backInFlight = false
    private val authImmersive = mutableStateOf(false)

    private fun setAuthImmersive(immersive: Boolean) {
        if (authImmersive.value == immersive) return
        authImmersive.value = immersive
        val controller = WindowCompat.getInsetsController(window, window.decorView)
        val bars = WindowInsetsCompat.Type.statusBars() or WindowInsetsCompat.Type.navigationBars()
        if (immersive) {
            controller.systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            controller.hide(bars)
        } else {
            controller.show(bars)
            controller.systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_DEFAULT
        }
    }

    private fun isTrustedShell(sourceOrigin: Uri): Boolean {
        val page = Uri.parse(arcade?.url.orEmpty())
        if (page.scheme != "https" || page.encodedAuthority != sourceOrigin.encodedAuthority) return false
        return (page.encodedAuthority == LOCAL_HOST && page.path == "/assets/scroll.html") ||
            (BuildConfig.CLUB_URL.isNotBlank() && page.encodedAuthority == Uri.parse(BuildConfig.CLUB_URL).encodedAuthority &&
                page.path == "/scroll.html")
    }
    private var previousAudioMode: Int? = null
    private var previousSpeaker = false

    @Suppress("DEPRECATION")
    private fun setCallAudioActive(active: Boolean) {
        val audio = getSystemService(AudioManager::class.java)
        if (active && previousAudioMode == null) {
            previousAudioMode = audio.mode
            if (Build.VERSION.SDK_INT < 31) previousSpeaker = audio.isSpeakerphoneOn
            audio.mode = AudioManager.MODE_IN_COMMUNICATION
        } else if (!active) {
            val mode = previousAudioMode ?: return
            if (Build.VERSION.SDK_INT >= 31) audio.clearCommunicationDevice()
            else audio.isSpeakerphoneOn = previousSpeaker
            audio.mode = mode
            previousAudioMode = null
        }
    }

    @Suppress("DEPRECATION")
    private fun setCallSpeaker(enabled: Boolean): Boolean {
        val audio = getSystemService(AudioManager::class.java)
        setCallAudioActive(true)
        if (Build.VERSION.SDK_INT >= 31) {
            val type = if (enabled) AudioDeviceInfo.TYPE_BUILTIN_SPEAKER else AudioDeviceInfo.TYPE_BUILTIN_EARPIECE
            val device = audio.availableCommunicationDevices.firstOrNull { it.type == type }
            if (device == null || !audio.setCommunicationDevice(device)) {
                audio.clearCommunicationDevice()
                return false
            }
            return enabled
        }
        audio.isSpeakerphoneOn = enabled
        return audio.isSpeakerphoneOn
    }
    private var callRingtone: Ringtone? = null

    private fun setCallRingtone(enabled: Boolean) {
        if (!enabled) {
            callRingtone?.stop()
            callRingtone = null
            return
        }
        if (callRingtone != null || !lifecycle.currentState.isAtLeast(androidx.lifecycle.Lifecycle.State.STARTED)) return
        val uri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE) ?: return
        val ringtone = RingtoneManager.getRingtone(this, uri) ?: return
        ringtone.audioAttributes = AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .build()
        if (Build.VERSION.SDK_INT >= 28) ringtone.isLooping = true
        callRingtone = ringtone
        ringtone.play()
    }

    private var mogPreviewOpen = false
    private var mogPreviewRequest = 0
    private fun reportIsolatedPlayer(requestId: Int, outcome: String) {
        arcade?.evaluateJavascript("window.KiroMogPreviewReturned?.($requestId,${JSONObject.quote(outcome)})", null)
    }

    private val mogPreview = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        mogPreviewOpen = false
        if (mogPreviewRequest == 0) arcade?.evaluateJavascript("window.KiroMogPreviewReturned?.()", null)
        else reportIsolatedPlayer(mogPreviewRequest, if (result.resultCode == RESULT_OK) "closed" else "failed")
        mogPreviewRequest = 0
    }

    private var takingAvatar = false
    private fun returnAvatarPhoto(jpeg: String? = null, error: String? = null) {
        takingAvatar = false
        if (isTrustedHostedPage()) {
            val value = jpeg?.let(JSONObject::quote) ?: "null"
            val failure = error?.let(JSONObject::quote) ?: "null"
            arcade?.evaluateJavascript("window.KiroAvatarPhotoResult?.($value,$failure)", null)
        }
    }
    private val avatarCamera = registerForActivityResult(ActivityResultContracts.TakePicturePreview()) { bitmap ->
        if (!takingAvatar) return@registerForActivityResult
        if (bitmap == null) {
            returnAvatarPhoto()
        } else {
            val encoded = ByteArrayOutputStream().use { cameraBytes ->
                if (bitmap.compress(Bitmap.CompressFormat.JPEG, 85, cameraBytes) && cameraBytes.size() <= 350_000)
                    Base64.encodeToString(cameraBytes.toByteArray(), Base64.NO_WRAP)
                else null
            }
            if (encoded == null) returnAvatarPhoto(error = "Could not prepare the camera photo.")
            else returnAvatarPhoto(jpeg = encoded)
        }
    }
    private fun openAvatarCamera() {
        if (!isTrustedHostedPage()) {
            takingAvatar = false
            return
        }
        try { avatarCamera.launch(null) }
        catch (_: Exception) { returnAvatarPhoto(error = "No camera app is available.") }
    }
    private val avatarCameraPermission = registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        notePermissionRequest(Manifest.permission.CAMERA)
        if (takingAvatar) {
            if (granted) openAvatarCamera()
            else returnAvatarPhoto(error = "Camera permission was denied. Allow access in device settings or choose from the library.")
        }
    }
    private fun isTrustedHostedPage(): Boolean {
        val page = Uri.parse(arcade?.url.orEmpty())
        val expected = Uri.parse(BuildConfig.CLUB_URL)
        return BuildConfig.CLUB_URL.isNotBlank() && page.scheme == "https" &&
            page.path == "/scroll.html" && page.encodedAuthority == expected.encodedAuthority
    }
    // Settings-only permission requests; the WebChromeClient call path remains authoritative.
    private var settingsPermissionInFlight = false
    private var settingsRequestedPermission: String? = null
    private val permissionHistory by lazy { getSharedPreferences("kiro_permission_history", MODE_PRIVATE) }
    private fun notePermissionRequest(permission: String) {
        permissionHistory.edit().putBoolean(permission, true).apply()
    }
    private fun permissionState(permission: String): String = when {
        checkSelfPermission(permission) == PackageManager.PERMISSION_GRANTED -> "granted"
        shouldShowRequestPermissionRationale(permission) -> "denied"
        permissionHistory.getBoolean(permission, false) -> "needs-settings"
        else -> "denied"
    }
    private fun publishPermissionState(error: String? = null) {
        if (!isTrustedHostedPage()) return
        val state = JSONObject().put("microphone", permissionState(Manifest.permission.RECORD_AUDIO))
            .put("camera", permissionState(Manifest.permission.CAMERA))
            .put("busy", settingsPermissionInFlight || mediaPermissionInFlight || takingAvatar)
        if (error != null) state.put("error", error)
        arcade?.evaluateJavascript("window.KiroPermissionStateChanged?.($state)", null)
    }
    private val settingsPermission = registerForActivityResult(ActivityResultContracts.RequestPermission()) {
        settingsRequestedPermission?.let { notePermissionRequest(it) }
        settingsRequestedPermission = null
        settingsPermissionInFlight = false
        publishPermissionState()
    }
    private fun openPermissionSettings() {
        if (!isTrustedHostedPage()) return
        if (settingsPermissionInFlight || mediaPermissionInFlight || takingAvatar) {
            publishPermissionState("Finish the current permission request first.")
            return
        }
        try {
            startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", packageName, null)))
        } catch (_: Exception) { publishPermissionState("Could not open Android settings.") }
    }
    private fun requestSettingsPermission(kind: String) {
        if (!isTrustedHostedPage()) return
        val permission = when (kind) {
            "microphone" -> Manifest.permission.RECORD_AUDIO
            "camera" -> Manifest.permission.CAMERA
            else -> return
        }
        if (settingsPermissionInFlight || mediaPermissionInFlight || mediaRequest != null || takingAvatar || photoCallback != null) {
            publishPermissionState("Finish the current permission request first.")
            return
        }
        when (permissionState(permission)) {
            "granted" -> publishPermissionState()
            "needs-settings" -> openPermissionSettings()
            else -> {
                settingsPermissionInFlight = true
                settingsRequestedPermission = permission
                publishPermissionState()
                try { settingsPermission.launch(permission) }
                catch (_: Exception) {
                    settingsRequestedPermission = null
                    settingsPermissionInFlight = false
                    publishPermissionState("Could not request permission. Open Android settings.")
                }
            }
        }
    }
    private var mediaRequest: PermissionRequest? = null
    private var mediaPermissionInFlight = false
    private val mediaPermissions = registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { results ->
        results.keys.forEach { notePermissionRequest(it) }
        mediaPermissionInFlight = false
        val request = mediaRequest
        mediaRequest = null
        if (request != null) {
            val allowed = trustedMedia(request) && request.resources.all { resource ->
                mediaPermission(resource)?.let { checkSelfPermission(it) == PackageManager.PERMISSION_GRANTED } == true
            }
            Log.i("KiroCall", if (allowed) "runtime-permission-granted" else "runtime-permission-denied")
            if (allowed) request.grant(request.resources) else request.deny()
        }
    }
    private fun mediaPermission(resource: String): String? = when(resource) {
        PermissionRequest.RESOURCE_AUDIO_CAPTURE -> Manifest.permission.RECORD_AUDIO
        PermissionRequest.RESOURCE_VIDEO_CAPTURE -> Manifest.permission.CAMERA
        else -> null
    }
    private fun trustedMedia(request: PermissionRequest): Boolean {
        val page = Uri.parse(arcade?.url.orEmpty())
        val origin = Uri.parse(BuildConfig.CLUB_URL)
        return BuildConfig.CLUB_URL.isNotBlank() && page.scheme == "https" && page.encodedAuthority == origin.encodedAuthority && page.path == "/scroll.html" && request.origin.scheme == "https" && request.origin.encodedAuthority == origin.encodedAuthority && request.resources.isNotEmpty() && request.resources.all { mediaPermission(it) != null }
    }
    private fun cancelMedia() { mediaRequest?.deny(); mediaRequest = null }
    private var photoCallback: ValueCallback<Array<Uri>>? = null
    private val photoPicker = registerForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
        val callback = photoCallback
        photoCallback = null
        val mime = uri?.let { runCatching { contentResolver.getType(it) }.getOrNull() }
        callback?.onReceiveValue(if (uri?.scheme == "content" && mime in setOf("image/jpeg", "image/png", "image/webp")) arrayOf(uri) else null)
    }
    private fun cancelPhoto() { photoCallback?.onReceiveValue(null); photoCallback = null }
    private val pageError = mutableStateOf(false)
    private val nativeTab = mutableStateOf<String?>(null)
    private val tabs = listOf(Triple("home", "⌂", "Home"), Triple("discover", "⌕", "Discover"), Triple("inbox", "✉", "Chats"), Triple("saved", "▱", "My Games"), Triple("profile", "◉", "Profile"))

    override fun onCreate(savedInstanceState: Bundle?) {
        val launchStart = android.os.SystemClock.elapsedRealtime()
        super.onCreate(savedInstanceState)
        setContent {
            BackHandler { goBack() }
            // The auth canvas is black. Fill the retained cutout/IME-safe area with
            // that same canvas so hidden system bars do not leave a visible strip.
            val shellBackground = if (authImmersive.value) Color.Black else Color(getColor(R.color.kiro_chrome_header))
            Column(Modifier.fillMaxSize().background(shellBackground).safeDrawingPadding().imePadding()) {
                AndroidView(
                    modifier = Modifier.fillMaxWidth().weight(1f),
                    factory = {
                        val loader = WebViewAssetLoader.Builder()
                            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(it)).build()
                        WebView(it).apply {
                            arcade = this
                            setBackgroundColor(getColor(R.color.kiro_chrome_header))
                            settings.javaScriptEnabled = true
                            settings.domStorageEnabled = true
                            settings.allowFileAccess = false
                            settings.allowContentAccess = false
                            settings.mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
                            settings.setGeolocationEnabled(false)
                            settings.setSupportMultipleWindows(false)
                            webChromeClient = object : WebChromeClient() {
                                override fun onPermissionRequest(request: PermissionRequest) {
                                    runOnUiThread {
                                        if (!trustedMedia(request) || mediaRequest != null || mediaPermissionInFlight || settingsPermissionInFlight || takingAvatar) {
                                            Log.i("KiroCall", "webview-permission-rejected")
                                            request.deny()
                                            return@runOnUiThread
                                        }
                                        val camera = request.resources.contains(PermissionRequest.RESOURCE_VIDEO_CAPTURE)
                                        Log.i("KiroCall", if (camera) "webview-camera-request" else "webview-microphone-request")
                                        val missing = request.resources.mapNotNull { mediaPermission(it) }.distinct()
                                            .filter { checkSelfPermission(it) != PackageManager.PERMISSION_GRANTED }
                                        if (missing.isEmpty()) {
                                            Log.i("KiroCall", "runtime-permission-already-granted")
                                            request.grant(request.resources)
                                        } else {
                                            mediaRequest = request
                                            mediaPermissionInFlight = true
                                            try { mediaPermissions.launch(missing.toTypedArray()) }
                                            catch (_: Exception) { mediaPermissionInFlight = false; cancelMedia() }
                                        }
                                    }
                                }
                                override fun onPermissionRequestCanceled(request: PermissionRequest) {
                                    runOnUiThread { if (mediaRequest === request) mediaRequest = null }
                                }
                                override fun onShowFileChooser(webView: WebView, callback: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean {
                                    val current = Uri.parse(webView.url.orEmpty())
                                    val expected = Uri.parse(BuildConfig.CLUB_URL)
                                    val allowed = BuildConfig.CLUB_URL.isNotBlank() && current.scheme == "https" && current.encodedAuthority == expected.encodedAuthority && current.path == "/scroll.html"
                                    val imageOnly = params.acceptTypes.isNotEmpty() && params.acceptTypes.all { it in setOf("image/jpeg", "image/png", "image/webp", "image/*") }
                                    if (!allowed || !imageOnly || params.mode != FileChooserParams.MODE_OPEN || params.isCaptureEnabled || photoCallback != null) { callback.onReceiveValue(null); return true }
                                    photoCallback = callback
                                    try { photoPicker.launch(androidx.activity.result.PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) } catch (_: Exception) { cancelPhoto() }
                                    return true
                                }
                            }
                            webViewClient = object : WebViewClient() {
                                private var firstCommit = true
                                override fun onPageCommitVisible(view: WebView, url: String) {
                                    if (BuildConfig.DEBUG && firstCommit) {
                                        firstCommit = false
                                        Log.d("KiroTiming", "firstCommitMs=" + (android.os.SystemClock.elapsedRealtime() - launchStart))
                                    }
                                }
                                override fun onPageStarted(view: WebView, url: String?, icon: android.graphics.Bitmap?) {
                                    cancelPhoto(); cancelMedia(); runCatching { setCallAudioActive(false); setCallRingtone(false) }
                                    nativeTab.value = null
                                    setAuthImmersive(false)
                                    pageError.value = false
                                }
                                override fun onPageFinished(view: WebView, url: String) {
                                    val parsed = android.net.Uri.parse(url)
                                    val isBundled = parsed.host == LOCAL_HOST && parsed.path == "/assets/scroll.html"
                                    val isHosted = BuildConfig.CLUB_URL.isNotBlank() &&
                                        parsed.authority == android.net.Uri.parse(BuildConfig.CLUB_URL).authority &&
                                        parsed.path == "/scroll.html"
                                    if (parsed.scheme == "https" && (isBundled || isHosted)) {
                                        if (isHosted && WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
                                            view.evaluateJavascript("window.KiroEnableNativePermissionSettings?.()", null)
                                        }
                                        view.evaluateJavascript("window.KiroSyncSystemBars?.();if(!window.KiroUsesWebNavigation)window.KiroEnableNativeNavigation?.();window.KiroEnableNativeGameShare?.();window.KiroEnableNativeMogPreview?.(${android.os.Build.VERSION.SDK_INT >= 28},1);window.KiroEnableNativeCalls?.();window.KiroEnableNativeSpeaker?.();window.KiroEnableNativeCallLifecycle?.();if(${packageManager.hasSystemFeature(PackageManager.FEATURE_CAMERA_ANY)})window.KiroEnableNativePhoto?.()", null)
                                    }
                                }
                                override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
                                    if (request.isForMainFrame) { pageError.value = true; setAuthImmersive(false) }
                                }
                                override fun onReceivedHttpError(view: WebView, request: WebResourceRequest, response: WebResourceResponse) {
                                    if (request.isForMainFrame) { pageError.value = true; setAuthImmersive(false) }
                                }
                                override fun onReceivedSslError(view: WebView, handler: SslErrorHandler, error: SslError) {
                                    handler.cancel()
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
                                WebViewCompat.addWebMessageListener(this, "gameHost", setOf(LOCAL_ORIGIN, BuildConfig.CLUB_URL).filter { it.isNotBlank() }.toSet()) {
                                    _, message, sourceOrigin, isMainFrame, _ ->
                                    if (isMainFrame && sourceOrigin.scheme == "https") {
                                        try {
                                            val data = message.data ?: return@addWebMessageListener
                                            if (data.length <= 245000) {
                                                val preview = JSONObject(data)
                                                if (preview.optString("type") == "mog:preview") {
                                                    val hosted = BuildConfig.CLUB_URL.isNotBlank() && sourceOrigin.encodedAuthority == Uri.parse(BuildConfig.CLUB_URL).encodedAuthority
                                                    val bundled = sourceOrigin.scheme == "https" && sourceOrigin.host == LOCAL_HOST
                                                    val html = preview.optString("html")
                                                    val version = preview.optInt("playerVersion", 0)
                                                    val id = preview.optInt("requestId", 0)
                                                    if (version != 0 && (version != 1 || id <= 0)) return@addWebMessageListener
                                                    if (!(hosted || bundled) || Build.VERSION.SDK_INT < 28 ||
                                                        html.toByteArray(Charsets.UTF_8).size > 120000 || html.isBlank() || mogPreviewOpen) {
                                                        if (id > 0) reportIsolatedPlayer(id, "failed")
                                                        return@addWebMessageListener
                                                    }
                                                    val open = Intent(this@MainActivity, MogPreviewActivity::class.java)
                                                        .putExtra(MogPreviewActivity.EXTRA_SOURCE, html)
                                                        .putExtra(MogPreviewActivity.EXTRA_TITLE, preview.optString("title").take(100))
                                                    mogPreviewOpen = true
                                                    mogPreviewRequest = id
                                                    try {
                                                        mogPreview.launch(open)
                                                        if (version == 1) reportIsolatedPlayer(id, "opened")
                                                    } catch (_: Exception) {
                                                        mogPreviewOpen = false
                                                        mogPreviewRequest = 0
                                                        if (id > 0) reportIsolatedPlayer(id, "failed")
                                                        else arcade?.evaluateJavascript("window.KiroMogPreviewReturned?.()", null)
                                                    }
                                                    return@addWebMessageListener
                                                }
                                            }
                                            if (data.length <= 2048) {
                                                val evt = JSONObject(data)
                                                // Preview-only data. Never treat a WebView event as reward proof.
                                                when (evt.optString("type")) {
                                                    "player:diagnostic" -> {
                                                        val line = evt.optString("line")
                                                        if (BuildConfig.DEBUG && playerDiagnosticPattern.matches(line)) {
                                                            Log.i("KiroPlayer", line)
                                                        }
                                                    }
                                                    "call:ringtone" -> {
                                                        val expected = Uri.parse(BuildConfig.CLUB_URL)
                                                        if (isTrustedHostedPage() && sourceOrigin.encodedAuthority == expected.encodedAuthority) {
                                                            runCatching { setCallRingtone(evt.optBoolean("enabled")) }
                                                        }
                                                    }
                                                    "call:audio-session" -> {
                                                        val expected = Uri.parse(BuildConfig.CLUB_URL)
                                                        if (isTrustedHostedPage() && sourceOrigin.encodedAuthority == expected.encodedAuthority) {
                                                            runCatching { setCallAudioActive(evt.optBoolean("active")) }
                                                        }
                                                    }
                                                    "call:audio-route" -> {
                                                        val expected = Uri.parse(BuildConfig.CLUB_URL)
                                                        if (isTrustedHostedPage() && sourceOrigin.encodedAuthority == expected.encodedAuthority) {
                                                            val speaker = runCatching { setCallSpeaker(evt.optBoolean("speaker")) }.getOrDefault(false)
                                                            Log.i("KiroCall", if (speaker) "speaker-route-active" else "normal-route-active")
                                                            arcade?.evaluateJavascript("window.KiroNativeAudioRouteChanged?.($speaker)", null)
                                                        }
                                                    }
                                                    "permission:state", "permission:request", "permission:settings" -> {
                                                        val expected = Uri.parse(BuildConfig.CLUB_URL)
                                                        if (isTrustedHostedPage() && sourceOrigin.encodedAuthority == expected.encodedAuthority) {
                                                            when (evt.optString("type")) {
                                                                "permission:state" -> publishPermissionState()
                                                                "permission:request" -> requestSettingsPermission(evt.optString("kind"))
                                                                "permission:settings" -> openPermissionSettings()
                                                            }
                                                        }
                                                    }
                                                    "profile:take-photo" -> {
                                                        val expected = Uri.parse(BuildConfig.CLUB_URL)
                                                        if (isTrustedHostedPage() && sourceOrigin.encodedAuthority == expected.encodedAuthority && !takingAvatar) {
                                                            if (mediaRequest != null || mediaPermissionInFlight || settingsPermissionInFlight) {
                                                                returnAvatarPhoto(error = "Finish the call permission request before taking a photo.")
                                                            } else {
                                                                takingAvatar = true
                                                                if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) openAvatarCamera()
                                                                else avatarCameraPermission.launch(Manifest.permission.CAMERA)
                                                            }
                                                        }
                                                    }
                                                    "shell:system-bars" -> {
                                                        if (!pageError.value && isTrustedShell(sourceOrigin)) {
                                                            when (evt.optString("mode")) {
                                                                "immersive" -> setAuthImmersive(true)
                                                                "normal" -> setAuthImmersive(false)
                                                            }
                                                        }
                                                    }
                                                    "shell:route" -> {
                                                        val tab = evt.optString("route")
                                                        nativeTab.value = if (tab in listOf("home", "discover", "saved", "profile", "mog", "inbox")) tab else null
                                                    }
                                                    "session:end" -> android.util.Log.d("Kiro", "Preview score: " + evt.optInt("score", 0))
                                                    "share:game" -> {
                                                        val id = evt.optString("gameId")
                                                        val hostedOrigin = BuildConfig.CLUB_URL.isNotBlank() && sourceOrigin.encodedAuthority == Uri.parse(BuildConfig.CLUB_URL).encodedAuthority
                                                        if ((sourceOrigin.host == LOCAL_HOST || hostedOrigin) && id in GAME_IDS) {
                                                            val share = Intent(Intent.ACTION_SEND).apply {
                                                                type = "text/plain"
                                                                putExtra(Intent.EXTRA_TEXT, if (hostedOrigin) "Play on Kiro: " + BuildConfig.CLUB_URL + "/scroll.html#play=" + id else "Play my Kiro challenge (with the preview app installed): kiro://play/" + id)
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
                    onRelease = { if (arcade === it) { cancelPhoto(); arcade = null }; it.destroy() }
                )
                if (pageError.value) {
                    Column(Modifier.fillMaxWidth().background(Color(getColor(R.color.kiro_settings_field))).padding(16.dp)) {
                        BasicText("Kiro couldn’t load. Check your connection and try again.",
                            style = TextStyle(color = Color.White, fontSize = 16.sp))
                        BasicText("Retry", Modifier.clickable { arcade?.loadUrl(entry(intent)) }.padding(vertical = 12.dp),
                            style = TextStyle(color = Color(getColor(R.color.kiro_auth_outline)), fontSize = 16.sp, fontWeight = FontWeight.Bold))
                    }
                }
                if (nativeTab.value != null) {
                    Row(Modifier.fillMaxWidth().background(Color(getColor(R.color.kiro_chrome_bar)))) {
                        for ((tab, icon, label) in tabs) {
                            Box(
                                Modifier.weight(1f).clickable {
                                    arcade?.evaluateJavascript("window.KiroNavigate?.('$tab')", null)
                                }.padding(vertical = 14.dp),
                                contentAlignment = androidx.compose.ui.Alignment.Center
                            ) {
                                Column(horizontalAlignment = androidx.compose.ui.Alignment.CenterHorizontally) {
                                    val selected = tab == nativeTab.value || (tab == "profile" && nativeTab.value == "mog")
                                    val tint = if (selected) Color(getColor(R.color.kiro_auth_outline)) else Color(0xFFC6C2CF)
                                    BasicText(icon, style = TextStyle(color = tint, fontSize = 18.sp))
                                    BasicText(label, style = TextStyle(
                                        color = tint, fontSize = 12.sp, fontWeight = if (selected) FontWeight.Bold else FontWeight.Normal
                                    ))
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    private fun goBack() {
        if (backInFlight) return
        val web = arcade
        if (web == null) {
            leaveApp()
            return
        }
        backInFlight = true
        web.evaluateJavascript("(typeof window.KiroBack === 'function' && window.KiroBack())") { result ->
            backInFlight = false
            if (isFinishing || isDestroyed || arcade !== web) return@evaluateJavascript
            if (result != "true") {
                if (web.canGoBack()) web.goBack() else leaveApp()
            }
        }
    }

    private fun leaveApp() {
        if (!isTaskRoot || !moveTaskToBack(false)) finish()
    }

    private fun entry(intent: Intent?): String {
        val uri = intent?.data
        val id = uri?.lastPathSegment
        return if (uri?.scheme in setOf("kiro", "afterglow") && uri?.host == "play" && uri.pathSegments.size == 1 && id in GAME_IDS)
            (if (BuildConfig.CLUB_URL.isBlank()) "$LOCAL_ORIGIN/assets" else BuildConfig.CLUB_URL) + "/scroll.html#play=$id" else
            if (BuildConfig.CLUB_URL.isBlank()) "$LOCAL_ORIGIN/assets/scroll.html"
            else BuildConfig.CLUB_URL + "/scroll.html"
    }
    override fun onStop() {
        runCatching { setCallRingtone(false) }
        if (!mediaPermissionInFlight && !settingsPermissionInFlight && isTrustedHostedPage()) {
            arcade?.evaluateJavascript("window.KiroNativeCallBackgrounded?.()", null)
        }
        super.onStop()
    }
    override fun onDestroy() {
        cancelPhoto()
        cancelMedia()
        runCatching { setCallRingtone(false); setCallAudioActive(false) }
        super.onDestroy()
    }
    override fun onPause() { arcade?.onPause(); super.onPause() }
    override fun onResume() {
        super.onResume(); arcade?.onResume()
        publishPermissionState()
    }
}
