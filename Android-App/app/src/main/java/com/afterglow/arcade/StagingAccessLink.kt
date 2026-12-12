package com.afterglow.arcade

import java.net.URI

internal object StagingAccessLink {
    private val queryShape = Regex("_vercel_share=[A-Za-z0-9_-]{16,256}")
    fun isExactPreview(origin: String): Boolean {
        val uri = runCatching { URI.create(origin) }.getOrNull() ?: return false
        val host = uri.host ?: return false
        return uri.scheme == "https" && host.matches(Regex("[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\\.vercel\\.app")) &&
            origin == "https://$host"
    }
    fun isCleanPage(origin: String, input: String): Boolean {
        if (!isExactPreview(origin)) return false
        val page = runCatching { URI.create(input) }.getOrNull() ?: return false
        return page.scheme == "https" && "https://" + page.rawAuthority == origin &&
            page.rawPath == "/scroll.html" && page.rawQuery == null &&
            (page.rawFragment == null || Regex("play=[a-z0-9-]{1,64}").matches(page.rawFragment))
    }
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
