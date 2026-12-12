import java.net.URI
plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
}
val clubUrl = providers.gradleProperty("kiroClubUrl").orElse(providers.gradleProperty("afterglowClubUrl")).orElse("").get()
if (clubUrl.isNotEmpty()) {
    val uri = URI(clubUrl)
    require(uri.scheme == "https" && uri.host != null && uri.userInfo == null &&
        (uri.path.isNullOrEmpty() || uri.path == "/") && uri.query == null && uri.fragment == null &&
        clubUrl.matches(Regex("https://[A-Za-z0-9.-]+(:[0-9]+)?/?"))) {
        "kiroClubUrl must be the HTTPS origin of your own Firebase Hosting site."
    }
}
if (providers.gradleProperty("kiroRequireFirebase").orNull == "true") {
    require(clubUrl.isNotBlank()) { "A connected Kiro build requires -PkiroClubUrl=<verified Firebase Hosting origin>." }
}
val emailQa = providers.gradleProperty("kiroEmailQa").orNull == "true"
val protectedPreview = providers.gradleProperty("kiroProtectedPreview").orNull == "true"
if (protectedPreview) require(!emailQa && URI(clubUrl).host?.matches(Regex("[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\\.vercel\\.app")) == true && URI(clubUrl).port == -1) {
    "Kiro protected preview requires an exact HTTPS Vercel preview origin and the standard launcher."
}
if (emailQa) require(URI(clubUrl).host?.endsWith(".vercel.app") == true) {
    "Kiro Email QA requires an exact HTTPS Vercel preview origin."
}
// Public builds are explicit: never ship a debug-signed or staging-connected APK.
val publicRelease = providers.gradleProperty("kiroPublicRelease").orNull == "true"
val publicSigning = listOf("KIRO_RELEASE_KEYSTORE", "KIRO_RELEASE_STORE_PASSWORD",
    "KIRO_RELEASE_KEY_ALIAS", "KIRO_RELEASE_KEY_PASSWORD").associateWith {
    providers.environmentVariable(it).orNull?.takeIf(String::isNotBlank)
}
if (publicRelease) {
    require(!emailQa && !protectedPreview && clubUrl.isNotBlank()) {
        "A public release requires a stable production HTTPS origin and cannot target a QA player."
    }
    val host = URI(clubUrl).host.lowercase()
    require(!host.startsWith("kiro-app-staging") && !host.startsWith("kiro-spark-trial") &&
        host != "localhost" && !host.endsWith(".local")) {
        "A public release cannot use a Kiro staging or local origin."
    }
    require(publicSigning.values.all { it != null } &&
        file(publicSigning.getValue("KIRO_RELEASE_KEYSTORE")!!).isFile) {
        "Configure the owner-controlled release keystore and signing environment first."
    }
}
android {
    namespace = "com.afterglow.arcade"
    compileSdk = 35
    defaultConfig {
        applicationId = "com.afterglow.arcade"
        minSdk = 24
        targetSdk = 35
        if (emailQa) applicationIdSuffix = ".staging.verify"
        else if (protectedPreview) applicationIdSuffix = ".staging.games"
        versionCode = if (emailQa || protectedPreview) 6 else 4
        versionName = if (emailQa || protectedPreview) "0.2.4-staging" else "0.2.2"
        manifestPlaceholders["kiroAppLabel"] = if (emailQa) "Kiro Email QA" else if (protectedPreview) "Kiro Games QA" else "Kiro"
        manifestPlaceholders["standardLauncherEnabled"] = (!emailQa).toString()
        manifestPlaceholders["emailQaLauncherEnabled"] = emailQa.toString()
        buildConfigField("boolean", "PROTECTED_PREVIEW", protectedPreview.toString())
        buildConfigField("String", "CLUB_URL", "\"" + clubUrl.trimEnd('/') + "\"")
    }
    if (publicRelease) {
        signingConfigs.create("publicRelease") {
            storeFile = file(publicSigning.getValue("KIRO_RELEASE_KEYSTORE")!!)
            storePassword = publicSigning.getValue("KIRO_RELEASE_STORE_PASSWORD")!!
            keyAlias = publicSigning.getValue("KIRO_RELEASE_KEY_ALIAS")!!
            keyPassword = publicSigning.getValue("KIRO_RELEASE_KEY_PASSWORD")!!
        }
        buildTypes.getByName("release").signingConfig = signingConfigs.getByName("publicRelease")
    }
    sourceSets.getByName("main").assets.srcDirs(
        "../../Games/assets", "../../Game-SDK/assets", "../../AI-Game-Builder/assets"
    )
    buildFeatures { compose = true; buildConfig = true }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
}
dependencies {
    implementation("androidx.activity:activity-compose:1.10.1")
    implementation("androidx.compose.ui:ui:1.7.8")
    implementation("androidx.compose.foundation:foundation:1.7.8")
    implementation("androidx.webkit:webkit:1.12.1")
}
