package com.akclinics.dialer.core.network

import androidx.datastore.core.DataStore
import app.cash.turbine.test
import com.akclinics.dialer.core.common.DispatcherProvider
import com.akclinics.dialer.core.security.AuthSession
import com.akclinics.dialer.core.security.SecureSessionManager
import com.akclinics.dialer.core.security.SecureStoreData
import com.akclinics.dialer.core.security.SessionEvent
import com.akclinics.dialer.core.security.SessionEvents
import com.akclinics.dialer.core.security.SessionUser
import com.akclinics.dialer.data.remote.api.AuthRefreshApi
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.Json
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Before
import org.junit.Test
import retrofit2.Retrofit
import retrofit2.converter.kotlinx.serialization.asConverterFactory

/**
 * Verifies the refresh flow against a real OkHttp stack and an in-memory DataStore.
 */
class TokenAuthenticatorTest {

    private val json = Json { ignoreUnknownKeys = true; encodeDefaults = true; explicitNulls = false }
    private val server = MockWebServer()
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val dispatchers = object : DispatcherProvider {
        override val main: CoroutineDispatcher = Dispatchers.IO
        override val io: CoroutineDispatcher = Dispatchers.IO
        override val default: CoroutineDispatcher = Dispatchers.IO
    }
    private val clock = Clock.fixed(Instant.parse("2026-12-16T10:00:00Z"), ZoneOffset.UTC)

    private lateinit var sessionManager: SecureSessionManager
    private lateinit var sessionEvents: SessionEvents
    private lateinit var client: OkHttpClient

    @Before
    fun setUp() {
        server.start()
        val dataStore: DataStore<SecureStoreData> = InMemoryDataStore(SecureStoreData())
        sessionManager = SecureSessionManager(dataStore, dispatchers, scope)
        sessionEvents = SessionEvents()
        val refreshApi = Retrofit.Builder()
            .baseUrl(server.url("/api/v1/"))
            .client(OkHttpClient())
            .addConverterFactory(json.asConverterFactory("application/json".toMediaType()))
            .build()
            .create(AuthRefreshApi::class.java)
        val authenticator = TokenAuthenticator(
            refreshApi = { refreshApi },
            sessionManager = sessionManager,
            sessionEvents = sessionEvents,
            applicationScope = scope,
            dispatchers = dispatchers,
            clock = clock,
        )
        client = OkHttpClient.Builder()
            .addInterceptor(AuthInterceptor(sessionManager))
            .authenticator(authenticator)
            .build()
    }

    @After
    fun tearDown() {
        server.shutdown()
        scope.cancel()
    }

    private suspend fun signIn(accessToken: String = "access-1", refreshToken: String = "refresh-1") {
        sessionManager.currentSession()
        sessionManager.saveSession(
            AuthSession(
                accessToken = accessToken,
                refreshToken = refreshToken,
                accessTokenExpiresAtEpochSeconds = 0,
                user = SessionUser(1, "Agent", "agent@akclinics.com", false, true, listOf("Telecaller"), emptyList()),
            ),
        )
    }

    private fun get(path: String = "/api/v1/leads/lead-statuses"): Int =
        client.newCall(Request.Builder().url(server.url(path)).build()).execute().use { it.code }

    private fun tokenBody(access: String, refresh: String) =
        """{"status":true,"code":200,"message":"OK","data":{"access_token":"$access","refresh_token":"$refresh","token_type":"Bearer","expires_in":3600}}"""

    @Test
    fun expiredAccessToken_refreshesOnce_persistsRotatedTokens_andRetries() = runTest {
        signIn()
        server.enqueue(MockResponse().setResponseCode(401))
        server.enqueue(MockResponse().setBody(tokenBody("access-2", "refresh-2")))
        server.enqueue(MockResponse().setBody("""{"status":true,"code":200,"message":"OK","data":[]}"""))

        assertEquals(200, get())

        assertEquals("Bearer access-1", server.takeRequest().getHeader("Authorization"))
        val refreshRequest = server.takeRequest()
        assertEquals("/api/v1/auth/refresh", refreshRequest.path)
        assertNull(refreshRequest.getHeader("Authorization"))
        assertEquals("""{"refresh_token":"refresh-1"}""", refreshRequest.body.readUtf8())
        assertEquals("Bearer access-2", server.takeRequest().getHeader("Authorization"))

        val stored = sessionManager.currentSession()
        assertEquals("refresh-2", stored?.refreshToken)
        assertEquals(clock.instant().plusSeconds(3600).epochSecond, stored?.accessTokenExpiresAtEpochSeconds)
    }

    @Test
    fun rejectedRefreshToken_clearsSession_andEmitsAuthExpired() = runTest {
        signIn()
        server.enqueue(MockResponse().setResponseCode(401))
        server.enqueue(MockResponse().setResponseCode(401).setBody("""{"status":false,"code":401,"message":"Invalid","data":{}}"""))

        sessionEvents.flow.test {
            assertEquals(401, get())
            assertEquals(SessionEvent.AuthExpired, awaitItem())
        }
        assertNull(sessionManager.currentSession())
        assertEquals(2, server.requestCount)
    }

    @Test
    fun refreshServerError_keepsSession_andDoesNotRetry() = runTest {
        signIn()
        server.enqueue(MockResponse().setResponseCode(401))
        server.enqueue(MockResponse().setResponseCode(500))

        assertEquals(401, get())

        assertEquals("refresh-1", sessionManager.currentSession()?.refreshToken)
        assertEquals(2, server.requestCount)
    }

    @Test
    fun requestWithStaleToken_retriesWithCurrentToken_withoutRefreshing() = runTest {
        signIn(accessToken = "access-2", refreshToken = "refresh-2")
        server.enqueue(MockResponse().setResponseCode(401))
        server.enqueue(MockResponse().setBody("""{"status":true,"code":200,"message":"OK","data":[]}"""))

        val code = client.newCall(
            Request.Builder().url(server.url("/api/v1/leads/lead-statuses"))
                .header("Authorization", "Bearer access-1")
                .build(),
        ).execute().use { it.code }

        assertEquals(200, code)
        server.takeRequest()
        assertEquals("Bearer access-2", server.takeRequest().getHeader("Authorization"))
        assertEquals(2, server.requestCount)
    }

    @Test
    fun loginRequest_neverTriggersRefresh() = runTest {
        signIn()
        server.enqueue(MockResponse().setResponseCode(401))

        assertEquals(401, get("/api/v1/auth/login"))

        assertNull(server.takeRequest().getHeader("Authorization"))
        assertEquals(1, server.requestCount)
    }

    /** Test-only DataStore: same model, in memory, no encryption (Tink and DataStore file moves need Android). */
    private class InMemoryDataStore<T>(initial: T) : DataStore<T> {
        private val state = MutableStateFlow(initial)
        private val mutex = Mutex()

        override val data: Flow<T> = state

        override suspend fun updateData(transform: suspend (t: T) -> T): T =
            mutex.withLock { transform(state.value).also { state.value = it } }
    }
}
