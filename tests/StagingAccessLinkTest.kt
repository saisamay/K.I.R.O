package com.afterglow.arcade

fun main() {
    val origin = "https://kiro-preview-sentinel.vercel.app"
    val query = "_vercel_share=FAKE_TEST_TOKEN_1234567890"
    val accepted = "$origin/scroll.html?$query"
    check(StagingAccessLink.isExactPreview(origin))
    for (suffix in listOf("", "/", "/scroll.html")) {
        check(StagingAccessLink.validated(origin, "  $origin$suffix?$query  ") == accepted)
    }
    for (candidate in listOf(
        "https://other-preview.vercel.app/?$query",
        "http://kiro-preview-sentinel.vercel.app/?$query",
        "$origin:443/?$query",
        "https://kiro-preview-sentinel.vercel.app@other.vercel.app/?$query",
        "$origin/other?$query",
        "$origin/%73croll.html?$query",
        "$origin/?$query&other=bad",
        "$origin/?$query&$query",
        "$origin/?$query#secret",
        "$origin/?_vercel_share=too-short",
    )) check(StagingAccessLink.validated(origin, candidate) == null)
    for (candidate in listOf(
        origin + "/",
        origin + ":443",
        "https://example.com",
        "https://nested.kiro-preview-sentinel.vercel.app",
        "https://kiro-preview-sentinel.vercel.app.example.com",
        "https://kiro-preview-sentinel.vercel.app@other.vercel.app",
    )) check(!StagingAccessLink.isExactPreview(candidate))
    check(StagingAccessLink.isCleanPage(origin, "$origin/scroll.html"))
    check(StagingAccessLink.isCleanPage(origin, "$origin/scroll.html#play=chess"))
    check(!StagingAccessLink.isCleanPage(origin, accepted))
    check(!StagingAccessLink.isCleanPage(origin, "$origin/scroll.html#anything-else"))
    check(!StagingAccessLink.isCleanPage(origin, "https://other-preview.vercel.app/scroll.html"))
    println("PASS: exact protected origin, clean shell/deep-link handling and no alternate share-link authorities or paths")
}
