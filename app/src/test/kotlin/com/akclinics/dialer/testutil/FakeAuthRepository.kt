package com.akclinics.dialer.testutil

import com.akclinics.dialer.domain.model.AuthUser
import com.akclinics.dialer.domain.model.DomainResult
import com.akclinics.dialer.domain.repository.AuthRepository
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow

class FakeAuthRepository(initialUser: AuthUser? = null) : AuthRepository {

    private val user = MutableStateFlow(initialUser)
    override val currentUser: StateFlow<AuthUser?> = user

    /** Completed by the test to finish an in-flight login. */
    var loginResult = CompletableDeferred<DomainResult<AuthUser>>()
    val loginCalls = mutableListOf<Pair<String, String>>()
    var logoutCalls = 0

    override suspend fun login(email: String, password: String): DomainResult<AuthUser> {
        loginCalls += email to password
        return loginResult.await().also { if (it is DomainResult.Success) user.value = it.data }
    }

    override suspend fun refreshCurrentUser(): DomainResult<AuthUser> =
        user.value?.let { DomainResult.Success(it) } ?: error("signed out")

    override suspend fun logout() {
        logoutCalls++
        user.value = null
    }

    companion object {
        fun user(roles: List<String> = listOf("Telecaller")) = AuthUser(
            id = 1,
            name = "Priya",
            email = "priya@akclinics.com",
            isSuperAdmin = false,
            isActive = true,
            roles = roles,
            permissions = emptyList(),
        )
    }
}
