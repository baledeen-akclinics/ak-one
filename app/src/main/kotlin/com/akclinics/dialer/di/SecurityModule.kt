package com.akclinics.dialer.di

import android.content.Context
import androidx.datastore.core.DataStore
import androidx.datastore.core.DataStoreFactory
import androidx.datastore.core.handlers.ReplaceFileCorruptionHandler
import androidx.datastore.dataStoreFile
import com.akclinics.dialer.core.common.ApplicationScope
import com.akclinics.dialer.core.common.DispatcherProvider
import com.akclinics.dialer.core.security.SecureStoreData
import com.akclinics.dialer.core.security.SecureStoreSerializer
import com.google.crypto.tink.Aead
import com.google.crypto.tink.KeyTemplates
import com.google.crypto.tink.RegistryConfiguration
import com.google.crypto.tink.aead.AeadConfig
import com.google.crypto.tink.integration.android.AndroidKeysetManager
import dagger.Lazy
import dagger.Module
import dagger.Provides
import dagger.hilt.InstallIn
import dagger.hilt.android.qualifiers.ApplicationContext
import dagger.hilt.components.SingletonComponent
import javax.inject.Singleton
import kotlinx.coroutines.CoroutineScope
import kotlinx.serialization.json.Json

/**
 * Tink + DataStore are initialised only here (guardrails §6). The AEAD keyset lives in its own private
 * SharedPreferences file, encrypted by an Android Keystore master key; neither file is ever backed up.
 */
@Module
@InstallIn(SingletonComponent::class)
object SecurityModule {

    private const val KEYSET_NAME = "ak_dialer_session_keyset"
    private const val KEYSET_PREFERENCES_FILE = "ak_dialer_session_keyset_prefs"
    private const val MASTER_KEY_URI = "android-keystore://ak_dialer_session_master_key"
    private const val AEAD_KEY_TEMPLATE = "AES256_GCM"
    private const val SECURE_STORE_FILE = "ak_dialer_secure_session.pb"

    /** Resolved lazily (first DataStore read/write, on the IO dispatcher) because it touches the Keystore. */
    @Provides
    @Singleton
    fun provideSessionAead(@ApplicationContext context: Context): Aead {
        AeadConfig.register()
        return AndroidKeysetManager.Builder()
            .withSharedPref(context, KEYSET_NAME, KEYSET_PREFERENCES_FILE)
            .withKeyTemplate(KeyTemplates.get(AEAD_KEY_TEMPLATE))
            .withMasterKeyUri(MASTER_KEY_URI)
            .build()
            .keysetHandle
            .getPrimitive(RegistryConfiguration.get(), Aead::class.java)
    }

    @Provides
    @Singleton
    fun provideSecureStore(
        @ApplicationContext context: Context,
        aead: Lazy<Aead>,
        json: Json,
        @ApplicationScope applicationScope: CoroutineScope,
        dispatchers: DispatcherProvider,
    ): DataStore<SecureStoreData> = DataStoreFactory.create(
        serializer = SecureStoreSerializer(aead, json),
        corruptionHandler = ReplaceFileCorruptionHandler { SecureStoreData() },
        // Child of the application scope (same Job), so it is not an unmanaged scope.
        scope = CoroutineScope(applicationScope.coroutineContext + dispatchers.io),
        produceFile = { context.dataStoreFile(SECURE_STORE_FILE) },
    )
}
