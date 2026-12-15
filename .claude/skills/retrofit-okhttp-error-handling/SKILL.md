---
name: retrofit-okhttp-error-handling
description: Implements Retrofit 2, OkHttp 4, kotlinx.serialization, AuthInterceptor, TokenAuthenticator, ApiResult error handling, retry/backoff, WebSocket management, and multipart audio uploads. Use when building core/network/, data/remote/, AuthApi, CampaignApi, CallApi, DialerWebSocketManager, or mapping HTTP/network failures.
---

# Retrofit 2, OkHttp 4, WebSocket & Error Handling Guidelines

Grounded in `.claude/harness/harness.md`, `.claude/backend/README_Backend.md`, and Android network reliability best practices.

## 1. Serialization & OkHttp / Retrofit Configuration (`NetworkModule`)

- **`kotlinx.serialization` `Json`:** Configure `Json { ignoreUnknownKeys = true; encodeDefaults = true; explicitNulls = false }`. Pair with `retrofit2-kotlinx-serialization-converter` (`application/json`.toMediaType()).
- **Two `OkHttpClient` Qualifiers:**
  - **Default API Client:** `connectTimeout(30, SECONDS)`, `readTimeout(30, SECONDS)`, `writeTimeout(30, SECONDS)`.
  - **Upload Client (`@UploadOkHttp`):** `writeTimeout(120, SECONDS)` and `readTimeout(120, SECONDS)` for `RecordingUploadWorker` multipart audio uploads.
- **PII & Credential Redaction (CRITICAL):** Configure Timber / `HttpLoggingInterceptor` so `Authorization` headers, tokens, passwords, and patient phone PII are **redacted** (`redactHeader("Authorization")`) and logging is disabled or `NONE` in `prod` release builds.

## 2. Auth Headers & Automatic Token Refresh

- **`AuthInterceptor`:** Injects `Authorization: Bearer <access_token>` and `X-Device-Id: <device_id>` on every request except `POST /auth/login` and `POST /auth/refresh`.
- **`TokenAuthenticator` (HTTP `401`):**
  - Synchronize token refresh (`synchronized` / `Mutex`) so concurrent failing requests trigger **only one** refresh call.
  - Check if the request already used the latest `accessToken` from `SecureSessionManager`; if refreshed by another thread, retry with the new token.
  - Limit retry attempts (e.g., `responseCount(response) >= 2 -> return null`) to prevent infinite `401` loops.
  - If refresh fails (`401`/`403`), clear session tokens and emit an `AuthExpired` event so `AppNavHost` routes cleanly to `LoginScreen`.

## 3. Typed Error Handling (`ApiResult<T>`)

Use `ApiResult<T>` across all repositories and use cases:
```kotlin
sealed interface ApiResult<out T> {
    data class Success<T>(val data: T) : ApiResult<T>
    data class HttpError(
        val code: Int,
        val message: String,
        val errorCode: String? = null,
    ) : ApiResult<Nothing>
    data class NetworkError(val throwable: Throwable) : ApiResult<Nothing>
}
```
- **Contract-Fidel Error Parsing:** Parse backend JSON error envelope (`error_code`, `message`) from `HttpException.response()?.errorBody()?.string()` using `Json` safely inside `runCatching`.
- **Never swallow `CancellationException`:** Always rethrow `CancellationException` before mapping `HttpException`, `SerializationException`, or `IOException` into `ApiResult`.
- **User-Facing Error Mapping:** Map `ApiResult.HttpError` / `NetworkError` to concise, actionable UI messages in the `ViewModel`—never display raw stack traces or internal URLs to agents.
- **Idempotent Retries:** Only retry safe idempotent calls (`GET`, or `POST /calls/log` carrying `client_call_uuid`) with exponential backoff + jitter; never blindly retry non-idempotent mutations.

## 4. `DialerWebSocketManager` (OkHttp `WebSocket`)

- Connect to `wss://{WS_HOST}/ws/dialer?token={access_token}`.
- Parse `WsEnvelope` and exact event strings (`PING`, `PONG`, `AGENT_STATUS_CHANGE`, `SUBSCRIBE_HIERARCHY_FEED`, `AGENT_STATUS_BROADCAST`, `QUEUE_SYNC_REQUIRED`, `ERROR`).
- Send periodic `PING` heartbeat (`heartbeatIntervalSeconds`, default `25s`) and track last `PONG` timestamp for `SettingsHealthScreen`.
- Reconnect on `onFailure` / unexpected `onClosed` with bounded exponential backoff + jitter (paused cleanly on explicit logout or shift end). If `401` closes the socket, refresh token before reconnecting.

## 5. R8 / ProGuard Readiness

Ensure every `@Serializable` DTO, `WsEnvelope`, and Retrofit interface stays compatible with R8 in Pass 6.2 (keep rules for `kotlinx.serialization` serializers and Retrofit annotations; avoid reflection-based converters).
