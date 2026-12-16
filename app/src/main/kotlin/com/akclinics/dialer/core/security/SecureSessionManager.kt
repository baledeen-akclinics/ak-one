package com.akclinics.dialer.core.security

import androidx.datastore.core.DataStore
import com.akclinics.dialer.core.common.ApplicationScope
import com.akclinics.dialer.core.common.DispatcherProvider
import java.io.IOException
import java.time.Instant
import java.util.UUID
import javax.inject.Inject
import javax.inject.Singleton
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.filterNotNull
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import timber.log.Timber

/**
 * Encrypted session storage (harness Pass 0.1.2, decision 2026-12-15): Jetpack DataStore + Tink AEAD.
 *
 * This class is the only writer of the store. It keeps an in-memory copy so OkHttp's interceptor and
 * authenticator can read the current tokens without touching disk. Every write updates the disk first, then the
 * copy, under one lock, so readers never see a token older than the one on disk.
 */
@Singleton
class SecureSessionManager @Inject constructor(
    private val dataStore: DataStore<SecureStoreData>,
    private val dispatchers: DispatcherProvider,
    @ApplicationScope applicationScope: CoroutineScope,
) {

    /** `null` until the store has been read once after process start. */
    private val cache = MutableStateFlow<SecureStoreData?>(null)
    private val writeLock = Mutex()

    init {
        applicationScope.launch(dispatchers.io) {
            val stored = try {
                dataStore.data.first()
            } catch (io: IOException) {
                Timber.e(io, "Secure session could not be read; starting signed out")
                SecureStoreData()
            }
            cache.compareAndSet(expect = null, update = stored)
        }
    }

    /** Emits the current session (or `null` when signed out) once the store is loaded. */
    val session: Flow<AuthSession?> = cache.filterNotNull().map { it.session }.distinctUntilChanged()

    val deviceSettings: Flow<DeviceSettings> = cache.filterNotNull().map { it.deviceSettings }.distinctUntilChanged()

    val runtimeConfig: Flow<RuntimeConfig> = cache.filterNotNull().map { it.runtimeConfig }.distinctUntilChanged()

    /** Suspends until the store is loaded, then returns the session. Use for cold-start routing. */
    suspend fun currentSession(): AuthSession? = cache.filterNotNull().first().session

    /** Non-blocking snapshot for OkHttp. `null` when signed out or not loaded yet. */
    fun cachedSession(): AuthSession? = cache.value?.session

    suspend fun saveSession(session: AuthSession) {
        update { it.copy(session = session) }
    }

    /**
     * Stores a rotated token pair. Returns `false` (and stores nothing) when no session exists, e.g. the user
     * logged out while the refresh was in flight.
     */
    suspend fun updateTokens(accessToken: String, refreshToken: String, expiresAt: Instant): Boolean {
        val updated = update { current ->
            val session = current.session ?: return@update current
            current.copy(
                session = session.copy(
                    accessToken = accessToken,
                    refreshToken = refreshToken,
                    accessTokenExpiresAtEpochSeconds = expiresAt.epochSecond,
                ),
            )
        }
        return updated.session?.accessToken == accessToken
    }

    /** Replaces the stored user after `GET /auth/me`; no-op when signed out. */
    suspend fun updateUser(user: SessionUser) {
        update { current -> current.session?.let { current.copy(session = it.copy(user = user)) } ?: current }
    }

    /** Signs out: removes tokens, user, device choices and config. The device id is kept. */
    suspend fun clearSession() {
        update { SecureStoreData(deviceId = it.deviceId) }
    }

    suspend fun getOrCreateDeviceId(): String {
        val updated = update { current ->
            if (current.deviceId != null) current else current.copy(deviceId = UUID.randomUUID().toString())
        }
        return requireNotNull(updated.deviceId) { "Device id must exist after creation" }
    }

    suspend fun setSelectedSimSubscriptionId(subscriptionId: Int) {
        update { it.copy(deviceSettings = it.deviceSettings.copy(selectedSimSubscriptionId = subscriptionId)) }
    }

    suspend fun setOemRecordingDirUri(uri: String?) {
        update { it.copy(deviceSettings = it.deviceSettings.copy(oemRecordingDirUri = uri)) }
    }

    suspend fun setAllFilesAccessSkipped(skipped: Boolean) {
        update { it.copy(deviceSettings = it.deviceSettings.copy(allFilesAccessSkipped = skipped)) }
    }

    suspend fun updateRuntimeConfig(config: RuntimeConfig) {
        update { it.copy(runtimeConfig = config) }
    }

    private suspend fun update(transform: (SecureStoreData) -> SecureStoreData): SecureStoreData =
        withContext(dispatchers.io) {
            writeLock.withLock {
                val updated = dataStore.updateData { current -> transform(current) }
                cache.value = updated
                updated
            }
        }
}
