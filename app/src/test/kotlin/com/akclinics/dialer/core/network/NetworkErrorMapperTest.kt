package com.akclinics.dialer.core.network

import com.akclinics.dialer.core.common.ApiResult
import com.akclinics.dialer.core.common.toDomainError
import com.akclinics.dialer.data.remote.dto.ApiEnvelope
import com.akclinics.dialer.domain.model.DomainError
import java.io.IOException
import kotlin.coroutines.cancellation.CancellationException
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.SerializationException
import kotlinx.serialization.json.Json
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.ResponseBody.Companion.toResponseBody
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import retrofit2.HttpException
import retrofit2.Response

class NetworkErrorMapperTest {

    private val json = Json { ignoreUnknownKeys = true }
    private val mapper = NetworkErrorMapper(json)

    private fun httpException(code: Int, body: String): HttpException =
        HttpException(Response.error<Any>(code, body.toResponseBody("application/json".toMediaType())))

    @Test
    fun validationError_parsesFieldErrorsAndMessages() {
        val body = """
            {"status":false,"code":422,"message":"The given data was invalid.",
             "data":{"errors":{"email":["The email field is required."],"password":["Too short.","Weak."]},
                     "messages":["The email field is required."]}}
        """.trimIndent()

        val result = mapper.map(httpException(422, body))

        assertEquals(
            ApiResult.HttpError(
                code = 422,
                message = "The given data was invalid.",
                fieldErrors = mapOf(
                    "email" to listOf("The email field is required."),
                    "password" to listOf("Too short.", "Weak."),
                ),
                messages = listOf("The email field is required."),
            ),
            result,
        )
        assertTrue(result.toDomainError() is DomainError.ValidationError)
    }

    @Test
    fun frameworkExceptionBody_withoutEnvelope_keepsItsMessage() {
        // Shape returned by stg on 2026-12-16 when Passport keys were misconfigured.
        val body = """{"message":"Invalid key supplied","exception":"LogicException","trace":[]}"""

        val failure = mapper.map(httpException(500, body)) as ApiResult.HttpError

        assertEquals(500, failure.code)
        assertEquals("Invalid key supplied", failure.message)
    }

    @Test
    fun unparseableBody_neverYieldsBlankMessage() {
        val failure = mapper.map(httpException(502, "<html>Bad gateway</html>")) as ApiResult.HttpError

        assertTrue(failure.message.isNotBlank())
    }

    @Test
    fun rateLimited_usesEnvelopeMessage() {
        val result = mapper.map(httpException(429, """{"status":false,"code":429,"message":"Too many attempts.","data":{}}"""))

        assertEquals(DomainError.RateLimited("Too many attempts."), result.toDomainError())
    }

    @Test
    fun nonJsonErrorBody_fallsBackToHttpMessage() {
        val result = mapper.map(httpException(500, "<html>Server Error</html>"))

        assertTrue(result is ApiResult.HttpError && result.code == 500 && result.fieldErrors.isEmpty())
    }

    @Test
    fun ioException_mapsToNetworkError() {
        val result = mapper.map(IOException("offline"))

        assertTrue(result is ApiResult.NetworkError)
        assertEquals(DomainError.NetworkUnavailable, result.toDomainError())
    }

    @Test
    fun serializationException_mapsToUnexpectedError() {
        assertTrue(mapper.map(SerializationException("bad")) is ApiResult.UnexpectedError)
    }

    @Test
    fun safeApiCall_successEnvelope_returnsData() = runTest {
        val result = safeApiCall(StandardTestDispatcher(testScheduler), mapper) {
            ApiEnvelope(status = true, code = 200, message = "OK", data = "payload")
        }

        assertEquals(ApiResult.Success("payload"), result)
    }

    @Test
    fun safeApiCall_statusFalseEnvelope_returnsHttpError() = runTest {
        val result = safeApiCall(StandardTestDispatcher(testScheduler), mapper) {
            ApiEnvelope<String>(status = false, code = 200, message = "Lead locked")
        }

        assertEquals(ApiResult.HttpError(code = 200, message = "Lead locked"), result)
    }

    @Test(expected = CancellationException::class)
    fun safeApiCall_neverSwallowsCancellation() = runTest {
        safeApiCall<String>(StandardTestDispatcher(testScheduler), mapper) {
            throw CancellationException("cancelled")
        }
    }
}
