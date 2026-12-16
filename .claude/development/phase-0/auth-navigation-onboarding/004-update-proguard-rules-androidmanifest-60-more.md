# Update proguard-rules, AndroidManifest (+60 more)

- **Phase / Pass:** `phase-0` (Pass 0.2)
- **Feature / Module:** `auth-navigation-onboarding`
- **Branch:** `phase-0`
- **Commit Ref:** `staged (phase-0)`
- **Recorded At:** 2026-12-16T12:03:58.391Z

## Description
Update proguard-rules, AndroidManifest (+60 more)

## Context of Changes Made
- **Harness Alignment:** Scoped to `phase-0` / `auth-navigation-onboarding` per `.claude/harness/harness.md`.
- **Change Footprint:** 17 file(s) (16 added, 1 modified).
- **Key Symbols Touched:** `AuthApi`, `login`, `me`, `logout`, `LoginRequestDto`, `LoginResponseDto`, `MeResponseDto`, `AuthUserDto`, `SessionUser`, `AuthRepositoryImpl`, `authApi`, `sessionManager`

## Flow Diagram
```mermaid
flowchart LR
    UI["Compose UI Layer"]
    VM["ViewModel (StateFlow)"]
    DOM["Domain / UseCases"]
    NET["Retrofit / OkHttp / WS"]
    UI --> VM
    VM --> DOM
    DOM --> NET
```

## Key Code Snippet (`app/src/main/kotlin/com/akclinics/dialer/data/remote/api/AuthApi.kt`)
```kotlin
interface AuthApi {
    @POST("auth/login")
    suspend fun login(@Body body: LoginRequestDto): ApiEnvelope<LoginResponseDto>
    @GET("auth/me")
    suspend fun me(): ApiEnvelope<MeResponseDto>
    /**
     * Revokes the access token and its refresh tokens. [authorization] overrides the stored token, used to revoke
     * tokens issued to an inactive account that were never stored; `null` uses the stored session.
     */
    @POST("auth/logout")
    suspend fun logout(@Header("Authorization") authorization: String? = null): ApiEnvelope<JsonObject>
}
```

## Changed Files
- `[A]` `app/src/main/kotlin/com/akclinics/dialer/data/remote/api/AuthApi.kt`
- `[A]` `app/src/main/kotlin/com/akclinics/dialer/data/remote/dto/AuthDtos.kt`
- `[A]` `app/src/main/kotlin/com/akclinics/dialer/data/repository/AuthMappers.kt`
- `[A]` `app/src/main/kotlin/com/akclinics/dialer/data/repository/AuthRepositoryImpl.kt`
- `[A]` `app/src/main/kotlin/com/akclinics/dialer/domain/model/AuthModels.kt`
- `[A]` `app/src/main/kotlin/com/akclinics/dialer/domain/repository/AuthRepository.kt`
- `[A]` `app/src/main/kotlin/com/akclinics/dialer/presentation/auth/LoginScreen.kt`
- `[A]` `app/src/main/kotlin/com/akclinics/dialer/presentation/auth/LoginViewModel.kt`
- `[A]` `app/src/main/kotlin/com/akclinics/dialer/presentation/auth/PermissionOnboardingScreen.kt`
- `[A]` `app/src/main/kotlin/com/akclinics/dialer/presentation/auth/PermissionOnboardingViewModel.kt`
- `[M]` `app/src/main/kotlin/com/akclinics/dialer/presentation/navigation/AppNavHost.kt`
- `[A]` `app/src/main/kotlin/com/akclinics/dialer/presentation/navigation/AppRoutes.kt`
- `[A]` `app/src/main/kotlin/com/akclinics/dialer/presentation/navigation/MainShell.kt`
- `[A]` `app/src/main/kotlin/com/akclinics/dialer/presentation/navigation/ShellNavigator.kt`
- `[A]` `app/src/main/kotlin/com/akclinics/dialer/presentation/navigation/ShellTab.kt`
- `[A]` `app/src/test/kotlin/com/akclinics/dialer/data/repository/AuthRepositoryImplTest.kt`
- `[A]` `app/src/test/kotlin/com/akclinics/dialer/presentation/auth/LoginViewModelTest.kt`
