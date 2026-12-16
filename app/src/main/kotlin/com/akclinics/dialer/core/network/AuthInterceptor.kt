package com.akclinics.dialer.core.network

import com.akclinics.dialer.core.security.SecureSessionManager
import javax.inject.Inject
import javax.inject.Singleton
import okhttp3.Interceptor
import okhttp3.Response

/**
 * Adds `Authorization: Bearer <access_token>` to every request except `auth/login` and `auth/refresh`
 * (harness Pass 0.1.2). Reads the in-memory session snapshot, so it never blocks on disk.
 * `X-Device-Id` is not part of the live contract (gap G-05) and is not sent.
 */
@Singleton
class AuthInterceptor @Inject constructor(
    private val sessionManager: SecureSessionManager,
) : Interceptor {

    override fun intercept(chain: Interceptor.Chain): Response {
        val request = chain.request()
        if (NetworkConstants.isAnonymousAuthPath(request.url.encodedPath) ||
            request.header(NetworkConstants.HEADER_AUTHORIZATION) != null
        ) {
            return chain.proceed(request)
        }
        val accessToken = sessionManager.cachedSession()?.accessToken ?: return chain.proceed(request)
        return chain.proceed(
            request.newBuilder()
                .header(NetworkConstants.HEADER_AUTHORIZATION, NetworkConstants.BEARER_PREFIX + accessToken)
                .build(),
        )
    }
}
