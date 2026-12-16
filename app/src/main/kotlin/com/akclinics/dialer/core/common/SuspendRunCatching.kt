package com.akclinics.dialer.core.common

import kotlin.coroutines.cancellation.CancellationException

/**
 * `runCatching` that never swallows [CancellationException] (guardrails §5). Use it instead of raw `runCatching`
 * around suspending code.
 */
inline fun <R> suspendRunCatching(block: () -> R): Result<R> = try {
    Result.success(block())
} catch (cancellation: CancellationException) {
    throw cancellation
} catch (throwable: Throwable) {
    Result.failure(throwable)
}
