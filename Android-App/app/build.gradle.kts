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
if (emailQa) require(URI(clubUrl).host?.endsWith(".vercel.app") == true) {
    "Kiro Email QA requires an exact HTTPS Vercel preview origin."
}
android {
    namespace = "com.afterglow.arcade"
    compileSdk = 35
    defaultConfig {
        applicationId = "com.afterglow.arcade"
        minSdk = 24
        targetSdk = 35
        if (emailQa) applicationIdSuffix = ".staging.verify"
        versionCode = if (emailQa) 6 else 4
        versionName = if (emailQa) "0.2.4-staging" else "0.2.2"
        manifestPlaceholders["kiroAppLabel"] = if (emailQa) "Kiro Email QA" else "Kiro"
        manifestPlaceholders["standardLauncherEnabled"] = (!emailQa).toString()
        manifestPlaceholders["emailQaLauncherEnabled"] = emailQa.toString()
        buildConfigField("String", "CLUB_URL", "\"" + clubUrl.trimEnd('/') + "\"")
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
