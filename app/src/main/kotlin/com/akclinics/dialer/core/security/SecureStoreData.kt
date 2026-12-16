package com.akclinics.dialer.core.security

import com.akclinics.dialer.core.common.BusinessDefaults
import kotlinx.serialization.Serializable

/**
 * Everything held in the Tink-encrypted DataStore (harness Pass 0.1.2). Serialized as JSON, then AEAD-encrypted.
 * Field names are local to the device; they are not a backend contract.
 */
@Serializable
data class SecureStoreData(
    val session: AuthSession? = null,
    /** Persisted local UUID; survives logout. Not sent yet (gap G-05). */
    val deviceId: String? = null,
    val deviceSettings: DeviceSettings = DeviceSettings(),
    val runtimeConfig: RuntimeConfig = RuntimeConfig(),
)

/** Signed-in user and tokens from `POST /auth/login` / `POST /auth/refresh`. */
@Serializable
data class AuthSession(
    val accessToken: String,
    val refreshToken: String,
    val accessTokenExpiresAtEpochSeconds: Long,
    val user: SessionUser,
)

/** `AuthUser` from `CRM_API_v1.md` §3.1. Role routing is derived from these values in the domain layer. */
@Serializable
data class SessionUser(
    val id: Long,
    val name: String,
    val email: String,
    val isSuperAdmin: Boolean,
    val isActive: Boolean,
    val roles: List<String>,
    val permissions: List<String>,
)

/** Per-device choices made during onboarding and in Settings. */
@Serializable
data class DeviceSettings(
    val selectedSimSubscriptionId: Int? = null,
    val oemRecordingDirUri: String? = null,
    /** All Files Access skipped on a non-recording test device (harness Pass 0.2.2). */
    val allFilesAccessSkipped: Boolean = false,
)

/** Business rule values; local defaults until `GET /auth/me` provides `config` (gap G-04). */
@Serializable
data class RuntimeConfig(
    val idleTimeoutSeconds: Int = BusinessDefaults.IDLE_TIMEOUT_SECONDS,
    val heartbeatIntervalSeconds: Int = BusinessDefaults.HEARTBEAT_INTERVAL_SECONDS,
    val defaultSchedulerDelayMinutes: Int = BusinessDefaults.SCHEDULER_DELAY_MINUTES,
)
