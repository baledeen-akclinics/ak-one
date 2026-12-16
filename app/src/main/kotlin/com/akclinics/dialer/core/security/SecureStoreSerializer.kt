package com.akclinics.dialer.core.security

import androidx.datastore.core.CorruptionException
import androidx.datastore.core.Serializer
import com.google.crypto.tink.Aead
import dagger.Lazy
import java.io.InputStream
import java.io.OutputStream
import java.security.GeneralSecurityException
import kotlinx.serialization.SerializationException
import kotlinx.serialization.json.Json

/**
 * DataStore serializer that stores [SecureStoreData] as AES-256-GCM ciphertext (Tink AEAD whose keyset is
 * wrapped by an Android Keystore key). The [Aead] is resolved lazily so keystore work happens on DataStore's
 * IO dispatcher, never on the main thread.
 *
 * A file that cannot be decrypted (e.g. the Keystore key was reset) raises [CorruptionException]; the
 * DataStore corruption handler then replaces it with an empty store, which means "signed out".
 */
class SecureStoreSerializer(
    private val aead: Lazy<Aead>,
    private val json: Json,
) : Serializer<SecureStoreData> {

    override val defaultValue: SecureStoreData = SecureStoreData()

    override suspend fun readFrom(input: InputStream): SecureStoreData {
        val ciphertext = input.readBytes()
        if (ciphertext.isEmpty()) return defaultValue
        val plaintext = try {
            aead.get().decrypt(ciphertext, ASSOCIATED_DATA)
        } catch (security: GeneralSecurityException) {
            throw CorruptionException("Secure session cannot be decrypted", security)
        }
        return try {
            json.decodeFromString(SecureStoreData.serializer(), plaintext.decodeToString())
        } catch (malformed: SerializationException) {
            throw CorruptionException("Secure session is malformed", malformed)
        }
    }

    override suspend fun writeTo(t: SecureStoreData, output: OutputStream) {
        val plaintext = json.encodeToString(SecureStoreData.serializer(), t).encodeToByteArray()
        output.write(aead.get().encrypt(plaintext, ASSOCIATED_DATA))
    }

    private companion object {
        /** Binds the ciphertext to this purpose so it cannot be swapped with another encrypted blob. */
        val ASSOCIATED_DATA = "ak_dialer_secure_session_v1".encodeToByteArray()
    }
}
