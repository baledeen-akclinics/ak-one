package com.akclinics.dialer.core.network

import com.akclinics.dialer.core.common.ApiResult
import com.akclinics.dialer.data.remote.dto.ApiEnvelope
import java.io.IOException
import javax.inject.Inject
import javax.inject.Singleton
import kotlinx.serialization.SerializationException
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import retrofit2.HttpException

/**
 * The single place that turns exceptions and error envelopes into [ApiResult.Failure] (guardrails §5).
 * Parses the CRM envelope from error bodies, including `422` `data.errors` / `data.messages`.
 */
@Singleton
class NetworkErrorMapper @Inject constructor(
    private val json: Json,
) {

    fun map(throwable: Throwable): ApiResult.Failure = when (throwable) {
        is HttpException -> fromHttpException(throwable)
        is SerializationException -> ApiResult.UnexpectedError(throwable)
        is IOException -> ApiResult.NetworkError(throwable)
        else -> ApiResult.UnexpectedError(throwable)
    }

    /** A 2xx response whose envelope says `status = false` (or carries no `data`). */
    fun fromEnvelope(code: Int, message: String, data: JsonElement?): ApiResult.HttpError =
        ApiResult.HttpError(
            code = code,
            message = message,
            fieldErrors = data.fieldErrors(),
            messages = data.messages(),
        )

    private fun fromHttpException(exception: HttpException): ApiResult.HttpError {
        val rawBody = exception.response()?.errorBody()?.use { body ->
            try {
                body.string()
            } catch (io: IOException) {
                null
            }
        }
        val envelope = rawBody?.let(::decodeEnvelopeOrNull)
        // Never blank: envelope message, then a bare framework "message" (e.g. a Laravel exception body without
        // the CRM envelope), then the HTTP reason phrase, then the status code.
        val message = envelope?.message?.takeIf(String::isNotBlank)
            ?: rawBody?.let(::bareMessageOrNull)
            ?: exception.message().takeIf(String::isNotBlank)
            ?: "HTTP ${exception.code()}"
        return fromEnvelope(code = exception.code(), message = message, data = envelope?.data)
    }

    private fun decodeEnvelopeOrNull(raw: String): ApiEnvelope<JsonElement>? = try {
        json.decodeFromString(ApiEnvelope.serializer(JsonElement.serializer()), raw)
    } catch (malformed: SerializationException) {
        null
    } catch (malformed: IllegalArgumentException) {
        null
    }

    private fun bareMessageOrNull(raw: String): String? = try {
        ((json.parseToJsonElement(raw) as? JsonObject)?.get(KEY_MESSAGE) as? JsonPrimitive)
            ?.takeIf(JsonPrimitive::isString)
            ?.content
            ?.takeIf(String::isNotBlank)
    } catch (malformed: SerializationException) {
        null
    }

    private fun JsonElement?.fieldErrors(): Map<String, List<String>> {
        val errors = (this as? JsonObject)?.get(KEY_ERRORS) as? JsonObject ?: return emptyMap()
        return errors.mapValues { (_, value) -> value.stringList() }
    }

    private fun JsonElement?.messages(): List<String> =
        ((this as? JsonObject)?.get(KEY_MESSAGES)).stringList()

    private fun JsonElement?.stringList(): List<String> = when (this) {
        is JsonArray -> mapNotNull { (it as? JsonPrimitive)?.takeIf(JsonPrimitive::isString)?.content }
        is JsonPrimitive -> if (isString) listOf(content) else emptyList()
        else -> emptyList()
    }

    private companion object {
        const val KEY_MESSAGE = "message"
        const val KEY_ERRORS = "errors"
        const val KEY_MESSAGES = "messages"
    }
}
