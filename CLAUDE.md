# CLAUDE.md — AK Clinics Sales Dialer Android App

## Authoritative Project Specs
- **Product & Business Requirements:** `README.md`
- **Technical Phases, Guardrails & DoD:** `.claude/harness/harness.md`
- **Live Backend Contract (authoritative, from staging Swagger):** `.claude/backend/CRM_API_v1.md` (raw snapshot `.claude/backend/swagger/`; Swagger UI `https://staging.akclinics.com/api/documentation/`, JSON `https://staging.akclinics.com/docs?api-docs.json`)
- **Target / Proposed Backend Contract:** `.claude/backend/README_Backend.md` — anything not in `CRM_API_v1.md` is `PENDING` (Gap Register §4); never call or invent it.
- **Coding Guardrails & Self-Audit Checklist:** `.claude/guardrails/guardrails.md`
- **Design System:** `.claude/design/design-tokens.json` (source of truth) → Android resources (`ak_*` colors, `ak_radius_*` dimens, `@font/inter`) → mapping rules in `.claude/design/DESIGN_SYSTEM.md`. Never hardcode hex colors, radii, or fonts in Kotlin.
- **Future Contact-Centre Scope (do NOT implement):** `.claude/roadmap/FUTURE_CONTACT_CENTRE.md` — IVR, queues, routing, Listen/Whisper/Barge, predictive dialling and other cloud-telephony items deferred on 2026-12-16; Phases 0–6 must only respect its forward-compatibility rules.
- **Confirmed Decisions:** `harness.md` §0.3 Decision Log (package `com.akclinics.dialer`, SDK 26/34/37, Navigation 3, flavors `stg`/`prod`, DataStore + Tink session storage, no FCM).

Always follow the strict Pass-by-Pass execution discipline, exact API/DTO contracts, and Android OS guardrails in `.claude/harness/harness.md` (`CallLog.Calls.DURATION` talk-time detection, OEM recording scan + verified deletion via `WorkManager`, `TelecomManager.placeCall()` foreground-service auto-dialing, idempotent `client_call_uuid` Room persistence, sequential auto-call safety, and role-gated Media3 playback).

## Build & Verification Environment
- Gradle wrapper uses AGP 9 (`gradle/libs.versions.toml`) and requires JDK 17+ (`JAVA_HOME` pointing to Android Studio's JBR if system Java is older).
- Product flavors: `stg` (STG, `https://staging.akclinics.com/api/v1/`) and `prod` (URL pending). Once flavors exist, verify each Pass against its Definition of Done with `.\gradlew.bat assembleStgDebug testStgDebugUnitTest` (before Pass 0.1 lands: `assembleDebug testDebugUnitTest`).
- Re-fetch the Swagger JSON at the start of any Pass that consumes the API and diff it against the snapshot in `.claude/backend/swagger/`; update `CRM_API_v1.md` and its Gap Register when it changes.
- Dev-doc git hooks: run `git config core.hooksPath .githooks` once per clone (requires Node on `PATH`).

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
| `jetpack-compose-performance` | Keeping recomposition fast on `TodayCallingScreen`, `LeadDetailScreen`, `SchedulerQueueScreen` live countdowns, and `TeamLiveStatusScreen` WebSocket updates. |
| `adaptive` | Preserving UI, scroll, and `Media3 ExoPlayer` state across configuration changes and varying phone screen sizes. |
| `navigation-3` | **The app's navigation library** (decided 2026-12-15): `NavKey` back stacks, Hilt `hiltViewModel()` entries, logged-in vs. anonymous routing, per-tab back stacks, dialogs/sheets, and role-based routing (`AppNavHost`). |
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
| `dev-changelog-docs` | Runs via `.githooks/post-commit` (generates and amends one doc per commit, filed by the `Pass X.Y` in the message), `.githooks/pre-commit` (250-line check) and `.githooks/pre-push` (fills gaps); AI agents should stage a hand-written doc with the commit instead. Generates `<=250`-line feature/module/pass docs with Mermaid flow diagrams under `.claude/development/{phase-number}/{feature-module}/`. |
