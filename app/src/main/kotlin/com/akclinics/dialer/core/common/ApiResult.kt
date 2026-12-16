package com.akclinics.dialer.core.common

import com.akclinics.dialer.domain.model.DomainError

/**
 * Result of every network / IO call (harness Pass 0.1.2). Produced only by `safeApiCall` and `NetworkErrorMapper`.
 */
sealed interface ApiResult<out T> {

    data class Success<out T>(val data: T) : ApiResult<T>

    sealed interface Failure : ApiResult<Nothing>

    /**
     * The server answered with a non-2xx code or a `status = false` envelope.
     * For `422`, [fieldErrors] holds `data.errors` and [messages] holds `data.messages` (`CRM_API_v1.md` §2).
     */
    data class HttpError(
        val code: Int,
        val message: String,
        val fieldErrors: Map<String, List<String>> = emptyMap(),
        val messages: List<String> = emptyList(),
    ) : Failure

    /** No response: offline, DNS, timeout, connection reset. */
    data class NetworkError(val throwable: Throwable) : Failure

    /** A response arrived but could not be decoded, or an unexpected local error occurred. */
    data class UnexpectedError(val throwable: Throwable) : Failure
}

private object HttpCode {
    const val UNAUTHORIZED = 401
    const val FORBIDDEN = 403
    const val NOT_FOUND = 404
    const val UNPROCESSABLE = 422
    const val TOO_MANY_REQUESTS = 429
}

/** Maps a transport failure to the pure-Kotlin [DomainError] that ViewModels render. */
fun ApiResult.Failure.toDomainError(): DomainError = when (this) {
    is ApiResult.HttpError -> when (code) {
        HttpCode.UNAUTHORIZED -> DomainError.Unauthorized
        HttpCode.FORBIDDEN -> DomainError.Forbidden(message)
        HttpCode.NOT_FOUND -> DomainError.NotFound(message)
        HttpCode.UNPROCESSABLE -> DomainError.ValidationError(message, fieldErrors, messages)
        HttpCode.TOO_MANY_REQUESTS -> DomainError.RateLimited(message)
        else -> DomainError.ServerError(code, message)
    }
    is ApiResult.NetworkError -> DomainError.NetworkUnavailable
    is ApiResult.UnexpectedError -> DomainError.Unknown(throwable.message)
}
