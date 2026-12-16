# Pass 0.1 — Core Infrastructure, Networking, Database & Theme

- **Phase / Pass:** `phase-0` — Pass 0.1
- **Feature / Module:** project setup (build, `core`, `di`, `data/local`, `data/remote`, design system)
- **Branch:** `phase-0`
- **Commit:** `edb0c24` — "pass 0.1"
- **Recorded At:** 2026-12-16 (written by hand; replaces 11 auto-generated fragments)
- **Status:** Done. Builds and tests pass for both flavors.

## Description
Turns the Android Studio template (`com.akclinics.akone`) into the AK Clinics Dialer foundation, so Phase 1 can start
with feature code only:

- **Identity & SDKs:** package and `applicationId` `com.akclinics.dialer`; minSdk 26, targetSdk 34, compileSdk 37.
- **Flavors:** dimension `environment`.
  - `stg`: `.stg` suffix so it installs beside prod, label "AK Dialer STG", `BASE_URL https://staging.akclinics.com/api/v1/`.
  - `prod`: label "AK Clinics Dialer", `BASE_URL ""` (gap G-01).
  - `WS_URL` is empty for both (pending).
- **Libraries:** Hilt + KSP, Room (with schema export), Retrofit + kotlinx-serialization, OkHttp, DataStore + Tink,
  WorkManager (Hilt worker factory), Media3, Timber, desugaring, kotlinx-collections-immutable; tests use Turbine and MockWebServer.
- **Networking:** CRM envelope model, error mapping, auth header injection, and single-flight refresh-token rotation.
- **Session storage:** a Tink-encrypted DataStore holding the tokens, user, device settings and runtime config.
- **Offline database:** `DialerDatabase` v1 with every harness table, indexes, the unique `client_call_uuid`, and reactive DAOs.
- **Design system:** AK theme, extended colors from `ak_*` resources, Inter typography, shapes, spacing, and five shared components.
- **Hardening:** backups disabled, cleartext blocked, release R8 rules, debug-only logging.

## Context of Changes Made
- **Harness:** `.claude/harness/harness.md` → Pass 0.1. Its features are 0.1.1 build configuration and flavors, plus
  core networking, secure session, the Room database, and the theme.
- **Contract:** auth refresh and the response envelope follow `.claude/backend/CRM_API_v1.md` §2–§3.1. Swagger was
  re-fetched at the start of the pass and matched the 2026-12-15 snapshot.
- **Decisions applied (harness §0.3):** Navigation 3, DataStore + Tink (no EncryptedSharedPreferences), no FCM, and
  flavors `stg` / `prod`.
- **Downstream:** Pass 0.2 builds on `SecureSessionManager`, `TokenAuthenticator`, `SessionEvents`, `ApiResult` and
  the design system. Phase 1 builds on `LeadDao`, `CallLogDao` and `PhoneNormalizer`.

## Flow Diagram
```mermaid
flowchart LR
    REQ["Retrofit call"] --> INT["AuthInterceptor: add Bearer token"]
    INT --> API["CRM API (stg)"]
    API -- "401" --> AUTH["TokenAuthenticator"]
    AUTH -- "single-flight POST auth/refresh" --> API
    AUTH -- "rotated tokens" --> SSM["SecureSessionManager"]
    AUTH -- "refresh rejected" --> EXP["clear session + SessionEvent.AuthExpired"]
    SSM --> DS["DataStore (Tink AES256-GCM)"]
    API -- "envelope" --> MAP["NetworkErrorMapper / safeApiCall"]
    MAP --> RES["ApiResult -> DomainError"]
```

```mermaid
flowchart TD
    APP["DialerApplication (Hilt, WorkManager factory)"] --> DI["di: Coroutines, Network, Security, Database modules"]
    DI --> NET["core/network"]
    DI --> SEC["core/security"]
    DI --> DB["DialerDatabase v1"]
    DB --> T1["leads, lead_statuses, procedure_categories, countries"]
    DB --> T2["pending_call_logs (unique client_call_uuid)"]
    DB --> T3["pending_recordings, scheduled_calls"]
    APP --> UI["MainActivity -> AKClinicsTheme -> AppNavHost (setup shell)"]
```

## Key Code Snippet (`core/network/TokenAuthenticator.kt`, abridged)
```kotlin
synchronized(refreshLock) {
    val session = sessionManager.cachedSession() ?: return null
    if (session.accessToken != failedToken) {
        return failedRequest.withBearer(session.accessToken)        // another request already refreshed
    }
    return when (val outcome = refresh(session.refreshToken)) {
        is RefreshOutcome.Refreshed -> {
            val stored = persistTokens(outcome.tokens)              // rotation persisted before retrying
            if (stored) failedRequest.withBearer(outcome.tokens.accessToken) else null
        }
        RefreshOutcome.Rejected -> { expireSession(); null }        // clear session + AuthExpired
        RefreshOutcome.Unavailable -> null                          // keep session; try later
    }
}
```

