# Update build.gradle, proguard-rules (+77 more)

- **Phase / Pass:** `phase-0` (Pass 0.1)
- **Feature / Module:** `core-network-security`
- **Branch:** `phase-0`
- **Commit Ref:** `staged (phase-0)`
- **Recorded At:** 2026-12-16T11:30:35.875Z

## Description
Update build.gradle, proguard-rules (+77 more)

## Context of Changes Made
- **Harness Alignment:** Scoped to `phase-0` / `core-network-security` per `.claude/harness/harness.md`.
- **Change Footprint:** 9 file(s) (9 added).
- **Key Symbols Touched:** `ApiResult`, `Success`, `Failure`, `HttpError`, `code`, `message`, `fieldErrors`, `messages`, `NetworkError`, `UnexpectedError`, `HttpCode`, `NetworkConstants`

## Flow Diagram
```mermaid
flowchart LR
    BG["Telephony / Scheduler / Worker"]
    NET["Retrofit / OkHttp / WS"]
    BG --> NET
```

## Key Code Snippet (`app/src/main/kotlin/com/akclinics/dialer/core/common/ApiResult.kt`)
```kotlin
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
```

## Changed Files
- `[A]` `app/src/main/kotlin/com/akclinics/dialer/core/common/ApiResult.kt`
- `[A]` `app/src/main/kotlin/com/akclinics/dialer/core/network/NetworkConstants.kt`
- `[A]` `app/src/main/kotlin/com/akclinics/dialer/core/network/NetworkErrorMapper.kt`
- `[A]` `app/src/main/kotlin/com/akclinics/dialer/core/network/NetworkMonitor.kt`
- `[A]` `app/src/main/kotlin/com/akclinics/dialer/core/network/SafeApiCall.kt`
- `[A]` `app/src/main/kotlin/com/akclinics/dialer/core/network/TokenAuthenticator.kt`
- `[A]` `app/src/main/kotlin/com/akclinics/dialer/di/NetworkModule.kt`
- `[A]` `app/src/test/kotlin/com/akclinics/dialer/core/network/NetworkErrorMapperTest.kt`
- `[A]` `app/src/test/kotlin/com/akclinics/dialer/core/network/TokenAuthenticatorTest.kt`
