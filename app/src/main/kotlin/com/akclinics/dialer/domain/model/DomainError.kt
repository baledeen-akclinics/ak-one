package com.akclinics.dialer.domain.model

/** Typed, pure-Kotlin error the presentation layer renders (guardrails §5). */
sealed interface DomainError {
    data object Unauthorized : DomainError

    /** Credentials were valid but the CRM account is disabled (`is_active = false`). */
    data object AccountInactive : DomainError

    data class Forbidden(val message: String) : DomainError
    data class NotFound(val message: String) : DomainError
    data class ValidationError(
        val message: String,
        val fieldErrors: Map<String, List<String>>,
        val messages: List<String>,
    ) : DomainError
    data class RateLimited(val message: String) : DomainError
    data class ServerError(val code: Int, val message: String) : DomainError
    data object NetworkUnavailable : DomainError
    data class Unknown(val message: String?) : DomainError
}
