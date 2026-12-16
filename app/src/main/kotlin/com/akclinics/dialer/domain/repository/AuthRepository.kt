package com.akclinics.dialer.domain.repository

import com.akclinics.dialer.domain.model.AuthUser
import com.akclinics.dialer.domain.model.DomainResult
import kotlinx.coroutines.flow.Flow

interface AuthRepository {
    /** Signed-in user, or `null` when signed out. Emits once the encrypted session is loaded. */
    val currentUser: Flow<AuthUser?>

    /** `POST /auth/login`; stores the session only for an active user. */
    suspend fun login(email: String, password: String): DomainResult<AuthUser>

    /** `GET /auth/me`; refreshes the stored roles and permissions. Signs out an inactive user. */
    suspend fun refreshCurrentUser(): DomainResult<AuthUser>

    /** `POST /auth/logout`, then clears the session and local data even if the request fails. */
    suspend fun logout()
}
