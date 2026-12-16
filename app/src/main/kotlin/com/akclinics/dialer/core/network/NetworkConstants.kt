package com.akclinics.dialer.core.network

internal object NetworkConstants {
    const val HEADER_AUTHORIZATION = "Authorization"
    const val BEARER_PREFIX = "Bearer "
    const val CONTENT_TYPE_JSON = "application/json"

    const val PATH_LOGIN = "auth/login"
    const val PATH_REFRESH = "auth/refresh"

    const val DEFAULT_TIMEOUT_SECONDS = 30L
    const val UPLOAD_WRITE_TIMEOUT_SECONDS = 120L

    const val HTTP_UNAUTHORIZED = 401

    /** Requests that must never carry a bearer token or trigger a refresh. */
    fun isAnonymousAuthPath(encodedPath: String): Boolean =
        encodedPath.endsWith(PATH_LOGIN) || encodedPath.endsWith(PATH_REFRESH)
}
