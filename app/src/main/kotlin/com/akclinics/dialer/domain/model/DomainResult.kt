package com.akclinics.dialer.domain.model

/** Result type of repository and use-case calls. Pure Kotlin, so ViewModels never see transport types. */
sealed interface DomainResult<out T> {
    data class Success<out T>(val data: T) : DomainResult<T>
    data class Failure(val error: DomainError) : DomainResult<Nothing>
}
