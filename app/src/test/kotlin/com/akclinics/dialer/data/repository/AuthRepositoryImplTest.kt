package com.akclinics.dialer.data.repository

import com.akclinics.dialer.core.common.DispatcherProvider
import com.akclinics.dialer.core.network.AuthInterceptor
import com.akclinics.dialer.core.network.NetworkErrorMapper
import com.akclinics.dialer.core.security.AuthSession
import com.akclinics.dialer.core.security.SecureSessionManager
import com.akclinics.dialer.core.security.SecureStoreData
import com.akclinics.dialer.core.security.SessionUser
import com.akclinics.dialer.data.local.LocalDataCleaner
import com.akclinics.dialer.data.remote.api.AuthApi
import com.akclinics.dialer.domain.model.DomainError
import com.akclinics.dialer.domain.model.DomainResult
import com.akclinics.dialer.testutil.InMemoryDataStore
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.Json
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import retrofit2.Retrofit
import retrofit2.converter.kotlinx.serialization.asConverterFactory

/** Auth flows against the live contract shapes (`CRM_API_v1.md` §3.1) served by MockWebServer. */
class AuthRepositoryImplTest {

    private val json = Json { ignoreUnknownKeys = true; encodeDefaults = true; explicitNulls = false }
    private val server = MockWebServer()
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val dispatchers = object : DispatcherProvider {
        override val main: CoroutineDispatcher = Dispatchers.IO
        override val io: CoroutineDispatcher = Dispatchers.IO
        override val default: CoroutineDispatcher = Dispatchers.IO
    }
    private val clock = Clock.fixed(Instant.parse("2026-12-16T10:00:00Z"), ZoneOffset.UTC)
    private var localDataClears = 0

    private lateinit var sessionManager: SecureSessionManager
    private lateinit var repository: AuthRepositoryImpl

    @Before
    fun setUp() {
        server.start()
        sessionManager = SecureSessionManager(InMemoryDataStore(SecureStoreData()), dispatchers, scope)
        val api = Retrofit.Builder()
            .baseUrl(server.url("/api/v1/"))
            .client(OkHttpClient.Builder().addInterceptor(AuthInterceptor(sessionManager)).build())
            .addConverterFactory(json.asConverterFactory("application/json".toMediaType()))
            .build()
            .create(AuthApi::class.java)
        repository = AuthRepositoryImpl(
            authApi = api,
            sessionManager = sessionManager,
            localDataCleaner = object : LocalDataCleaner {
                override suspend fun clearAll() {
                    localDataClears++
                }
            },
            errorMapper = NetworkErrorMapper(json),
            dispatchers = dispatchers,
            clock = clock,
        )
    }

    @After
    fun tearDown() {
        server.shutdown()
        scope.cancel()
    }

    @Test
    fun login_success_storesTokensAndUser() = runTest {
        server.enqueue(ok(loginData(isActive = true)))

        val result = repository.login(" agent@akclinics.com ", "secret")

        assertTrue(result is DomainResult.Success)
        val session = sessionManager.currentSession()
        assertEquals("access-1", session?.accessToken)
        assertEquals("refresh-1", session?.refreshToken)
        assertEquals(clock.instant().epochSecond + 3600, session?.accessTokenExpiresAtEpochSeconds)
        assertEquals(listOf("Telecaller"), session?.user?.roles)
        assertEquals("Telecaller", repository.currentUser.first()?.roles?.single())
        val request = server.takeRequest()
        assertEquals("/api/v1/auth/login", request.path)
        assertEquals("""{"email":"agent@akclinics.com","password":"secret"}""", request.body.readUtf8())
    }

    @Test
    fun login_inactiveUser_isRejected_andIssuedTokenRevoked() = runTest {
        server.enqueue(ok(loginData(isActive = false)))
        server.enqueue(ok("{}"))

        val result = repository.login("agent@akclinics.com", "secret")

        assertEquals(DomainResult.Failure(DomainError.AccountInactive), result)
        assertNull(sessionManager.currentSession())
        server.takeRequest()
        val logout = server.takeRequest()
        assertEquals("/api/v1/auth/logout", logout.path)
        assertEquals("Bearer access-1", logout.getHeader("Authorization"))
    }

