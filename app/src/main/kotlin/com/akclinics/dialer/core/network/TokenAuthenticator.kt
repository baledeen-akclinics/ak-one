package com.akclinics.dialer.core.network

import com.akclinics.dialer.core.common.ApplicationScope
import com.akclinics.dialer.core.common.DispatcherProvider
import com.akclinics.dialer.core.security.SecureSessionManager
import com.akclinics.dialer.core.security.SessionEvent
import com.akclinics.dialer.core.security.SessionEvents
import com.akclinics.dialer.data.remote.api.AuthRefreshApi
import com.akclinics.dialer.data.remote.dto.RefreshTokenRequestDto
import com.akclinics.dialer.data.remote.dto.TokenResponseDto
import dagger.Lazy
import java.io.IOException
import java.time.Clock
import java.time.Instant
import javax.inject.Inject
import javax.inject.Singleton
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.future.future
import kotlinx.serialization.SerializationException
import okhttp3.Authenticator
import okhttp3.Request
import okhttp3.Response
import okhttp3.Route
import timber.log.Timber

/**
 * Handles `401` on authenticated requests with a single-flight `POST /auth/refresh` (harness Pass 0.1.2,
 * guardrails §6):
 *
 * * Only one refresh runs at a time; requests that failed with an already-replaced token simply retry with the
 *   current one.
 * * The rotated refresh token is persisted before any request retries (Passport revokes the previous one).
 * * A refresh rejected with `401` clears the session and emits [SessionEvent.AuthExpired].
 * * Network errors, `429` and `5xx` keep the session and give up on this request; `429` is never retried.
 *
 * OkHttp calls this on its own worker thread, so waiting for the DataStore write here does not block the UI.
 */
@Singleton
class TokenAuthenticator @Inject constructor(
    private val refreshApi: Lazy<AuthRefreshApi>,
    private val sessionManager: SecureSessionManager,
    private val sessionEvents: SessionEvents,
    @param:ApplicationScope private val applicationScope: CoroutineScope,
    private val dispatchers: DispatcherProvider,
    private val clock: Clock,
) : Authenticator {

    private val refreshLock = Any()

    override fun authenticate(route: Route?, response: Response): Request? {
        val failedRequest = response.request
        if (NetworkConstants.isAnonymousAuthPath(failedRequest.url.encodedPath)) return null
        if (response.attemptCount() > MAX_ATTEMPTS) return null

        val failedToken = failedRequest.header(NetworkConstants.HEADER_AUTHORIZATION)
            ?.removePrefix(NetworkConstants.BEARER_PREFIX)

        synchronized(refreshLock) {
            val session = sessionManager.cachedSession() ?: return null
            if (session.accessToken != failedToken) {
                // Another request already refreshed while this one was in flight.
                return failedRequest.withBearer(session.accessToken)
            }
            return when (val outcome = refresh(session.refreshToken)) {
                is RefreshOutcome.Refreshed -> {
                    val stored = persistTokens(outcome.tokens)
                    if (stored) failedRequest.withBearer(outcome.tokens.accessToken) else null
                }
                RefreshOutcome.Rejected -> {
                    expireSession()
                    null
                }
                RefreshOutcome.Unavailable -> null
            }
        }
    }

    private fun refresh(refreshToken: String): RefreshOutcome {
        val response = try {
            refreshApi.get().refresh(RefreshTokenRequestDto(refreshToken)).execute()
        } catch (io: IOException) {
            Timber.w(io, "Token refresh failed: network")
            return RefreshOutcome.Unavailable
        } catch (malformed: SerializationException) {
            Timber.w(malformed, "Token refresh failed: malformed response")
            return RefreshOutcome.Unavailable
        }
        val tokens = response.body()?.takeIf { it.status }?.data
        return when {
            response.isSuccessful && tokens != null -> RefreshOutcome.Refreshed(tokens)
            response.code() == NetworkConstants.HTTP_UNAUTHORIZED -> RefreshOutcome.Rejected
            else -> RefreshOutcome.Unavailable
        }
    }

    private fun persistTokens(tokens: TokenResponseDto): Boolean {
        val expiresAt = Instant.now(clock).plusSeconds(tokens.expiresIn)
        return applicationScope.future(dispatchers.io) {
            sessionManager.updateTokens(tokens.accessToken, tokens.refreshToken, expiresAt)
        }.get()
    }

    private fun expireSession() {
        applicationScope.future(dispatchers.io) { sessionManager.clearSession() }.get()
        sessionEvents.emit(SessionEvent.AuthExpired)
    }

    private fun Request.withBearer(accessToken: String): Request = newBuilder()
        .header(NetworkConstants.HEADER_AUTHORIZATION, NetworkConstants.BEARER_PREFIX + accessToken)
        .build()

    private fun Response.attemptCount(): Int {
        var count = 1
        var prior = priorResponse
        while (prior != null) {
            count++
            prior = prior.priorResponse
        }
        return count
    }

    private sealed interface RefreshOutcome {
        data class Refreshed(val tokens: TokenResponseDto) : RefreshOutcome
        data object Rejected : RefreshOutcome
        data object Unavailable : RefreshOutcome
    }

    private companion object {
        const val MAX_ATTEMPTS = 2
    }
}
