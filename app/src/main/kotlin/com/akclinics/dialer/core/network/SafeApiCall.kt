package com.akclinics.dialer.core.network

import com.akclinics.dialer.core.common.ApiResult
import com.akclinics.dialer.data.remote.dto.ApiEnvelope
import kotlin.coroutines.cancellation.CancellationException
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.withContext

/**
 * Centralised, main-safe execution wrapper for every Retrofit call (guardrails §5). Unwraps the CRM envelope and
 * maps every failure through [NetworkErrorMapper]. Never swallows [CancellationException].
 */
suspend inline fun <T> safeApiCall(
    dispatcher: CoroutineDispatcher,
    errorMapper: NetworkErrorMapper,
    crossinline block: suspend () -> ApiEnvelope<T>,
): ApiResult<T> = withContext(dispatcher) {
    try {
        val envelope = block()
        val data = envelope.data
        if (envelope.status && data != null) {
            ApiResult.Success(data)
        } else {
            errorMapper.fromEnvelope(envelope.code, envelope.message, data = null)
        }
    } catch (cancellation: CancellationException) {
        throw cancellation
    } catch (throwable: Throwable) {
        errorMapper.map(throwable)
    }
}
