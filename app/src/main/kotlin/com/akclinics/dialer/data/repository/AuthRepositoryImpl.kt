package com.akclinics.dialer.data.repository

import com.akclinics.dialer.core.common.ApiResult
import com.akclinics.dialer.core.common.DispatcherProvider
import com.akclinics.dialer.core.common.toDomainError
import com.akclinics.dialer.core.network.NetworkErrorMapper
import com.akclinics.dialer.core.network.safeApiCall
import com.akclinics.dialer.core.security.AuthSession
import com.akclinics.dialer.core.security.SecureSessionManager
import com.akclinics.dialer.data.local.LocalDataCleaner
import com.akclinics.dialer.data.remote.api.AuthApi
import com.akclinics.dialer.data.remote.dto.LoginRequestDto
import com.akclinics.dialer.domain.model.AuthUser
import com.akclinics.dialer.domain.model.DomainError
import com.akclinics.dialer.domain.model.DomainResult
import com.akclinics.dialer.domain.repository.AuthRepository
import java.time.Clock
import java.time.Instant
import javax.inject.Inject
import javax.inject.Singleton
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.withContext

@Singleton
class AuthRepositoryImpl @Inject constructor(
    private val authApi: AuthApi,
    private val sessionManager: SecureSessionManager,
    private val localDataCleaner: LocalDataCleaner,
    private val errorMapper: NetworkErrorMapper,
    private val dispatchers: DispatcherProvider,
    private val clock: Clock,
) : AuthRepository {

    override val currentUser: Flow<AuthUser?> =
        sessionManager.session.map { it?.user?.toDomain() }.distinctUntilChanged()

    override suspend fun login(email: String, password: String): DomainResult<AuthUser> {
        val result = safeApiCall(dispatchers.io, errorMapper) {
            authApi.login(LoginRequestDto(email = email.trim(), password = password))
        }
        return when (result) {
            is ApiResult.Success -> {
                val login = result.data
                if (!login.user.isActive) {
                    // Tokens were issued to a disabled account: revoke them and never store them.
                    safeApiCall(dispatchers.io, errorMapper) { authApi.logout(BEARER_PREFIX + login.accessToken) }
                    DomainResult.Failure(DomainError.AccountInactive)
                } else {
                    sessionManager.saveSession(
                        AuthSession(
                            accessToken = login.accessToken,
                            refreshToken = login.refreshToken,
                            accessTokenExpiresAtEpochSeconds = Instant.now(clock).plusSeconds(login.expiresIn).epochSecond,
                            user = login.user.toSessionUser(),
                        ),
                    )
                    DomainResult.Success(login.user.toSessionUser().toDomain())
                }
            }
            is ApiResult.Failure -> DomainResult.Failure(result.toDomainError())
        }
    }

    override suspend fun refreshCurrentUser(): DomainResult<AuthUser> {
        val result = safeApiCall(dispatchers.io, errorMapper) { authApi.me() }
        return when (result) {
            is ApiResult.Success -> {
                val user = result.data.user.toSessionUser()
                if (!user.isActive) {
                    logout()
                    DomainResult.Failure(DomainError.AccountInactive)
                } else {
                    sessionManager.updateUser(user)
                    DomainResult.Success(user.toDomain())
                }
            }
            is ApiResult.Failure -> DomainResult.Failure(result.toDomainError())
        }
    }

    override suspend fun logout() {
        // Best effort: the token may already be revoked or the device offline. Local cleanup always runs.
        safeApiCall(dispatchers.io, errorMapper) { authApi.logout() }
        withContext(NonCancellable) {
            sessionManager.clearSession()
            localDataCleaner.clearAll()
        }
    }

    private companion object {
        const val BEARER_PREFIX = "Bearer "
    }
}
