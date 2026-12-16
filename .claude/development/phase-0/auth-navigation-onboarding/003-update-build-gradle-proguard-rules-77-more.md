# Update build.gradle, proguard-rules (+77 more)

- **Phase / Pass:** `phase-0` (Pass 0.2)
- **Feature / Module:** `auth-navigation-onboarding`
- **Branch:** `phase-0`
- **Commit Ref:** `staged (phase-0)`
- **Recorded At:** 2026-12-16T11:30:35.875Z

## Description
Update build.gradle, proguard-rules (+77 more)

## Context of Changes Made
- **Harness Alignment:** Scoped to `phase-0` / `auth-navigation-onboarding` per `.claude/harness/harness.md`.
- **Change Footprint:** 6 file(s) (4 added, 2 deleted).
- **Key Symbols Touched:** `AuthInterceptor`, `sessionManager`, `intercept`, `request`, `accessToken`, `AuthRefreshApi`, `refresh`, `RefreshTokenRequestDto`, `TokenResponseDto`, `SetupShellKey`, `AppNavHost`, `backStack`

## Flow Diagram
```mermaid
flowchart LR
    UI["Compose UI Layer"]
    NET["Retrofit / OkHttp / WS"]
    UI --> NET
```

## Key Code Snippet (`app/src/main/kotlin/com/akclinics/dialer/core/network/AuthInterceptor.kt`)
```kotlin
class AuthInterceptor @Inject constructor(
    private val sessionManager: SecureSessionManager,
) : Interceptor {
    override fun intercept(chain: Interceptor.Chain): Response {
        val request = chain.request()
        if (NetworkConstants.isAnonymousAuthPath(request.url.encodedPath) ||
            request.header(NetworkConstants.HEADER_AUTHORIZATION) != null
        ) {
            return chain.proceed(request)
        }
        val accessToken = sessionManager.cachedSession()?.accessToken ?: return chain.proceed(request)
        return chain.proceed(
```

## Changed Files
- `[D]` `app/src/main/kotlin/com/akclinics/akone/Navigation.kt`
- `[D]` `app/src/main/kotlin/com/akclinics/akone/NavigationKeys.kt`
- `[A]` `app/src/main/kotlin/com/akclinics/dialer/core/network/AuthInterceptor.kt`
- `[A]` `app/src/main/kotlin/com/akclinics/dialer/data/remote/api/AuthRefreshApi.kt`
- `[A]` `app/src/main/kotlin/com/akclinics/dialer/data/remote/dto/AuthTokenDtos.kt`
- `[A]` `app/src/main/kotlin/com/akclinics/dialer/presentation/navigation/AppNavHost.kt`