    @Test
    fun login_wrongPassword_isUnauthorized() = runTest {
        server.enqueue(error(401, """{"status":false,"code":401,"message":"Invalid credentials."}"""))

        assertEquals(DomainResult.Failure(DomainError.Unauthorized), repository.login("a@akclinics.com", "bad"))
        assertNull(sessionManager.currentSession())
    }

    @Test
    fun login_validationError_carriesFieldErrors() = runTest {
        server.enqueue(
            error(
                422,
                """{"status":false,"code":422,"message":"The email field must be a valid email address.",""" +
                    """"data":{"errors":{"email":["The email field must be a valid email address."]},""" +
                    """"messages":["The email field must be a valid email address."]}}""",
            ),
        )

        val failure = repository.login("a@akclinics.com", "x") as DomainResult.Failure
        val error = failure.error as DomainError.ValidationError
        assertEquals(listOf("The email field must be a valid email address."), error.fieldErrors["email"])
    }

    @Test
    fun login_rateLimited_isMapped() = runTest {
        server.enqueue(error(429, """{"status":false,"code":429,"message":"Too Many Attempts."}"""))

        val failure = repository.login("a@akclinics.com", "x") as DomainResult.Failure
        assertTrue(failure.error is DomainError.RateLimited)
    }

    @Test
    fun refreshCurrentUser_updatesRolesAndPermissions() = runTest {
        signIn()
        server.enqueue(ok("""{"user":${userJson(isActive = true, roles = """["Telecaller Team Lead"]""")}}"""))

        val result = repository.refreshCurrentUser()

        assertTrue(result is DomainResult.Success)
        assertEquals(listOf("Telecaller Team Lead"), sessionManager.currentSession()?.user?.roles)
        assertEquals("Bearer stored-access", server.takeRequest().getHeader("Authorization"))
    }

    @Test
    fun refreshCurrentUser_deactivatedAccount_signsOut() = runTest {
        signIn()
        server.enqueue(ok("""{"user":${userJson(isActive = false)}}"""))
        server.enqueue(ok("{}"))

        assertEquals(DomainResult.Failure(DomainError.AccountInactive), repository.refreshCurrentUser())
        assertNull(sessionManager.currentSession())
        assertEquals(1, localDataClears)
    }

    @Test
    fun refreshCurrentUser_offline_keepsCachedSession() = runTest {
        signIn()
        server.shutdown()

        val failure = repository.refreshCurrentUser() as DomainResult.Failure
        assertEquals(DomainError.NetworkUnavailable, failure.error)
        assertEquals("stored-access", sessionManager.currentSession()?.accessToken)
    }

    @Test
    fun logout_clearsLocalState_evenWhenServerFails() = runTest {
        signIn()
        server.enqueue(error(500, """{"status":false,"code":500,"message":"Server error"}"""))

        repository.logout()

        assertNull(sessionManager.currentSession())
        assertEquals(1, localDataClears)
        assertEquals("Bearer stored-access", server.takeRequest().getHeader("Authorization"))
    }

    private suspend fun signIn() {
        sessionManager.saveSession(
            AuthSession(
                accessToken = "stored-access",
                refreshToken = "stored-refresh",
                accessTokenExpiresAtEpochSeconds = clock.instant().epochSecond + 3600,
                user = SessionUser(1, "Agent", "agent@akclinics.com", false, true, listOf("Telecaller"), emptyList()),
            ),
        )
    }

    private fun ok(data: String) = MockResponse()
        .setResponseCode(200)
        .setHeader("Content-Type", "application/json")
        .setBody("""{"status":true,"code":200,"message":"OK","data":$data}""")

    private fun error(code: Int, body: String) = MockResponse()
        .setResponseCode(code)
        .setHeader("Content-Type", "application/json")
        .setBody(body)

    private fun loginData(isActive: Boolean) =
        """{"access_token":"access-1","refresh_token":"refresh-1","token_type":"Bearer","expires_in":3600,""" +
            """"user":${userJson(isActive)}}"""

    private fun userJson(isActive: Boolean, roles: String = """["Telecaller"]""") =
        """{"id":42,"name":"Agent","email":"agent@akclinics.com","is_super_admin":false,""" +
            """"is_active":$isActive,"roles":$roles,"permissions":["leads.view"]}"""
}
