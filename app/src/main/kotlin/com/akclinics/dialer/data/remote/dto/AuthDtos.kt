package com.akclinics.dialer.data.remote.dto

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

/** `POST /auth/login` body (`AuthLoginRequest`). No `device_id` / `fcm_token` in the live contract. */
@Serializable
data class LoginRequestDto(
    @SerialName("email") val email: String,
    @SerialName("password") val password: String,
)

/** `data` of `POST /auth/login` (`AuthTokenSuccessResponse`). */
@Serializable
data class LoginResponseDto(
    @SerialName("access_token") val accessToken: String,
    @SerialName("refresh_token") val refreshToken: String,
    @SerialName("token_type") val tokenType: String,
    @SerialName("expires_in") val expiresIn: Long,
    @SerialName("user") val user: AuthUserDto,
)

/** `data` of `GET /auth/me` (`AuthMeSuccessResponse`). */
@Serializable
data class MeResponseDto(
    @SerialName("user") val user: AuthUserDto,
)

/** `AuthUser` schema. */
@Serializable
data class AuthUserDto(
    @SerialName("id") val id: Long,
    @SerialName("name") val name: String,
    @SerialName("email") val email: String,
    @SerialName("is_super_admin") val isSuperAdmin: Boolean,
    @SerialName("is_active") val isActive: Boolean,
    @SerialName("roles") val roles: List<String> = emptyList(),
    @SerialName("permissions") val permissions: List<String> = emptyList(),
)
