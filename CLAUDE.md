# CLAUDE.md — AK Clinics Sales Dialer Android App

## Authoritative Project Specs
- **Product & Business Requirements:** `README.md`
- **Technical Phases, Guardrails & DoD:** `.claude/harness/harness.md`
- **Backend REST, WebSocket & DB Schema Contracts:** `.claude/backend/README_Backend.md`

Always follow the strict Pass-by-Pass execution discipline, exact API/DTO contracts, and Android OS guardrails in `.claude/harness/harness.md` (`CallLog.Calls.DURATION` talk-time detection, OEM recording scan + verified deletion via `WorkManager`, `TelecomManager.placeCall()` foreground-service auto-dialing, idempotent `client_call_uuid` Room persistence, sequential auto-call safety, and role-gated Media3 playback).

## Build & Verification Environment
- Gradle wrapper uses AGP 9 (`gradle/libs.versions.toml`) and requires JDK 17+ (`JAVA_HOME` pointing to Android Studio's JBR if system Java is older).
- Verify each Pass against its Definition of Done (`.\gradlew.bat assembleDebug testDebugUnitTest`).

## Integrated Official Android Skills (`.claude/skills/`)
Use the official Android skills installed in `.claude/skills/` when implementing or reviewing matching components:

| Skill | When to Apply in AK Clinics Dialer |
| :--- | :--- |
| `agp-9-upgrade` | Configuring AGP 9 Gradle build features (`buildConfig`, KSP for Room/Hilt, flavors, Kotlin toolchain) in Pass 0.1 and build updates. |
| `android-permissions-security` | Declaring and verifying manifest permissions (`CALL_PHONE`, `READ_PHONE_STATE`, `READ_PHONE_NUMBERS`, `READ_CALL_LOG`, `FOREGROUND_SERVICE_PHONE_CALL`, `FOREGROUND_SERVICE_DATA_SYNC`, `POST_NOTIFICATIONS`, `SYSTEM_ALERT_WINDOW`, `MANAGE_EXTERNAL_STORAGE`, `SCHEDULE_EXACT_ALARM`, `REQUEST_IGNORE_BATTERY_OPTIMIZATIONS`), securing `CallMonitorService`, and building `PermissionOnboardingScreen`. |
| `android-intent-security` | Securing `AutoCallAlarmReceiver`, `AutoCallActionReceiver`, `BOOT_COMPLETED` handling, notification `PendingIntent` actions (`Call Now`, `Snooze +5m`, `Pause Queue`), and `TelecomManager` / `ACTION_CALL` intents. |
| `anr-audit-and-fix` | Auditing `CallMonitorService`, `CallLogReader` (`ContentObserver`), `OemRecordingLocator` / `FileStabilityChecker`, Room queries, and `MainActivity.dispatchTouchEvent` (`UserInteractionTracker`) for main-thread blocking or ANR risks. |
| `android-profiler` | Profiling CPU, memory, wake locks (`AlarmManager` / `CallMonitorService`), battery drain, and UI jank on target agent handsets. |
| `edge-to-edge` | Handling system bar and IME insets across `MainActivity`, `PostCallDispositionBottomSheet`, search bars, and login/onboarding forms. |
| `jetpack-compose-performance` | Keeping recomposition fast on `CampaignListScreen`, `LeadListScreen`, `SchedulerQueueScreen` live countdowns, and `TeamLiveStatusScreen` WebSocket updates. |
| `adaptive` | Preserving UI, scroll, and `Media3 ExoPlayer` state across configuration changes and varying phone screen sizes. |
| `navigation-3` | Implementing Compose navigation patterns, dialogs/sheets, and role-based routing (`AppNavHost`). |
| `navigation-event` | Implementing predictive back / `NavigationBackHandler` (e.g., guarding active post-call wrap-up and multi-tab back stacks). |
| `testing-setup` | Setting up unit tests (`PhoneNormalizerTest`, `SchedulerRuleEngineTest`, `AgentPresenceFsmTest`, `OemRecordingLocatorTest`), instrumented Room tests (`DialerDatabaseTest`), and Compose UI tests. |
| `r8-analyzer` | Hardening `app/proguard-rules.pro` and optimizing release builds for `@Serializable` DTOs, Room entities, Retrofit, and OkHttp in Pass 6.2. |
| `android-cli` | Building, installing sideloaded APKs, inspecting device UI (`android layout`, `android screen`), managing SDK packages, and updating skills (`android skills update --all`). |

## Core Architecture & Stack Skills (`.claude/skills/`)
These project-tailored skills follow the `SKILL.md` standard and are grounded in official Android Developer documentation and `.claude/harness/harness.md`:

| Skill | When to Apply in AK Clinics Dialer |
| :--- | :--- |
| `android-architecture-mvvm` | Clean Architecture layering (`presentation` / `domain` / `data`), `@HiltViewModel` UDF, `SharingStarted.WhileSubscribed(5_000)`, `SavedStateHandle`, and Hilt modules. |
| `jetpack-compose-ui` | Stateful route + stateless screen separation, state hoisting, `collectAsStateWithLifecycle()`, `LaunchedEffect` / `DisposableEffect`, `LazyColumn` keys, `AKClinicsTheme` components, and `@Preview`s. |
| `kotlin-coroutines-flow` | Structured concurrency, `CancellationException` safety, `StateFlow` / `SharedFlow` / `callbackFlow` (`CallLogReader`, `TelephonyCallback`), dispatcher injection, and `runTest` testing. |
| `room-offline-first` | `DialerDatabase` (KSP, indices, unique `client_call_uuid`), reactive `Flow` DAOs, `@Transaction` sync, write-before-network idempotency, and `@HiltWorker` (`CallLogSyncWorker`, `RecordingUploadWorker`). |
| `retrofit-okhttp-error-handling` | Retrofit 2 + OkHttp 4 + `kotlinx.serialization`, `AuthInterceptor`, `TokenAuthenticator`, `ApiResult<T>` error mapping, PII redaction, `DialerWebSocketManager`, and 120s multipart uploads. |
| `dev-changelog-docs` | Runs via `.githooks/pre-commit` and `.githooks/pre-push` (plus AI-authored docs before commit) to generate `<=250`-line feature/module/pass docs with Mermaid flow diagrams under `.claude/development/{phase-number}/{feature-module}/`. |
