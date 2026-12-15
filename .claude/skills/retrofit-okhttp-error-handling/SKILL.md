---
name: retrofit-okhttp-error-handling
description: Implements Retrofit 2, OkHttp 4, kotlinx.serialization, the AK Clinics CRM response envelope, AuthInterceptor, TokenAuthenticator (Passport refresh rotation), ApiResult error handling, retry/backoff, WebSocket management, and multipart audio uploads. Use when building core/network/, data/remote/, AuthApi, LeadApi, CallApi, DialerWebSocketManager, or mapping HTTP/network failures.
---

# Retrofit 2, OkHttp 4, WebSocket & Error Handling Guidelines

Grounded in `.claude/harness/harness.md`, `.claude/backend/CRM_API_v1.md` (live Swagger contract — authoritative), `.claude/backend/README_Backend.md` (target contract; non-Swagger items are `PENDING`), and Android network reliability best practices.

## 0. Live CRM Contract Essentials

- **Base URL from `BuildConfig.BASE_URL`** (`stg` = `https://staging.akclinics.com/api/v1/`; `prod` PENDING). Retrofit base URLs must end with `/`; declare paths without a leading `/` (e.g. `@POST("auth/login")`).
- **Envelope:** every response is `{ "status": Boolean, "code": Int, "message": String, "data": T }`. Model a generic `@Serializable data class ApiEnvelope<T>(val status: Boolean, val code: Int, val message: String, val data: T? = null)` in `data/remote/dto/` and unwrap `data` inside `safeApiCall`; `status == false` maps to `ApiResult.HttpError` even on `2xx`.
- **Validation (`422`):** parse `data.errors: Map<String, List<String>>` + `data.messages: List<String>` into `ApiResult.HttpError(fieldErrors = ...)` so forms can show per-field messages.
- **IDs are `Long`** (CRM integer IDs) in DTOs and domain models — never `String` UUIDs for server entities.
- **Rate limits (`429`):** login 5/min, refresh 10/min, public reference endpoints 20/min. Never auto-retry `429`; surface a wait message.

## 1. Serialization & OkHttp / Retrofit Configuration (`NetworkModule`)

- **`kotlinx.serialization` `Json`:** Configure `Json { ignoreUnknownKeys = true; encodeDefaults = true; explicitNulls = false }`. Pair with `retrofit2-kotlinx-serialization-converter` (`application/json`.toMediaType()).
- **Two `OkHttpClient` Qualifiers:**
  - **Default API Client:** `connectTimeout(30, SECONDS)`, `readTimeout(30, SECONDS)`, `writeTimeout(30, SECONDS)`.
  - **Upload Client (`@UploadOkHttp`):** `writeTimeout(120, SECONDS)` and `readTimeout(120, SECONDS)` for `RecordingUploadWorker` multipart audio uploads.
- **PII & Credential Redaction (CRITICAL):** Configure Timber / `HttpLoggingInterceptor` so `Authorization` headers, tokens, passwords, and patient phone PII are **redacted** (`redactHeader("Authorization")`) and logging is disabled or `NONE` in `prod` release builds.

## 2. Auth Headers & Automatic Token Refresh

- **`AuthInterceptor`:** Injects `Authorization: Bearer <access_token>` on every request except `POST /auth/login` and `POST /auth/refresh` (public reference endpoints `GET /countries`, `GET /procedure-categories` need no token). Do **not** send `X-Device-Id` until it appears in the live contract (gap G-05).
- **`TokenAuthenticator` (HTTP `401`):**
  - Refresh via `POST /auth/refresh` with body `{ "refresh_token": "..." }` → `data.access_token`, `data.refresh_token`, `data.expires_in`. Uses a separate Retrofit/OkHttp instance **without** the authenticator to avoid recursion.
  - **Passport rotation:** the previous refresh token is revoked on success — persist the new pair atomically in `SecureSessionManager` *before* retrying the original request. Losing the new refresh token logs the agent out.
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
        val fieldErrors: Map<String, List<String>> = emptyMap(),
    ) : ApiResult<Nothing>
    data class NetworkError(val throwable: Throwable) : ApiResult<Nothing>
}
```
- **Contract-Fidel Error Parsing:** Parse the CRM error envelope (`code`, `message`, `data.errors`, `data.messages`) from `HttpException.response()?.errorBody()?.string()` using `Json` inside `suspendRunCatching` (never raw `runCatching`).
- **Never swallow `CancellationException`:** Always rethrow `CancellationException` before mapping `HttpException`, `SerializationException`, or `IOException` into `ApiResult`.
- **User-Facing Error Mapping:** Map `ApiResult.HttpError` / `NetworkError` to concise, actionable UI messages in the `ViewModel`—never display raw stack traces or internal URLs to agents.
- **Idempotent Retries:** Only retry safe idempotent calls (`GET`, or a call-log POST that carries `client_call_uuid`) with exponential backoff + jitter; never blindly retry non-idempotent mutations. **The live `POST /leads/{lead}/call-logs` has no idempotency key (gap G-09)** — until it does, a call-log retry is only safe after confirming the earlier attempt did not reach the server (e.g. `IOException` before request body was sent); otherwise surface for manual reconciliation rather than risk a duplicate CRM entry.

## 4. `DialerWebSocketManager` (OkHttp `WebSocket`)

> **PENDING (gaps G-01, G-13):** no WebSocket endpoint exists in the live contract yet. Build only when Pass 4.1 starts **and** the endpoint is published.

- Connect to `BuildConfig.WS_URL` (target shape: `wss://{WS_HOST}/ws/dialer?token={access_token}`).
- Parse `WsEnvelope` and exact event strings (`PING`, `PONG`, `AGENT_STATUS_CHANGE`, `SUBSCRIBE_HIERARCHY_FEED`, `AGENT_STATUS_BROADCAST`, `QUEUE_SYNC_REQUIRED`, `ERROR`).
- Send periodic `PING` heartbeat (`heartbeatIntervalSeconds`, default `25s`) and track last `PONG` timestamp for `SettingsHealthScreen`.
- Reconnect on `onFailure` / unexpected `onClosed` with bounded exponential backoff + jitter (paused cleanly on explicit logout or shift end). If `401` closes the socket, refresh token before reconnecting.

## 5. R8 / ProGuard Readiness

Ensure every `@Serializable` DTO, `WsEnvelope`, and Retrofit interface stays compatible with R8 in Pass 6.2 (keep rules for `kotlinx.serialization` serializers and Retrofit annotations; avoid reflection-based converters).