## Relevant Details
- **Phone numbers:** `PhoneNormalizer` turns 10-digit numbers and numbers starting with `0`, `91`, `+91` or `00` into
  E.164. It treats masked numbers (`X`, `*`, `•`) as unknown and gives `last10Digits` for lead lookup.
- **Business defaults:** idle timeout 300 s, heartbeat 25 s, scheduler delay 5 min, call-log settle 1.8 s,
  progressive preview 15 s, calling window 09:30–19:30 Asia/Kolkata.
- **Room:** schema exported to `app/schemas/.../1.json`, and there is no destructive fallback.
  - `PendingCallLogEntity` has two columns the harness table doesn't list: `sim_subscription_id` and `lead_name`.
  - Enum converters fall back to `UNKNOWN` instead of crashing on unexpected values.
- **Manifest:** all harness §1.3 permissions, the `WorkManagerInitializer` removed (Hilt factory instead), and
  `networkSecurityConfig` that blocks cleartext. `CallMonitorService` will be declared in Pass 1.3.
- **R8:** keeps DTOs, session models and the API interfaces. Strips `Log` and `Timber` `v`, `d` and `i` calls from release builds.
- **Version pins:**
  - `androidx.hilt` is pinned to 1.3.0, because 1.4.0 pulls Lifecycle 2.11, which needs AGP 9.1.
  - kotlinx-serialization is pinned to 1.11.0, the last release that works with Kotlin 2.3.20.

## Verification
- `gradlew assembleStgDebug assembleProdDebug assembleStgRelease assembleProdRelease testStgDebugUnitTest testProdDebugUnitTest`
  → BUILD SUCCESSFUL, R8 release builds OK.
- 27 unit tests pass: `PhoneNormalizerTest` (14), `NetworkErrorMapperTest` (8), `TokenAuthenticatorTest` (5).
  The token tests run against MockWebServer and an in-memory DataStore, and cover rotation, refresh rejection,
  a 500 keeping the session, a stale-token retry, and login never refreshing.
- Generated `BuildConfig` checked: stg → `com.akclinics.dialer.stg` + staging URL; prod → `com.akclinics.dialer` + empty URL.
- Guardrail grep: no `GlobalScope`, `runBlocking`, `!!`, wildcard imports, `LiveData`, or hardcoded hex colors.

## Changed Files
| Area | Files |
| :--- | :--- |
| Build | `build.gradle.kts`, `settings.gradle.kts`, `gradle/libs.versions.toml`, `app/build.gradle.kts`, `app/proguard-rules.pro` |
| Manifest & resources | `AndroidManifest.xml`; `values{,-night}/themes.xml`, `strings.xml`; `xml/backup_rules.xml`, `data_extraction_rules.xml`, `network_security_config.xml` (new) |
| App & DI | `DialerApplication`, `presentation/MainActivity`, `presentation/navigation/AppNavHost`; `di/{Coroutines,Network,Security,Database}Module` |
| `core/common` | `ApiResult`, `ApplicationScope`, `BusinessDefaults`, `DispatcherProvider`, `PhoneNormalizer`, `SuspendRunCatching` |
| `core/network` | `AuthInterceptor`, `TokenAuthenticator`, `NetworkErrorMapper`, `SafeApiCall`, `NetworkMonitor`, `NetworkConstants` |
| `core/security` | `SecureSessionManager`, `SecureStoreData`, `SecureStoreSerializer`, `SessionEvents` |
| `core/designsystem` | `Color`, `Type`, `Shape`, `Spacing`, `Theme`, `LeadStatusColor`; `component/` `LoadingView`, `EmptyStateView`, `ErrorRetryBanner`, `StatusPillBadge`, `ConfirmationDialog` |
| `data/local` | `DialerDatabase`, `DialerTypeConverters`; entities `Lead`, `MasterData`, `PendingCallLog`, `PendingRecording`, `ScheduledCall`; DAOs `Lead`, `MasterData`, `CallLog`, `Recording`, `Scheduler`; schema `1.json` |
| `data/remote` | `api/AuthRefreshApi`, `dto/ApiEnvelope`, `dto/AuthTokenDtos` |
| `domain/model` | `DomainError`, `CallEnums`, `SchedulerEnums` |
| Tests | `PhoneNormalizerTest`, `NetworkErrorMapperTest`, `TokenAuthenticatorTest` |
| Deleted | template `com/akclinics/akone/**` (activity, navigation, repository, screen, theme) and its two tests |
