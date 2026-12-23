# AK Clinics Sales Dialer App — Technical Development Phases & AI Agent Context

> **Document Purpose:** This file is the single source of truth for AI coding agents and engineers implementing the **AK Clinics Android Sales Dialer App**. Every phase, pass, module, screen, component, state transition, API contract, and Android OS constraint is explicitly defined here. **Do not deviate from these contracts, invent undocumented endpoints, or introduce out-of-scope libraries/features.**

---

## 0. AI Agent Operating Protocol & Hard Guardrails

Any AI agent executing tasks from this document **MUST** obey the following non-negotiable rules:

### 0.1 Execution Discipline
1. **Strict Pass-by-Pass Execution:** Implement **one Pass at a time** in exact sequential order (`Pass 0.1` -> `Pass 0.2` -> `Pass 1.1` ...). Do not jump ahead or scaffold future phases prematurely.
2. **Contract Fidelity:** The **only consumable contract** is `.claude/backend/CRM_API_v1.md` (generated from the staging Swagger; raw snapshot in `.claude/backend/swagger/`). `.claude/backend/README_Backend.md` is the *target/proposed* contract: endpoints, fields, and WebSocket events present there but absent from `CRM_API_v1.md` are `PENDING` (see its Gap Register) — build them only behind repository interfaces and never call or invent them. Never rename JSON keys or invent new backend endpoints.
3. **Compile & Verify Gate:** Every Pass ends with a **Definition of Done (DoD)**. A Pass is incomplete until the project compiles cleanly, unit tests for that Pass pass, and every DoD item is satisfied.
4. **Zero Hallucinated Dependencies:** Only use libraries listed in Section 1.1. Do not add third-party dialer SDKs, VoIP/SIP SDKs, unofficial WhatsApp scrapers, or Accessibility-based audio recording hacks.

### 0.2 Non-Negotiable Android Technical Guardrails
1. **Call Duration & Connection Accuracy (CRITICAL):**
   * **NEVER** calculate talk duration by measuring `CALL_STATE_OFFHOOK` to `CALL_STATE_IDLE` (that erroneously includes ringing time).
   * **ALWAYS** wait for `CALL_STATE_IDLE`, pause/observe via `ContentObserver` on `CallLog.Calls.CONTENT_URI` (with a fallback settle delay of $1500\text{ ms}$ to $2000\text{ ms}$), and read `CallLog.Calls.DURATION` for the matching normalized phone number.
   * `is_connected = (duration_seconds > 0)`. Never invent carrier-level disconnect codes (`BUSY`, `SWITCHED_OFF`, `UNREACHABLE`).
2. **Call Recording Architecture (CRITICAL):**
   * **NEVER** use `MediaRecorder.AudioSource.VOICE_CALL` or `AccessibilityService` audio hacks (blocked on Android 10–15).
   * **ALWAYS** locate recordings written by the device's native OEM Auto Call Recorder via `MANAGE_EXTERNAL_STORAGE`, verify the file is no longer being written to, upload via `WorkManager`, and **ONLY** delete the local audio file after receiving HTTP `200 OK` with `"safe_to_delete_local": true`.
3. **Background Auto-Dialing Compliance (CRITICAL):**
   * Android 10+ blocks `startActivity()` from background services. Auto-dial execution **MUST** run from a Foreground Service with `SYSTEM_ALERT_WINDOW` granted and use `TelecomManager.placeCall()` (binding the selected company `PhoneAccountHandle` for Dual-SIM safety).
4. **Offline-First & Idempotency (CRITICAL):**
   * Every call log **MUST** generate a client-side UUID (`client_call_uuid`) **before** any network call and persist to Room DB first. All sync workers must safely retry without creating duplicate server records.
5. **Sequential Auto-Call Safety (CRITICAL):**
   * **NEVER** auto-dial Queue Item $N+1$ while the agent is currently `ON_CALL`, outside configured clinic business hours, or before Queue Item $N$ completes and exits wrap-up.
   * **ALWAYS** expose a one-tap `Pause / Snooze` action on every advance auto-call notification.
6. **Role Isolation & Audio Privacy (CRITICAL):**
   * Agents must never see `TeamLiveStatusScreen` or `TeamPerformanceScreen`.
   * QA/TL/Supervisor audio playback must stream strictly inside the app using `Media3 ExoPlayer` with **no download, share, or export intent**.

### 0.3 Decision Log (Confirmed by Product Owner)
| Date | Decision |
| :--- | :--- |
| 2026-12-15 | Package / `applicationId` / `namespace` = `com.akclinics.dialer` (replaces scaffold `com.akclinics.akone`). |
| 2026-12-15 | SDK levels: `minSdk = 26`, `targetSdk = 34`, `compileSdk = 37` (compile level dictated by locked AndroidX versions; scaffold already builds against 37). |
| 2026-12-15 | Navigation = **Jetpack Navigation 3** (`navigation3-runtime/ui` + `lifecycle-viewmodel-navigation3`) with Hilt; replaces "Type-safe Navigation Compose". Follow the `navigation-3` skill (`modular-hilt`, `conditional`, `multiple-backstacks`, `bottomsheet` recipes). |
| 2026-12-15 | Environments: two product flavors only — `stg` (STG) and `prod` (PROD). No `dev` flavor. |
| 2026-12-15 | Backend contract source = staging Swagger (`CRM_API_v1.md`). Refresh token via `POST /auth/refresh` (rotation). QA role & recordings list to come from Swagger (currently gaps G-02, G-15). |
| 2026-12-15 | No FCM / Firebase: login sends no `fcm_token` (live login body is `{email, password}` only). |
| 2026-12-15 | Secure storage = **Jetpack DataStore + Google Tink AEAD** (AES-256-GCM keyset wrapped by an Android Keystore master key) behind `SecureSessionManager`. `EncryptedSharedPreferences` (deprecated) is **not** used. |
| 2026-12-15 | Approved additions: `kotlinx-collections-immutable` (guardrail §7.2) and core library desugaring (`desugar_jdk_libs`) for `java.time` on API 26+. |
| 2026-12-15 | Business rules: use harness defaults (§1.4, calling window 09:30–19:30 IST, idle 300 s, next auto-call only after wrap-up) until management confirms README §8. |
| 2026-12-15 | Swagger confirmed complete. No campaign endpoints: the agent calling list is **Today Calling — Dump 1**; lead detail = `leads/lookup`; disposition = CRM lead-status grade + `POST leads/{lead}/call-logs`, submitted once after the post-call form. Local schemas (`README_Backend.md`, Room plan §Pass 0.1.3) are aligned to the live API. |
| 2026-12-15 | Dev-doc git hooks enabled per clone via `git config core.hooksPath .githooks`. |
| 2026-12-16 | **Inbound requirements review adopted (SIM-feasible items only).** Added to the passes: inbound call outcome (Answered / Missed / Rejected / Blocked) + ringing time (Pass 1.3), telephony call-event sync incl. missed / rejected / unknown-number calls (Pass 2.1, G-18), create lead for new inbound callers (Pass 1.2 / 2.1, G-07), missed-call callback ownership, follow-up status and ageing (Pass 3.1, G-19), Progressive Dialling Session (new Pass 3.3, no new endpoint), inbound KPIs (Pass 5.1 / 5.2), inbound / missed-call ageing / lead-outcome reports (new Pass 5.3, G-20), QA call review + evaluation scorecard (Pass 6.1, G-15 / G-21). |
| 2026-12-16 | **Contact-centre features are out of scope** for Phases 0–6: dedicated campaign numbers, IVR, queues, ACD / priority routing (top 10 advisors), abandoned and waiting-time tracking, recording every call on any handset, Listen / Whisper / Barge, predictive dialling, tracked transfer / hold, queue wallboard, 30 concurrent calls. AK Clinics uses **no cloud telephony or PBX** (the CRM's `exotel_calling_enabled` flag is unused). Future work is specified in `.claude/roadmap/FUTURE_CONTACT_CENTRE.md`; do not implement any of it. |
| 2026-12-16 | **Lead intake & ownership:** leads arrive automatically from digital marketing (Google Ads, Meta Ads, website) or manually from agents for new inbound callers. Leads are **not** assigned to campaigns; the CRM auto-assigns each fresh lead to one agent by internal rules, and agents work their daily dump by follow-up date. An inbound call's "campaign" for reporting = the caller's `lead_source`. |
| 2026-12-16 | **Data export** (CSV / Excel) is a CRM-web feature for authorised roles (G-22). The Android app never exports patient data or audio. |

---

## 1. Locked Tech Stack, Project Structure & Configuration

*(Confirm these defaults before running Pass 0.1. If any stack choice changes, update this section first.)*

### 1.1 Tech Stack & Approved Libraries

| Layer | Locked Choice | Exact Specification / Notes |
| :--- | :--- | :--- |
| **Language** | Kotlin `2.0+` | Coroutines + `StateFlow` / `SharedFlow` |
| **SDK Levels** | `minSdk = 26` (Android 8.0), `targetSdk = 34` (Android 14), `compileSdk = 37` | Sideloaded enterprise APK (not Play Store distributed) |
| **UI Toolkit** | Jetpack Compose (BOM) + Material 3 | Single-Activity (`MainActivity`), **Jetpack Navigation 3** (`NavDisplay` + `NavKey` back stacks) |
| **Architecture** | Clean Architecture + MVVM (UDF) | `UI (Compose)` -> `ViewModel (StateFlow)` -> `UseCase / Repository` -> `Data Sources` |
| **DI** | Dagger Hilt (KSP) | `hilt-android`, `androidx.hilt:hilt-lifecycle-viewmodel-compose` (`hiltViewModel()` for Nav3 entries), `androidx.hilt:hilt-work` |
| **Networking (REST)** | Retrofit 2 + OkHttp 4 | `kotlinx.serialization` (`retrofit2-kotlinx-serialization-converter`); unwrap CRM `{status, code, message, data}` envelope |
| **Networking (WS)** | OkHttp 4 `WebSocket` | Managed inside a singleton `DialerWebSocketManager` (endpoint PENDING — gap G-01/G-13) |
| **Local Database** | Room `2.6+` (KSP) | Offline cache + durable outbound sync queues |
| **Secure Storage** | Jetpack DataStore + Google Tink (`tink-android`) AEAD | Keystore-wrapped Tink keyset encrypts the serialized session (access/refresh token, user, permissions, SIM ID, config). No `EncryptedSharedPreferences`. |
| **Immutable UI Collections** | `kotlinx-collections-immutable` | `ImmutableList` in all `@Immutable` UI state (guardrails §7.2) |
| **Java Time Backport** | Core library desugaring (`desugar_jdk_libs`) | `java.time` APIs on `minSdk 26` edge cases |
| **Background Sync** | AndroidX `WorkManager` | Guaranteed upload of call logs & recordings with backoff |
| **Exact Scheduling** | `AlarmManager` (`setExactAndAllowWhileIdle`) | Two-stage countdown notification + auto-dial trigger |
| **Audio Playback** | AndroidX `Media3 ExoPlayer` | Role-gated streaming playback of uploaded recordings |
| **Logging** | Timber | Redact auth headers & phone PII in release builds |

### 1.2 Mandatory Package Structure (`com.akclinics.dialer`)

```text
com.akclinics.dialer/
├── DialerApplication.kt                # @HiltAndroidApp + WorkManager Configuration.Provider
├── core/
│   ├── common/                         # ApiResult, PhoneNormalizer, DateTimeUtils, Constants
│   ├── designsystem/                   # AKClinicsTheme, Color, Type, Reusable UI Components
│   ├── network/                        # AuthInterceptor, TokenAuthenticator, NetworkMonitor
│   ├── security/                       # SecureSessionManager (tokens, role, SIM slot, config)
│   └── permissions/                    # PermissionChecker, BatteryOptimizationHelper
├── data/
│   ├── local/
│   │   ├── DialerDatabase.kt
│   │   ├── entity/                     # LeadEntity, LeadStatusEntity, ProcedureCategoryEntity, CountryEntity,
│   │   │                               # ScheduledCallEntity, PendingCallLogEntity, PendingRecordingEntity
│   │   └── dao/                        # LeadDao, MasterDataDao, SchedulerDao, CallLogDao, RecordingDao
│   ├── remote/
│   │   ├── api/                        # AuthApi, LeadApi, MasterDataApi (live);
│   │   │                               # SchedulerApi, CallApi, AgentStatusApi, PerformanceApi (PENDING)
│   │   ├── dto/                        # Exact JSON DTOs matching CRM_API_v1.md (ApiEnvelope<T>)
│   │   └── ws/                         # WsEnvelope, WsDtos, DialerWebSocketManager
│   └── repository/                     # Concrete Repository implementations
├── domain/
│   ├── model/                          # Pure Kotlin domain models & Enums
│   ├── repository/                     # Repository interfaces
│   └── usecase/                        # Focused business logic (SchedulerRuleEngine, etc.)
├── telephony/
│   ├── SimDialerManager.kt             # TelecomManager.placeCall() + Dual-SIM slot binding
│   ├── CallMonitorService.kt           # Foreground Service + TelephonyCallback
│   ├── CallLogReader.kt                # ContentObserver + CallLog.Calls exact duration query
│   ├── ActiveCallTracker.kt            # In-memory & persisted active call context
│   └── recording/
│       ├── OemRecordingLocator.kt      # OEM directory scanner & timestamp/phone matcher
│       └── FileStabilityChecker.kt     # Ensures OEM recorder finished flushing file
├── scheduler/
│   ├── AutoCallAlarmScheduler.kt       # Exact AlarmManager wrapper
│   ├── AutoCallAlarmReceiver.kt        # BroadcastReceiver for stage-A alert & stage-B dial
│   ├── AutoCallNotificationManager.kt  # Countdown notification + Call Now / Snooze / Pause actions
│   └── SchedulerRuleEngine.kt          # Clinic hours cutoff, collision guard, chaining logic
├── presence/
│   ├── AgentPresenceController.kt      # Deterministic FSM: ONLINE / IDLE / ON_CALL / OFFLINE
│   └── UserInteractionTracker.kt       # Activity touch hook + idle timeout coroutine
├── worker/
│   ├── CallLogSyncWorker.kt            # Batch & single call log sync
│   └── RecordingUploadWorker.kt        # Multipart audio upload + verified local deletion
├── presentation/
│   ├── MainActivity.kt                 # Single Activity + dispatchTouchEvent hook
│   ├── navigation/                     # AppNavHost, RoleBasedBottomBar, Routes
│   ├── auth/                           # LoginScreen, PermissionOnboardingScreen
│   ├── leads/                          # TodayCallingScreen, LeadLookupScreen, LeadDetailScreen
│   ├── disposition/                    # PostCallDispositionBottomSheet
│   ├── scheduler/                      # SchedulerQueueScreen
│   ├── livestatus/                     # TeamLiveStatusScreen (TL/Supervisor/Admin)
│   ├── performance/                    # AgentPerformanceScreen, TeamPerformanceScreen
│   └── settings/                       # SettingsHealthScreen, RecordingPlayerDialog
└── di/                                 # NetworkModule, DatabaseModule, RepositoryModule, TelephonyModule
```

### 1.3 Required `AndroidManifest.xml` Declarations
* **Permissions:**
  * `INTERNET`, `ACCESS_NETWORK_STATE`
  * `CALL_PHONE`, `READ_PHONE_STATE`, `READ_PHONE_NUMBERS`, `READ_CALL_LOG`
  * `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_PHONE_CALL`, `FOREGROUND_SERVICE_DATA_SYNC`
  * `POST_NOTIFICATIONS` (API 33+)
  * `SYSTEM_ALERT_WINDOW` (Required for background auto-dial launch)
  * `MANAGE_EXTERNAL_STORAGE` (Required for OEM recording folder access & local cleanup; sideloaded app)
  * `SCHEDULE_EXACT_ALARM` / `USE_EXACT_ALARM`
  * `REQUEST_IGNORE_BATTERY_OPTIMIZATIONS`, `RECEIVE_BOOT_COMPLETED`, `WAKE_LOCK`
* **Foreground Service Declaration:**
  * `CallMonitorService` declared with `android:foregroundServiceType="phoneCall|dataSync"` and `android:exported="false"`.

### 1.4 Configurable Business Constants (Local defaults; server override PENDING — gap G-04, live `GET /auth/me` has no `config`)
* `DEFAULT_IDLE_TIMEOUT_SECONDS = 300` (5 minutes)
* `DEFAULT_HEARTBEAT_INTERVAL_SECONDS = 25`
* `DEFAULT_SCHEDULER_DELAY_MINUTES = 5`
* `CLINIC_CALLING_START_TIME = "09:30"` (IST, `Asia/Kolkata`)
* `CLINIC_CALLING_END_TIME = "19:30"` (IST, `Asia/Kolkata`)
* `CALL_LOG_SETTLE_DELAY_MS = 1800L`
* `PROGRESSIVE_PREVIEW_SECONDS = 15` (Progressive Dialling Session preview countdown; pending management confirmation, README §8)

---

## 2. Phase-Wise Technical Implementation Plan

---

# PHASE 0: Project Foundation, Core Infrastructure & Authentication
**Goal:** Establish a rock-solid, compile-verified project skeleton with DI, networking, encrypted session management, Room database, AK Clinics theming, authentication, and mandatory Android permission/SIM onboarding.

---

### Pass 0.1 — Core Infrastructure, Networking, Database & Theme
**Modules Covered:** `core`, `di`, `data/local`, `data/remote`

#### Feature 0.1.1: Build Configuration & Environment Flavors
* **Sub-Components:**
  * Rename `namespace` / `applicationId` / source packages to `com.akclinics.dialer`; set SDK levels per §1.1.
  * Configure `productFlavors` (`stg`, `prod`; dimension `environment`) with `BuildConfig.BASE_URL` and `BuildConfig.WS_URL`. `stg` BASE_URL = `https://staging.akclinics.com/api/v1/`; `prod` URLs and both WS URLs are PENDING (gap G-01) — keep placeholders that fail fast, never guess hosts.
  * Enable KSP for Room and Hilt, Kotlinx Serialization plugin, core library desugaring, and `buildConfig = true`.
  * Configure `DialerApplication` implementing `Configuration.Provider` for `HiltWorkerFactory` (mandatory for `@HiltWorker`).

#### Feature 0.1.2: Core Utilities & Network Layer
* **Sub-Components:**
  * `PhoneNormalizer`: Pure Kotlin utility normalizing Indian/international inputs (strips spaces, dashes, brackets; converts 10-digit numbers to `+91XXXXXXXXXX`; exposes `last10Digits(phone: String)` for fuzzy OEM filename & CallLog matching).
  * `ApiResult<T>`: Sealed interface (`Success(data)`, `HttpError(code, message, fieldErrors)`, `NetworkError(throwable)`); parses the CRM envelope (`status`, `code`, `message`, `data`) and `422` `data.errors` / `data.messages` per `CRM_API_v1.md` §2.
  * `SecureSessionManager`: Backed by DataStore + Tink AEAD; stores `accessToken`, `refreshToken`, `accessTokenExpiresAt`, `userId` (Long), `roles`, `permissions`, `isSuperAdmin`, `deviceId` (persisted local UUID, not yet sent — gap G-05), `selectedSimSubscriptionId`, `oemRecordingDirUri`, and runtime config (`idleTimeoutSeconds`, `heartbeatIntervalSeconds`, `defaultSchedulerDelayMinutes`, local defaults from §1.4).
  * `AuthInterceptor`: Injects `Authorization: Bearer <access_token>` on all requests except `POST /auth/login` and `POST /auth/refresh`. (`X-Device-Id` is not in the live contract — do not send until gap G-05 closes.)
  * `TokenAuthenticator`: on `401`, single-flight (`Mutex`) `POST /auth/refresh`; persist the **rotated** refresh token atomically; on refresh `401`, clear session and emit `AuthExpired`. Never auto-retry `429`.
  * `NetworkModule`: Provides `Json` (`ignoreUnknownKeys = true`, `encodeDefaults = true`), `OkHttpClient` (30s connect/read/write timeouts; separate upload client with 120s write timeout for multipart audio), and `Retrofit`.

#### Feature 0.1.3: Room Database Foundation
* **Sub-Components:**
  * Create `DialerDatabase` (`version = 1`, `exportSchema = true`). The tables mirror the live CRM API (`README_Backend.md` Part A). Server IDs are `Long`; `client_call_uuid` is a client `String` UUID:
    * `leads` — `id` PK, `name`, `mobile`, `mobile_country_code`, `is_phone_masked`, `phone_last10` (derived), `alternate_mobile`, `alternate_mobile_country_code`, `email`, `gender`, `city`, `lead_status_id`, `lead_status_name`, `lead_stage_id`, `lead_stage_name`, `lead_owner_id`, `lead_owner_name`, `procedure_category_id`, `procedure_category_name`, `lead_source`, `followup_date`, `created_at`, `called_today`, `today_call_status`, `description`, `in_dump1` (bool), `local_dirty` (bool), `cached_at`.
    * `lead_statuses` — `id` PK, `name`, `color`, `is_lost`, `max_followup_days`, `followup_locked_to_appointment`, `sort_index`.
    * `procedure_categories` — `id` PK, `name`.
    * `countries` — `country_code` PK, `name`, `max_phone_length`.
    * `pending_call_logs` — `client_call_uuid` (unique), `lead_id` (nullable), `phone_number`, `direction`, `dial_trigger`, `connection_status`, `duration_seconds`, `started_at`, `ended_at`, the CRM form fields (`call_summary`, `lead_status_id`, `followup_date`, `procedure_category_id`, `extra_fields_json` for the Grade 6C / questionnaire fields), `wrap_up_state` (`AWAITING_FORM | SUBMITTED | SKIPPED | NOT_REQUIRED`), `sync_status` (`PENDING | IN_FLIGHT | SYNCED | NEEDS_RECONCILIATION | FAILED`), `server_call_log_id`.
      * Inbound tracking fields (decision 2026-12-16): `call_type` (`OUTGOING | ANSWERED | MISSED | REJECTED | BLOCKED | UNKNOWN`, from `CallLog.Calls.TYPE`), `ring_started_at`, `answered_at` (nullable), `ring_duration_seconds` (inbound only, nullable), `lead_source` (snapshot at call time), and `event_sync_status` (same enum as `sync_status`) for the telephony call-event sync (G-18), which is independent of the CRM form sync.
    * `pending_recordings` and `scheduled_calls` — table shells only (their endpoints are PENDING: G-11, G-12). `scheduled_calls` includes the missed-call ownership fields (G-19): `owner_user_id`, `followup_status` (`PENDING | ATTEMPTED | CONNECTED | CLOSED`), `attempt_count`, `missed_count`, `missed_at`, `source_client_call_uuid`.
    * No `campaigns` table: the agent's calling list is Today Calling Dump 1 (decision 2026-12-15).
  * Add indices: on `leads`, `(lead_owner_id, lead_status_id)`, `(phone_last10)` and `(followup_date)`; on `pending_call_logs`, a unique index on `client_call_uuid` plus `(sync_status)`.

#### Feature 0.1.4: Design System (`AKClinicsTheme`)
* **Sub-Components:**
  * Tokens come **only** from `.claude/design/design-tokens.json`, already generated as resources (`res/values(-night)/colors.xml`, `res/values/dimens.xml`, `res/font/inter.xml`). Follow `.claude/design/DESIGN_SYSTEM.md` for the M3 color-role, type-scale (Inter 300–700), shape (8 / 10 / 16 / pill) and CRM lead-status color mappings.
  * Material 3 theme tokens (`Primary`, `Secondary`, `StatusOnlineGreen` = `ak_status_online`, `StatusOnCallBlue` = `ak_status_on_call`, `StatusIdleAmber` = `ak_status_idle`, `StatusOfflineGrey` = `ak_status_offline`, `HighValueGold` = `ak_high_value`, `ErrorRed` = `ak_error`) plus `AKExtendedColors` (success, info, warning, gray scale, page, border, divider). Light and dark schemes; no dynamic color (brand colors are fixed).
  * Reusable composables: `LoadingView`, `EmptyStateView`, `ErrorRetryBanner`, `StatusPillBadge`, `ConfirmationDialog`.

#### Pass 0.1 Definition of Done (DoD)
* Project compiles cleanly with zero Hilt/KSP errors.
* Unit tests pass for `PhoneNormalizer` (handles `+91`, `0`, `91`, spaces, hyphens, 10-digit strings).

---

### Pass 0.2 — Authentication, Role Routing & Permission/SIM Onboarding
**Modules Covered:** `presentation/auth`, `core/permissions`, `presentation/navigation`

#### Feature 0.2.1: `LoginScreen`
* **API Contract (live, `CRM_API_v1.md` §3.1):** `POST /auth/login` -> `GET /auth/me`; `POST /auth/refresh`; `POST /auth/logout`.
* **UI & State Components (`LoginViewModel`):**
  * `LoginUiState(email, password, isPasswordVisible, isLoading, errorMessage)`.
  * Client-side email format + non-blank password validation; surface `422` field errors and a friendly `429` "too many attempts — wait a minute" message (login is limited to 5/min).
  * Submits login payload `{ "email", "password" }` only (no `device_id` / `fcm_token` in live contract).
  * On `200 OK`: persists `data.access_token`, `data.refresh_token`, `expires_in`, and `data.user` (`roles`, `permissions`, `is_super_admin`) into `SecureSessionManager`, calls `GET /auth/me` on cold start to revalidate, applies local config defaults (§1.4), and navigates to `PermissionOnboardingScreen` (if required permissions or SIM slot are missing) or the home shell.
  * Rejects login with a clear message if `user.is_active == false`.

#### Feature 0.2.2: `PermissionOnboardingScreen` & Dual-SIM Picker
* **Sub-Components:**
  * `PermissionHealthChecklist`: Evaluates and renders interactive **Grant / Granted** rows for:
    1. Phone & Call Logs (`CALL_PHONE`, `READ_PHONE_STATE`, `READ_PHONE_NUMBERS`, `READ_CALL_LOG`) — **Mandatory**.
    2. Notifications (`POST_NOTIFICATIONS` on API 33+) — **Mandatory**.
    3. Display Over Other Apps (`Settings.ACTION_MANAGE_OVERLAY_PERMISSION`) — **Mandatory for background auto-dial**.
    4. Exact Alarms (`Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM` on API 31+) — **Mandatory for 5-min scheduler**.
    5. Ignore Battery Optimizations (`Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS`) — **Mandatory**.
    6. All Files Access (`Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION` on API 30+) — **Required for OEM call recording upload/cleanup**.
  * `CompanySimSelectorComponent`: Uses `SubscriptionManager.activeSubscriptionInfoList` to list available SIMs (Slot 1 / Slot 2, carrier name, number) and forces the agent to bind the **AK Clinics Company SIM** (`selectedSimSubscriptionId`).
  * Blocks proceeding to the main app until all Mandatory items + Company SIM selection are satisfied (All Files Access can allow a "Skip with Warning" flag only if QA confirms a non-recording test device).

#### Feature 0.2.3: Role-Based Navigation Shell (`AppNavHost`)
* **Sub-Components:**
  * Built with Navigation 3: top-level `NavKey` back stacks per tab (`multiple-backstacks` recipe) and logged-in vs. anonymous routing (`conditional` recipe).
  * `UserRole` is **derived** in a pure domain mapper from `AuthUser.roles[]` / `permissions[]` / `is_super_admin` (`is_super_admin` ⇒ `ADMIN`). The exact role strings / permission names are PENDING (gap G-02); until confirmed, unknown roles fall back to the least-privileged `AGENT` shell.
  * Dynamically constructs bottom navigation tabs based on `UserRole`:
    * `AGENT`: **Today Calling** (Dump 1), **Queue**, **Performance**, **Settings**.
    * `TEAM_LEADER` / `SUPERVISOR` / `ADMIN`: **Live Board**, **Team KPIs**, **Today Calling** *(owner filter; read/call)*, **Settings**.
    * Tabs whose backend is PENDING (Queue, Performance, Live Board, Team KPIs, Call Review) render a "Coming soon" placeholder until their gap closes.
    * `QA`: **Call Review** (search, playback, evaluation), **Team KPIs**, **Settings**.
    * Team KPIs hosts the Pass 5.3 reports (Inbound, Missed-Call Ageing, Lead Outcomes) as sub-tabs, so no extra bottom-nav tab is needed.
  * Implements Logout (`POST /auth/logout`): stops `CallMonitorService`, closes WebSocket, cancels scheduled alarms, clears `SecureSessionManager` + Room tables, and navigates to `LoginScreen`. Local cleanup runs even if the logout request fails (token may already be revoked). **Warn and block logout while un-synced call logs/recordings exist**, offering Force Sync first.

#### Pass 0.2 Definition of Done (DoD)
* User can log in against the `stg` API (`https://staging.akclinics.com/api/v1/`), survive an access-token expiry via `POST /auth/refresh` without re-login, persist session across cold app restarts, complete all permission grants + SIM selection, and land on the correct role-based bottom navigation shell.

---

# PHASE 1: Today Calling List, Lead Lookup & One-Tap SIM Auto-Dialer
**Goal:** Enable agents to view their CRM "Today Calling — Dump 1" list offline-first, look up and inspect patient details and history, initiate one-tap calls on the locked company SIM, and reliably capture call lifecycle states & exact `CallLog.Calls` talk duration.

---

### Pass 1.1 — Lead Data Layer & Masters (Offline-First Repository)
**Modules Covered:** `data/local`, `data/remote`, `data/repository`

#### Feature 1.1.1: API & DTO Contracts (live — `CRM_API_v1.md` §3.2–3.3)
* `LeadApi`:
  * `GET leads/today-calling/dump-1?page=&per_page=&lead_status_id=&procedure_category_id=&call_status=&sort_by=&followup_date_from=&followup_date_to=&created_at_from=&created_at_to=&phone=&q=&lead_owner_id=` → `Dump1LeadItem` + `meta`
  * `GET leads/lookup?phone=` (≥ 8 digits) → `LeadLookupItem` (`404` = unknown caller)
  * `GET leads/lookup/{lead}/call-logs?page=&per_page=` → `call_logs[]` (untyped: decode as `JsonObject` and map known keys defensively; G-08)
  * `GET leads/lead-statuses` → `LeadStatusItem[]`
* `MasterDataApi` (public, no token): `GET procedure-categories`, `GET countries`.
* DTO rules: decode through the `ApiEnvelope<T>` wrapper; nested `{id,name}` objects in Dump 1 and flat `*_id` / `*_name` fields in Lookup both map to **one** domain `Lead` model.

#### Feature 1.1.2: Room Persistence & Repository Sync
* `LeadRepositoryImpl`:
  * Exposes reactive `Flow<List<Lead>>` for Today Calling. Filters: `leadStatusId`, `procedureCategoryId`, `callStatus` (`connected` / `not_connected` / not called today), and search by `name` or phone.
  * `refreshDump1()` pages through `dump-1` (`per_page = 100`) and replaces the `in_dump1` set inside one Room `@Transaction`.
  * `findLeadByPhone(rawPhone: String): Lead?` → checks Room first (`phone_last10`), then falls back to `GET leads/lookup` when online and caches the result (`in_dump1 = false`).
  * Masked numbers (`is_phone_masked`) are never dialable (G-03). The UI shows "Number hidden — permission `leads.view-phone` required".
* `MasterDataRepositoryImpl`: caches `lead_statuses`, `procedure_categories` and `countries`; refreshes once per login and on pull-to-refresh.

#### Pass 1.1 Definition of Done (DoD)
* The Today Calling list and masters load instantly from Room when offline and sync cleanly when online.
* `findLeadByPhone()` matches `+919811223344`, `09811223344`, and `9811223344` identically (local), and resolves an unknown number via `leads/lookup` when online.
* Masked-number detection is unit-tested (e.g. `98XXXXXX44`, `******3344`).

---

### Pass 1.2 — Today Calling List, Lead Lookup & Lead Detail Screens
**Modules Covered:** `presentation/leads` (replaces `presentation/campaigns`)

#### Feature 1.2.1: `TodayCallingScreen` (Dump 1)
* **Components:**
  * Top app bar showing Agent Name, Live Status Dot (wired in Phase 4), and manual Refresh button.
  * Summary strip: total in list, called today, connected today, not connected (derived from `called_today` / `today_call_status`).
  * Debounced ($300\text{ ms}$) Search Bar (name / mobile, maps to `q`).
  * Filter chips: `All`, `Not Called Today`, `Connected`, `Not Connected`, plus a Lead Status (grade) dropdown and a Procedure Category dropdown. Sort menu uses `sort_by` (`priority` default).
  * `LeadListItemCard`:
    * `name`, `mobile` (or "Number hidden" if masked), a `lead_status` pill coloured from `LeadStatusItem.color`, `procedure_category`, `lead_source`, `followup_date` in IST, and a called-today badge (`today_call_status`).
    * Primary **One-Tap Call Button** (triggers `SimDialerManager`; disabled when the number is masked).
    * Card tap navigates to `LeadDetailScreen`.
  * Pull-to-refresh (`PullToRefreshBox`), paging by `page` / `per_page` with a `meta.last_page` stop, shimmer loading, empty state.

#### Feature 1.2.2: `LeadLookupScreen`
* Phone input (≥ 8 digits, validated against `countries.max_phone_length`) → `GET leads/lookup`. A match opens `LeadDetailScreen`; a `404` shows "No lead found" with a **Create Lead** button that opens `CreateLeadScreen` (Feature 1.2.4).

#### Feature 1.2.3: `LeadDetailScreen`
* **Components:**
  * Patient Header Card: `name`, `mobile`, `alternate_mobile` (separate call button when `has_alternate_mobile`), `city` / `state_name`, `gender`, `lead_source_name`, `lead_owner_name`, `lead_stage_name`, `lead_status_name` pill, `procedure_category_name`.
  * `description` and Follow-up Banner (`followup_date`).
  * Action Row: **Call Now**, **Log Call Manually** (opens the post-call form without dialing; Phase 2). **Add to Callback Queue** stays hidden until G-12 closes.
  * Call History Timeline (`GET leads/lookup/{lead}/call-logs`, paged): connection status, duration, summary, status and date. Map fields defensively until G-08 is typed.

#### Feature 1.2.4: `CreateLeadScreen` (new inbound callers — decision 2026-12-16)
* **Why:** agents add leads manually for new patients who call in (the other intake path is automatic from digital marketing).
* **Entry points:** `LeadLookupScreen` `404`, and the post-call form after a connected call from an unknown number (Feature 2.1.2).
* **Fields:** `name*`, `mobile*` (pre-filled from the call, normalized by `PhoneNormalizer`), `mobile_country_code` (from `countries`), `procedure_category_id` (dropdown), `lead_source_id` (dropdown from `GET /lead-sources`, PENDING with G-07), `description`.
* **Contract:** `POST /leads` (G-07, PENDING). Built behind `LeadRepository.createLead()`; until the endpoint exists the button shows "Coming soon" and the call stays an unknown-number call event (Pass 2.1). Never invent the endpoint.
* On success: upserts the returned lead into Room, links any local unknown-number call rows with the same `phone_last10` to the new `lead_id`, and opens `LeadDetailScreen`. Ownership comes from the CRM's auto-assignment rules; the app does not set an owner.

#### Pass 1.2 Definition of Done (DoD)
* Agents can browse and filter Today Calling, look up a lead by phone, open lead history, and tap Call from either `TodayCallingScreen` or `LeadDetailScreen`. Masked numbers are clearly non-dialable.
* `CreateLeadScreen` validates required fields and phone length offline; with G-07 still open it is reachable but disabled with a "Coming soon" state.

---

### Pass 1.3 — SIM Auto-Dialer Engine, Foreground Monitor & Exact Duration Reader
**Modules Covered:** `telephony`

#### Feature 1.3.1: `SimDialerManager`
* **Technical Spec:**
  * Accepts `DialRequest(leadId: Long?, phoneNumber: String, dialTrigger: DialTrigger, queueItemId: Long?)` (`DialTrigger` = `MANUAL_TAP | AUTO_SCHEDULER | PROGRESSIVE | INCOMING`; `PROGRESSIVE` is used from Pass 3.3). Rejects masked numbers.
  * Guards against concurrent calls: rejects if `ActiveCallTracker.isCallInProgress == true`.
  * Generates `clientCallUuid = UUID.randomUUID().toString()` and registers the pending outbound call context in `ActiveCallTracker` (persisted to `SharedPreferences`/Room in case of process pressure).
  * Resolves the company SIM's `PhoneAccountHandle` via `TelecomManager.callCapablePhoneAccounts` matched against `selectedSimSubscriptionId`.
  * Places call via `TelecomManager.placeCall(Uri.fromParts("tel", normalizedPhone, null), extrasBundle)` with `TelecomManager.EXTRA_PHONE_ACCOUNT_HANDLE`.
  * Fallback: if `placeCall` throws `SecurityException`, falls back to `Intent(Intent.ACTION_CALL)` with `FLAG_ACTIVITY_NEW_TASK` + SIM slot extras.

#### Feature 1.3.2: `CallMonitorService` (Foreground Service)
* **Technical Spec:**
  * Runs continuously while agent duty is active with a low-priority persistent notification (*"AK Clinics Dialer Active — Ready for calls"*).
  * Registers `TelephonyCallback` (`CallStateListener`) on API 31+ (and deprecated `PhoneStateListener` on API 26–30).
  * Handles exact transitions:
    * `CALL_STATE_RINGING`: Records inbound `incomingNumber`, captures `ringStartedAt = Instant.now()`, resolves `LeadEntity` via `findLeadByPhone()`, sets `ActiveCallTracker` direction = `INBOUND`, emits `ON_CALL` presence event. (On API 31+ `TelephonyCallback.CallStateListener` gives no number; the number comes from `CallLogReader` after the call.)
    * `CALL_STATE_OFFHOOK`: Marks call active, captures `offhookTimestamp`; when coming from `RINGING` (inbound answered) it is also `answeredAt`. Emits `ON_CALL` presence event.
    * `CALL_STATE_IDLE` (coming from `RINGING` or `OFFHOOK`):
      * Marks `endedAt = Instant.now()`.
      * Emits return-to-`ONLINE` presence event.
      * Invokes `CallLogReader.readLatestMatchingCall(phoneNumber, startedAt)`.

#### Feature 1.3.3: `CallLogReader` (Exact Connected vs. Not Connected Engine)
* **Technical Spec:**
  * Registers a one-shot `ContentObserver` on `CallLog.Calls.CONTENT_URI` with a timeout/fallback delay of $1800\text{ ms}$ (ensures the Android system dialer has flushed the call entry).
  * Queries `CallLog.Calls` sorted by `DATE DESC LIMIT 5` where `DATE >= startedAtMillis - 10_000L`.
  * Matches row by `PhoneNormalizer.last10Digits(rowNumber) == PhoneNormalizer.last10Digits(targetPhone)`.
  * Extracts:
    * `durationSeconds = row.duration` (exact talk time in seconds).
    * `isConnected = durationSeconds > 0`.
    * `callType = row.type` (`OUTGOING_TYPE`, `INCOMING_TYPE`, `MISSED_TYPE`, `REJECTED_TYPE`, `BLOCKED_TYPE`).
  * **Inbound Outcome Mapping (pure, unit-tested `InboundOutcomeMapper` — decision 2026-12-16):** `INCOMING_TYPE` → `ANSWERED`, `MISSED_TYPE` → `MISSED`, `REJECTED_TYPE` → `REJECTED`, `BLOCKED_TYPE` → `BLOCKED`, `OUTGOING_TYPE` → `OUTGOING`, anything else (voicemail, OEM-specific values) → `UNKNOWN`. Some OEMs log a declined call as `MISSED_TYPE`; record what the call log says and never guess.
  * **Ringing Time (`RingDurationCalculator`, pure):** inbound only. Answered → `answeredAt − ringStartedAt`; missed / rejected → `endedAt − ringStartedAt`; clamp to `≥ 0`; `null` when `ringStartedAt` is missing (service was not running). **Never** add or subtract ringing time from talk time: talk time remains `CallLog.Calls.DURATION` (guardrail §0.2.1). Outbound ringing is not observable on SIMs and is not recorded.
  * **Missed Incoming Auto-Capture:** If `callType` is `MISSED` or `REJECTED` on the company SIM, triggers an event to enqueue a `MISSED_INCOMING` item owned by the logged-in agent into the Auto-Call Scheduler (wired in Phase 3, G-19). Unknown numbers are queued too, by phone number.
  * Emits immutable `CompletedCallEvent` (incl. `callType`, `ringStartedAt`, `answeredAt`, `ringDurationSeconds`, `leadId?`, `leadSource?`) to Phase 2's logging & recording pipeline.

#### Pass 1.3 Definition of Done (DoD)
* Tapping a lead places a call automatically via the selected company SIM.
* Ending a call that rang without answer logs `is_connected = false`, `duration_seconds = 0`.
* Ending a call answered for 25 seconds (after 10 seconds of ringing) logs `is_connected = true`, `duration_seconds = 25` (NOT 35).
* An inbound call that rings 10 s and is answered for 25 s records `call_type = ANSWERED`, `ring_duration_seconds ≈ 10`, `duration_seconds = 25`. An inbound call left to ring out records `MISSED` with its ringing time; a declined call records `REJECTED` (or `MISSED` where the OEM logs it so).
* `InboundOutcomeMapperTest` and `RingDurationCalculatorTest` pass.

---

# PHASE 2: Call Logging Sync, Post-Call Disposition & OEM Recording Pipeline
**Goal:** Guarantee zero-loss offline call logging, launch a fast post-call CRM feedback form, and automatically discover, upload, and locally delete OEM call recordings.

---

### Pass 2.1 — Offline-First Call Logging & Post-Call Disposition Flow
**Modules Covered:** `worker`, `presentation/disposition`, `data/local`, `data/remote`

#### Feature 2.1.1: `PendingCallLogEntity` & `CallLogSyncWorker`
* **Live contract:** `POST leads/{lead}/call-logs` (`CRM_API_v1.md` §3.2). The CRM needs the agent's form fields (`call_summary` is required), so a call log is sent **once, after the form is submitted**. There is no separate "auto-log then update" step (`PUT /calls/{id}` does not exist).
* **Technical Spec:**
  * On every `CompletedCallEvent`, immediately insert a `PendingCallLogEntity` into Room (`wrap_up_state = AWAITING_FORM`, `sync_status = PENDING`, unique `client_call_uuid`) holding telephony facts: `connection_status = duration_seconds > 0 ? connected : not_connected`, `duration_seconds`, `started_at`, `ended_at`, `direction`, `dial_trigger`.
  * When the form is submitted, store the form fields on the same row (`wrap_up_state = SUBMITTED`) and enqueue `CallLogSyncWorker` (unique work, `NetworkType.CONNECTED`, `BackoffPolicy.EXPONENTIAL`).
  * Worker Logic (one request per log; batch is PENDING, G-09):
    * Picks `SUBMITTED` + `PENDING` rows with a non-null `lead_id`, oldest first, and marks each `IN_FLIGHT` before sending.
    * Sends `connection_status`, `call_summary`, `call_duration` (whole seconds), `lead_status`, `followup_date`, `procedure_category_id`, plus the optional Grade 6C / questionnaire fields.
    * On `2xx` with `status == true`: marks the row `SYNCED`, stores `call_log_id`, and upserts the returned `lead` into Room.
    * On `422`: marks `FAILED` and surfaces the field errors so the agent can fix and resubmit the form.
    * On an unknown outcome (timeout after the body was sent): marks `NEEDS_RECONCILIATION`, never auto-resends (no server idempotency yet, G-09), and shows the row in `SettingsHealthScreen` for manual check.
    * Calls from unknown numbers (`lead_id == null`) stay local until G-07 / G-09 provide an endpoint.
  * Agent-skipped forms (`wrap_up_state = SKIPPED`) are reminded after the shift. Without a required `call_summary` they are never sent with fabricated text.
  * **Inbound calls that need no form (decision 2026-12-16):** `MISSED`, `REJECTED` and `BLOCKED` inbound calls are inserted with `wrap_up_state = NOT_REQUIRED` and never open the post-call form. They exist only as telephony call events.

#### Feature 2.1.1a: `CallEventSyncWorker` (telephony facts for every call — G-18, PENDING)
* **Why:** complete inbound visibility needs every call (answered, missed, rejected, blocked, unknown number) in the CRM, not only calls whose form was submitted.
* **Contract:** `POST /call-events/batch` (G-18, `README_Backend.md` B10). Until it exists, build the worker and `CallEventRepository` behind an interface, keep rows with `event_sync_status = PENDING`, and never call or invent the endpoint.
* **Payload per row:** `client_call_uuid`, `lead_id?`, `phone`, `direction`, `dial_trigger`, `call_type`, `started_at`, `ring_started_at?`, `answered_at?`, `ended_at`, `ring_duration_seconds?`, `duration_seconds`, `sim_subscription_id`.
* **Rules:** idempotent on `client_call_uuid` (server returns the existing id on resend, so retries are safe once G-18 lands); batches of ≤ 50 oldest first; `NetworkType.CONNECTED` + exponential backoff; independent of `CallLogSyncWorker` (a call can have its event synced and its form still pending). The server links the event and the CRM call log by `client_call_uuid` (B4).

#### Feature 2.1.2: `PostCallDispositionBottomSheet` / Screen
* **Trigger:** Automatically presented via `MainActivity` event channel (or high-priority post-call notification if app is backgrounded) immediately after `CompletedCallEvent` for any outbound or connected inbound call.
* **UI Components:**
  * Read-only Call Summary Header: Patient Name, Phone, `Connected (03:15)` or `Not Connected (00:00)`, and for inbound calls `Inbound · rang 0:12` plus the lead source. Connection status, duration and ringing time come from `CallLog` / `CallMonitorService` and are not editable.
  * **Unknown caller (connected inbound, no lead):** the form shows **Create Lead** first (`CreateLeadScreen`, Feature 1.2.4, phone pre-filled). After the lead is created the same form continues against the new `lead_id`. With G-07 open, the call stays an unknown-number call event and the form is not shown.
  * **Lead Status / Grade picker (CRM disposition):** options from cached `lead_statuses` (name + `color` chip). Lost statuses (`is_lost`) are grouped separately. This replaces the proposed `INTERESTED / CALLBACK_LATER / ...` chips; any grouping of grades into those business outcomes is G-10.
  * **Call Summary** (`call_summary`, required, multi-line).
  * **Treatment Interest** (`procedure_category_id`, dropdown from `procedure_categories`; shown for connected calls).
  * **Follow-Up Picker** (`followup_date`):
    * Allowed times are **10:00–19:00 IST** only, and no later than `max_followup_days` of the selected status.
    * Hidden or optional for `is_lost` statuses. When `followup_locked_to_appointment`, it is read-only with an explanation.
    * Quick chips (`+2 hours`, `Tomorrow 10 AM`, `Custom`) are clamped to these rules by a pure, unit-tested `FollowUpRuleEngine`.
  * **Grade 6C (Potential) section** (connected + Potential status): `tentative_procedure_date`, `expected_procedure_date`, `expected_patient_budget` (INR) are required.
  * Optional CRM fields (`cost_given_to_lead`, `is_kd_case`, `potential`, `is_interested`, appointment fields, questionnaire) are hidden until their enum values are documented (G-10).
  * Client-side validation mirrors the server rules. Server `422` field errors map back onto the form.
  * **Submit Action:**
    * Stores the form on the `PendingCallLogEntity` (`SUBMITTED`) and marks the lead `local_dirty` with the new status and follow-up (optimistic).
    * Enqueues `CallLogSyncWorker` (Feature 2.1.1).
    * Notifies `SchedulerRuleEngine` that wrap-up is complete (unblocking Queue Item $N+1$ in Phase 3).

#### Pass 2.1 Definition of Done (DoD)
* Airplane-mode test: making 3 offline calls and submitting their forms saves 3 `PENDING` logs in Room. Restoring the network syncs all 3 via `CallLogSyncWorker` with no duplicates: no row is resent after a server acknowledgement, and unknown outcomes go to `NEEDS_RECONCILIATION`.
* `FollowUpRuleEngine` unit tests cover the 10:00–19:00 window, `max_followup_days`, lost statuses and appointment-locked statuses.
* Submitting the post-call form creates exactly one CRM call log and updates the lead status, follow-up and procedure category (verified via the returned `lead`).
* A missed and a rejected inbound call each produce one `pending_call_logs` row with `wrap_up_state = NOT_REQUIRED`, `event_sync_status = PENDING`, the right `call_type` and ringing time, and no post-call form.

---

### Pass 2.2 — OEM Call Recording Discovery, Upload & Verified Local Cleanup
**Modules Covered:** `telephony/recording`, `worker`, `data/local`

#### Feature 2.2.1: `OemRecordingLocator` & `FileStabilityChecker`
* **Technical Spec:**
  * Triggered **ONLY** when `CompletedCallEvent.isConnected == true` (skip recording search for 0-second unconnected calls).
  * Ordered OEM directory scan list (relative to `Environment.getExternalStorageDirectory()`):
    1. User/Admin configured custom override path from `SecureSessionManager` (if set).
    2. `Recordings/Call` (Samsung One UI — India models).
    3. `MIUI/sound_recorder/call_rec` (Xiaomi / Redmi / POCO MIUI Dialer).
    4. `Music/Recordings/Call Recordings` (Oppo / Realme / OnePlus ODialer).
    5. `Record/Call` (Vivo / iQOO OEM Dialer).
    6. `CallRecordings` and `Sounds/CallRecord` (generic fallbacks).
  * **Matching Algorithm:**
    * Filter audio extensions: `.m4a`, `.mp3`, `.amr`, `.aac`, `.wav`, `.ogg`, `.3gp`.
    * Candidate must have `file.lastModified()` within $[t_{\text{start}} - 5\text{ s},\; t_{\text{end}} + 20\text{ s}]$ AND `file.length() > 1024` bytes.
    * Prefer files whose filename contains `PhoneNormalizer.last10Digits(phoneNumber)` or normalized `lead.fullName`. If multiple match, pick closest `lastModified` to `endedAt`.
  * **`FileStabilityChecker`:** Polls `file.length()` twice separated by $1000\text{ ms}$; confirms size is unchanged and `> 0` before queueing upload (prevents uploading half-flushed OEM audio files).
  * Persists matched file path into `PendingRecordingEntity` (`uploadStatus = QUEUED`).

#### Feature 2.2.2: `RecordingUploadWorker` (Upload + Safe Local Deletion)
* **Technical Spec:**
  * Chained/triggered via `WorkManager` (`NetworkType.CONNECTED`, exponential backoff, max 8 retries) **after** the parent `PendingCallLogEntity` has a valid server `call_log_id`.
  * Builds `MultipartBody.Part` (`audio_file`) + `RequestBody` (`duration_seconds`) and invokes `POST /calls/{callLogId}/recording`.
  * **Strict Cleanup Guardrail:**
    ```kotlin
    if (response.isSuccessful && response.body()?.safeToDeleteLocal == true) {
        val deleted = File(entity.localFilePath).delete()
        recordingDao.markUploadedAndDeleted(entity.id, response.body()!!.recordingId, deleted)
    } else {
        // NEVER delete local file on failure or missing safe_to_delete_local flag
        return Result.retry()
    }
    ```
  * Emits upload queue count (`Flow<Int>`) for display in Settings / Sync Banner.

#### Pass 2.2 Definition of Done (DoD)
* Unit tests verify `OemRecordingLocator` matches Samsung, MIUI, and ODialer filename patterns accurately across timestamps.
* Integration test confirms failed HTTP `500` upload preserves local file and schedules retry; HTTP `200 OK` with `safe_to_delete_local = true` deletes the local file immediately.

---

# PHASE 3: Sequential Auto-Call Scheduler (Backlog & Missed Callbacks) & Progressive Dialling
**Goal:** Implement the disciplined sequential auto-calling engine for yesterday's pending backlog and missed/requested callbacks with advance 5/10-minute notifications, snooze/pause controls, collision prevention, and business-hours cutoffs; give every missed inbound call an owner and follow-up status; and add an agent-started Progressive Dialling Session over the Today Calling list.

---

### Pass 3.1 — Scheduler Data Layer & Business Rule Engine
**Modules Covered:** `scheduler`, `data/local`, `data/remote`, `domain/usecase`

#### Feature 3.1.1: Queue API & Local Persistence
* Implement `SchedulerApi`:
  * `GET /scheduler/queue?status=PENDING`
  * `POST /scheduler/queue`
  * `PUT /scheduler/queue/{queueItemId}`
  * `DELETE /scheduler/queue/{queueItemId}`
* Store queue items in `ScheduledCallEntity` ordered by `sequence_order ASC`.
* Wire `CallLogReader`'s `MISSED` / `REJECTED` inbound event to automatically call `POST /scheduler/queue` with `queue_type = MISSED_INCOMING` and `delay_minutes = 5` (or configured default).
* **Missed-call ownership & follow-up (G-19, PENDING — decision 2026-12-16):**
  * Each `MISSED_INCOMING` item carries `owner_user_id` (the agent whose phone missed it), `missed_at`, `attempt_count`, `followup_status` (`PENDING → ATTEMPTED → CONNECTED → CLOSED`) and `source_client_call_uuid` (links to the call event).
  * App-side transitions: a dial attempt → `ATTEMPTED` (+1 `attempt_count`); a connected call to that number (outbound callback, or the patient calling back) → `CONNECTED`, then `CLOSED` when the post-call form is submitted. Only a Team Leader or the CRM closes an item that never connected (with a reason).
  * Reassignment is **server-side only**: the CRM moves items between agents by its rules (README §8 Q9). The app reacts to `QUEUE_SYNC_REQUIRED` / the next `GET /scheduler/queue`; it drops items it no longer owns and never reassigns on its own.
  * Repeated missed calls from the same number while an item is open update that item (`missed_at`, a `missed_count`) instead of creating duplicates.
  * `SchedulerQueueScreen` shows each missed item's age ("missed 2 h 10 m ago"), attempt count and follow-up status.

#### Feature 3.1.2: `SchedulerRuleEngine` (Pure Domain Logic — 100% Unit Tested)
* **Rules Enforced Deterministically:**
  1. **Sequential Chaining Rule:** Only **one** queue item may be in `ARMED` / `NOTIFIED` state at any moment. Item $N+1$ is armed **ONLY AFTER** Item $N$ transitions to `COMPLETED`, `SNOOZED`, or `CANCELLED` (and after Item $N$'s post-call wrap-up is submitted or explicitly skipped).
  2. **Clinic Calling Hours Cutoff:** Checks `ZonedDateTime.now(ZoneId.of("Asia/Kolkata"))`. If outside `[09:30, 19:30]`, pauses auto-dialing and rolls remaining `PENDING` items to `09:30` next working day. Never fires auto-dial alarms overnight.
  3. **Active Call Collision Prevention:** If the Stage-B auto-dial alarm triggers while `ActiveCallTracker.isCallInProgress == true`, **do not dial**—mark item as `DEFERRED_FOR_ACTIVE_CALL` and re-arm its 5-minute countdown once the active call ends.
  4. **Inbound Pre-Emption Rule:** If a patient in the `PENDING` queue calls the agent inbound and connects (`duration_seconds > 0`), automatically mark their queue item `CANCELLED` (`DELETE /scheduler/queue/{id}`) and advance to the next item.
  5. **Queue Pause State:** Maintains persisted `isQueuePaused: Boolean`. When paused by the agent, cancels active alarms until resumed.

#### Pass 3.1 Definition of Done (DoD)
* 100% unit test coverage on `SchedulerRuleEngine` proving: no overnight dialing, active-call collision deferral, inbound pre-emption cancellation, and strict $N \rightarrow N+1$ sequential chaining.
* Unit tests prove missed-call follow-up transitions (`PENDING → ATTEMPTED → CONNECTED → CLOSED`), de-duplication of repeat missed calls from one number, and that an item reassigned away by the server leaves the local queue.

---

### Pass 3.2 — Exact Alarm Trigger, Advance Notifications & `SchedulerQueueScreen`
**Modules Covered:** `scheduler`, `presentation/scheduler`

#### Feature 3.2.1: Two-Stage `AutoCallAlarmScheduler` & `AutoCallAlarmReceiver`
* **Stage A (Advance Notification — Immediate upon arming Item $N$):**
  * Computes `dialAtMillis = now + (delayMinutes * 60_000L)`.
  * Fires high-priority notification via `AutoCallNotificationManager`:
    * Title: *"Upcoming Auto-Call (#${item.sequenceOrder})"*
    * Body: *"${lead.fullName} will be dialed automatically in ${item.delayMinutes} minutes."*
    * Chronometer countdown (`setUsesChronometer(true)`, `setChronometerCountDown(true)`, `setWhen(dialAtMillis)`).
    * Action Buttons (via `PendingIntent` to `AutoCallActionReceiver`):
      * **`Call Now`**: Cancels alarm, invokes `SimDialerManager.placeCall()` immediately.
      * **`Snooze +5m`**: Calls `PUT /scheduler/queue/{id}` (`status = SNOOZED`, `delay_minutes = 5`), reschedules alarm.
      * **`Pause Queue`**: Sets `isQueuePaused = true`, cancels pending alarm, dismisses countdown notification.
  * Syncs `PUT /scheduler/queue/{id}` with `status = NOTIFIED`.
* **Stage B (Auto-Dial Execution — At `dialAtMillis`):**
  * Scheduled via `AlarmManager.setExactAndAllowWhileIdle(RTC_WAKEUP, dialAtMillis, pendingIntent)`.
  * On trigger: acquires short `WakeLock` ($10\text{ s}$), validates `SchedulerRuleEngine.canDialNow()` (not paused, inside clinic hours, not already on call), and delegates to `CallMonitorService` -> `SimDialerManager.placeCall(dialTrigger = AUTO_SCHEDULER)`.
  * Re-arms alarms cleanly on `BOOT_COMPLETED` if device reboots during shift hours.

#### Feature 3.2.2: `SchedulerQueueScreen`
* **Components:**
  * Active Next-Call Hero Card: shows patient name, queue type badge (`Yesterday's Backlog` / `Missed Call` / `Callback`), live ticking `MM:SS` countdown timer, **Call Now**, **Snooze**, and **Pause/Resume Queue** master switch.
  * Filter Tabs: `All Pending`, `Backlog`, `Missed & Callbacks`.
  * Ordered Queue List (`sequence_order`) with swipe/button to **Remove/Cancel** (`DELETE /scheduler/queue/{id}`).

#### Pass 3.2 Definition of Done (DoD)
* Arming a queue of 3 items fires Notification #1 -> waits configured delay -> auto-dials #1 -> waits for call + wrap-up -> fires Notification #2 -> auto-dials #2.
* Tapping **Snooze +5m** or **Pause Queue** directly from the notification shade updates backend state and prevents unwanted auto-dialing.

---

### Pass 3.3 — Progressive Dialling Session (Today Calling) — decision 2026-12-16
**Modules Covered:** `scheduler`, `presentation/leads`, `presentation/progressive`

#### Feature 3.3.1: `ProgressiveSessionController`
* **Why:** management asked for Manual, Preview, Progressive and Predictive modes. Manual and Preview are Pass 1.2; Predictive is out of scope (`.claude/roadmap/FUTURE_CONTACT_CENTRE.md`); Progressive runs on a single SIM and is built here.
* **No new endpoint:** the session is local, built from the Today Calling Dump 1 list the agent has filtered (`GET leads/today-calling/dump-1`, current filters + `sort_by`). It does **not** write to `/scheduler/queue`.
* **Flow:** agent taps **Start Progressive Session** on `TodayCallingScreen` → controller snapshots the ordered, dialable lead IDs (masked numbers and leads already `called_today` are skipped) → for each lead: show preview for `PROGRESSIVE_PREVIEW_SECONDS` (default 15) → dial via `SimDialerManager` (`dial_trigger = PROGRESSIVE`) → wait for call end **and** wrap-up submit / skip → next lead.
* **Safety rules (reuse `SchedulerRuleEngine.canDialNow()`):** never dial while `ON_CALL`, before wrap-up completes, outside calling hours, or while paused. An inbound call pauses the countdown; it resumes after that call's wrap-up. The Auto-Call Scheduler takes priority: if a scheduled item arms, the session pauses until that item completes.
* The session state (lead IDs, index, paused) is persisted (`SavedStateHandle` + Room / DataStore) so rotation, process death or a reboot resumes paused, never auto-dialling.

#### Feature 3.3.2: `ProgressivePreviewScreen`
* Hero card with the lead's name, status pill, treatment, lead source, follow-up date and last call summary; a ring countdown; **Call Now**, **Skip**, **Pause / Resume**, **End Session**.
* Session progress (`7 of 32`), connected / not connected counts for the session.
* Back gesture during a countdown pauses the session first (`NavigationBackHandler`), then asks to end it.

#### Pass 3.3 Definition of Done (DoD)
* A 3-lead session previews #1 for 15 s → dials → waits for call + wrap-up → previews #2; **Skip** moves on without dialling; **Pause** stops the countdown; **End Session** returns to Today Calling.
* `ProgressiveSessionControllerTest` proves: no dial while `ON_CALL` or outside hours, inbound call pauses the session, scheduler items take priority, masked leads are skipped, and state restores paused after process death.
* `DialTrigger` gains `PROGRESSIVE`; until G-09's enum includes it, the call log sends `dial_trigger` only when the backend accepts it (never fails the sync on it).

---

# PHASE 4: Real-Time Agent Live Status & WebSocket Telemetry
**Goal:** Stream sub-second agent availability (`ONLINE`, `IDLE`, `ON_CALL`, `OFFLINE`) with heartbeat resilience and provide Team Leaders, Supervisors, and Admins a real-time floor monitoring screen.

---

### Pass 4.1 — WebSocket Connection Manager & Heartbeat Pulse
**Modules Covered:** `data/remote/ws`, `presence`

#### Feature 4.1.1: `DialerWebSocketManager`
* **Connection Endpoint:** `wss://{WS_HOST}/ws/dialer?token={access_token}`
* **DTO Serialization:** Implements exact `WsEnvelope<T>` (`event`, `message_id`, `timestamp`, `payload`) and all 7 DTOs:
  * Outgoing: `PING`, `AGENT_STATUS_CHANGE`, `SUBSCRIBE_HIERARCHY_FEED`.
  * Incoming: `PONG`, `AGENT_STATUS_BROADCAST`, `QUEUE_SYNC_REQUIRED`, `ERROR`.
* **Resilience & Lifecycle:**
  * Starts when `CallMonitorService` enters active duty; closes cleanly (`code = 1000`) on logout/shift end.
  * Exponential reconnect backoff: $1\text{ s} \rightarrow 2\text{ s} \rightarrow 4\text{ s} \rightarrow 8\text{ s} \rightarrow 16\text{ s} \rightarrow \max 30\text{ s}$, plus immediate reconnect attempt when `NetworkMonitor` detects connectivity restoration.
  * Heartbeat Coroutine: emits `PING` every `heartbeatIntervalSeconds` (default `25s`) containing `current_status`, `battery_percent` (via `BatteryManager`), and `network_type` (`WIFI` / `CELLULAR`).
  * Handles `ERROR` with `code == "TOKEN_EXPIRED"` by triggering token refresh and reconnecting.
  * Handles `QUEUE_SYNC_REQUIRED` by immediately refreshing `GET /scheduler/queue` and Today Calling (`GET leads/today-calling/dump-1`).

#### Pass 4.1 Definition of Done (DoD)
* Socket connects, exchanges `PING`/`PONG` every 25s, auto-reconnects after airplane mode toggle, and refreshes queue on `QUEUE_SYNC_REQUIRED`.

---

### Pass 4.2 — Agent Presence Finite State Machine (`AgentPresenceController`)
**Modules Covered:** `presence`, `presentation/MainActivity`

> **Live API (2026-12-23, `CRM_API_v1.md` §3.4–3.5):** `GET/PUT /agent/status` (singular), `POST /agent/heartbeat`,
> and `/user-breaks/{reasons,current,start,end}` are now in Swagger. Pass 4.1/4.2 use them as the REST path for the
> delivery fallback and the heartbeat. Do not code the status mapping until G-23 (server values
> `idle|ringing|on_call|wrap_up|offline` vs the FSM below) is confirmed, and do not build the break UI until G-24 assigns it to a Pass.

#### Feature 4.2.1: Deterministic State Machine
* **Allowed States:** `ONLINE`, `IDLE`, `ON_CALL`, `OFFLINE`.
* **Priority & Transition Rules:**
  1. **Highest Priority (`ON_CALL`):** Whenever `CallMonitorService` detects `RINGING` or `OFFHOOK`, state immediately transitions to `ON_CALL` (including `active_lead_id`, `active_phone_number`, `direction`), suspending the idle timer.
  2. **Interaction Tracking (`ONLINE` vs `IDLE`):**
     * `MainActivity.dispatchTouchEvent()` and navigation changes invoke `UserInteractionTracker.recordInteraction()`.
     * If `currentState == IDLE` and interaction occurs -> immediately transitions to `ONLINE`.
     * Background timer checks `now - lastInteractionAt >= idleTimeoutSeconds` (default `300s`) while NOT `ON_CALL` -> transitions to `IDLE`.
     * If app moves to background (`ProcessLifecycleOwner` `ON_STOP`) while NOT `ON_CALL`, idle countdown continues and flips to `IDLE` at threshold (or faster if configured).
  3. **Explicit Exit (`OFFLINE`):** Triggered on Logout or "End Shift" action; if app is killed/network dies, server auto-flips to `OFFLINE` after 2 missed `PING`s ($\approx 55\text{ s}$).
* **Dual Delivery Guarantee:** Every state transition emits `AGENT_STATUS_CHANGE` over WebSocket; if WebSocket is disconnected, falls back immediately to `PUT /agents/status`.

#### Pass 4.2 Definition of Done (DoD)
* Unit tests verify all FSM transitions: `ONLINE -> IDLE` after timeout, touch restores `ONLINE`, incoming/outgoing call overrides `IDLE -> ON_CALL`, call end returns `ON_CALL -> ONLINE`.

---

### Pass 4.3 — Hierarchical Live Monitor Screen (`TeamLiveStatusScreen`)
**Modules Covered:** `presentation/livestatus` (Accessible ONLY to `TEAM_LEADER`, `SUPERVISOR`, `ADMIN`)

#### Feature 4.3.1: Real-Time Team Board
* **Data Flow:**
  1. On screen mount: fetches full snapshot via `GET /agents/live-status` and sends `SUBSCRIBE_HIERARCHY_FEED` over WebSocket.
  2. On every incoming `AGENT_STATUS_BROADCAST`: atomically updates the matching agent row and recalculates top summary counts in-memory without re-fetching REST.
* **UI Components:**
  * Top Summary Strip (4 interactive filter chips): `Online (11)`, `On Call (6)`, `Idle (2)`, `Offline (1)`.
  * Team Filter Dropdown (visible to `SUPERVISOR` and `ADMIN` only).
  * `AgentLiveRowCard`:
    * Color-coded status dot + label (`ONLINE`, `ON_CALL`, `IDLE`, `OFFLINE`).
    * Agent full name & team name.
    * Live ticking duration timer (`status_since` computed locally every 1 second so idle/call durations tick smoothly).
    * When `ON_CALL`: displays active customer name (`Talking to Ananya Verma`).
    * Amber warning highlight when agent is `IDLE` for $> 10\text{ minutes}$; red battery badge if `battery_percent < 15`.

#### Pass 4.3 Definition of Done (DoD)
* Two-device test: Agent device opens app -> switches to `ONLINE` on TL screen within $< 1\text{ s}$; Agent starts call -> flips to `ON_CALL` with customer name; Agent sits idle -> flips to `IDLE`.

---

# PHASE 5: Agent & Team Performance KPI Dashboards
**Goal:** Deliver transparent, role-scoped productivity and sales conversion analytics for both individual agents and managers.

---

### Pass 5.1 — Personal Performance Screen (`AgentPerformanceScreen`)
**Modules Covered:** `presentation/performance`, `data/remote`

#### Feature 5.1.1: Period Selector & KPI Cards
* **API Contract:** `GET /performance/me?period=TODAY|WEEK|MONTH` or `?from=YYYY-MM-DD&to=YYYY-MM-DD`.
* **UI Components:**
  * Segmented Period Control: `Today`, `This Week`, `This Month`, `Custom` (Material 3 `DateRangePicker`).
  * **Calling Volume Card:** `total_calls_made`, `connected_calls`, `not_connected_calls`, and circular progress gauge for `connect_rate_percent`.
  * **Talk Time Card:** `total_talk_duration_seconds` (formatted `Xh Ym`) & `average_talk_duration_seconds` (formatted `Mm Ss`).
  * **Sales Conversion & High-Value Card:**
    * `customers_onboarded`
    * `high_value_clients_onboarded` (highlighted with gold badge)
    * `total_revenue_onboarded` (formatted INR currency `₹1,35,000`)
  * **Queue & Time Utilization Card:**
    * `pending_calls_cleared`
    * Horizontal stacked bar comparing `active_online_seconds` vs. `idle_seconds`.
  * **Inbound Card (decision 2026-12-16; fields PENDING in G-14 / G-20):** `inbound_received`, `inbound_answered`, `inbound_missed`, `inbound_rejected`, `inbound_answer_rate_percent`, `average_ring_seconds`, `missed_callbacks_completed`, `missed_callbacks_open` with `oldest_open_missed_minutes`. Hidden until the backend returns these keys (never computed from partial local data).
  * **My QA Evaluations** row (G-21): latest scores with an **Acknowledge** action (opens `EvaluationDetailScreen`, Pass 6.1).

---

### Pass 5.2 — Team Performance & Comparative Breakdown (`TeamPerformanceScreen`)
**Modules Covered:** `presentation/performance` (Accessible to `TEAM_LEADER`, `SUPERVISOR`, `ADMIN`, `QA`)

#### Feature 5.2.1: Team Totals & Sortable Agent Breakdown
* **API Contract:** `GET /performance/team?period=...&team_id=...`
* **UI Components:**
  * Team Aggregate Header Banner (`total_calls_made`, `connected_calls`, `customers_onboarded`, `high_value_clients_onboarded`).
  * Team Selector Dropdown (for `SUPERVISOR` / `ADMIN`).
  * Sort Selector: `Most Onboarded`, `High-Value Clients`, `Highest Talk Time`, `Most Calls`.
  * `AgentPerformanceRow`: Displays agent name, calls (`connected / total`), total & avg talk time, onboarded count, and high-value count; plus inbound answered / missed, answer rate and open missed callbacks when the backend returns them.
  * Sort Selector adds `Inbound Answer Rate` and `Open Missed Callbacks`.

#### Pass 5.2 Definition of Done (DoD)
* Agent sees strictly their own KPIs; TL/Supervisor/Admin sees team totals and sortable breakdown for their authorized hierarchy across `TODAY`, `WEEK`, `MONTH`, and custom date ranges.

---

### Pass 5.3 — Inbound, Missed-Call Ageing & Lead-Outcome Reports (decision 2026-12-16)
**Modules Covered:** `presentation/reports` (sub-tabs inside **Team KPIs**; `TEAM_LEADER`, `SUPERVISOR`, `ADMIN`, `QA`; hierarchy-scoped by the server)

All three reports are **computed by the CRM** (G-20, PENDING) from synced call events, call logs, appointments and revenue. The app only renders them; it never aggregates from local Room data. Until G-20 closes, each sub-tab shows "Coming soon".

#### Feature 5.3.1: `InboundReportScreen`
* **API:** `GET /reports/inbound?from=&to=&group_by=agent|team|lead_source&team_id=`.
* Period selector (shared with Pass 5.1), group-by chips (`Agent`, `Team`, `Lead Source`).
* Rows: name, received, answered, missed, rejected, answer rate %, avg ringing time, avg talk time. Sortable; totals row on top.

#### Feature 5.3.2: `MissedCallAgeingScreen`
* **API:** `GET /reports/missed-calls?status=open&team_id=&owner_id=&page=`.
* List of open missed-call callbacks: caller (name or number), lead source, owner, missed at / age, attempts, follow-up status. Ageing buckets as filter chips (`< 1 h`, `1–4 h`, `4–24 h`, `> 24 h`).
* TL action **Close with reason** (`PUT /scheduler/queue/{id}` with `followup_status = CLOSED`, `close_reason`) — reassignment itself stays in the CRM.

#### Feature 5.3.3: `LeadOutcomeReportScreen`
* **API:** `GET /reports/lead-outcomes?from=&to=&group_by=lead_source|agent`.
* Funnel columns per row: calls, connected, appointments booked, walk-ins, conversions (onboarded), revenue (INR). Definitions of "walk-in", "conversion" and revenue come from the CRM (G-10 / G-20); the app shows them as labelled by the server.

#### Pass 5.3 Definition of Done (DoD)
* Each report renders the server payload, respects role scope (an Agent cannot reach these routes), handles empty / error / "Coming soon" states, and survives rotation without refetching.
* No export, share or download action exists on any report (export is CRM-web only, G-22).

---

# PHASE 6: QA Audio Playback, Device Diagnostics, Testing & Fleet Rollout
**Goal:** Add secure in-app recording playback for QA/Managers, build diagnostics for OEM troubleshooting, pass automated tests, and package the sideloaded APK cleanly.

---

### Pass 6.1 — QA Call Review, Evaluation, Secure Recording Player & Device Health Screen
**Modules Covered:** `presentation/qa`, `presentation/settings`

#### Feature 6.1.0: `QaCallReviewScreen` (Role-Gated: `QA`, `TEAM_LEADER`, `SUPERVISOR`, `ADMIN` — decision 2026-12-16)
* **API:** `GET /call-logs?from=&to=&agent_id=&team_id=&lead_source_id=&direction=&call_type=&has_recording=&evaluated=&page=&per_page=` (G-15, extended by G-21).
* Filters: date range, agent, team, lead source, direction, inbound outcome, has recording, evaluated / not evaluated. Paged list rows: agent, patient, direction + outcome, talk time, recording icon, evaluation score if any.
* Row tap → call detail with the agent's logged summary and status, **Play** (`RecordingPlayerDialog`) and **Evaluate** (QA only).

#### Feature 6.1.1: `RecordingPlayerDialog` (Role-Gated: `QA`, `TEAM_LEADER`, `SUPERVISOR`, `ADMIN`)
* Uses AndroidX `Media3 ExoPlayer` to stream `file_url` directly with auth headers.
* Controls: Play/Pause, Seek bar, `1x / 1.5x / 2x` speed toggle, `±10s` skip.
* **Privacy Guardrail:** No download button, no Android ShareSheet, and releases player cleanly on dismiss.

#### Feature 6.1.1a: `CallEvaluationScreen` & `EvaluationDetailScreen` (QA scorecard — G-21, PENDING)
* **Scorecard template** from `GET /qa/scorecards/active`: sections → parameters, each with `max_score`, `weight` and `is_critical`. The template is server-defined (README §8 Q11); the app never hard-codes parameters.
* **QA (create):** scores each parameter, comments per section and overall, flags critical failures; the total and pass / fail are computed by a pure, unit-tested `ScorecardCalculator` and shown live, and the server's computed values are authoritative on save. Can be played alongside the recording (player stays docked). Saves via `POST /call-logs/{callLog}/evaluations`. Draft kept in `SavedStateHandle` across rotation.
* **Agent (read + acknowledge):** sees own evaluations (Performance tab, Pass 5.1), reads scores and comments, taps **Acknowledge** or **Dispute** with a comment (`POST /evaluations/{id}/acknowledge`).
* **Team Leader / Supervisor / Admin (read):** see evaluations for their hierarchy from the call detail and Team KPIs.
* Agents can never open another agent's evaluation or create one.

#### Feature 6.1.2: `SettingsHealthScreen`
* Displays live diagnostics for IT/Admin support on company phones:
  * Selected Company SIM slot & phone number (with option to re-select).
  * WebSocket status (`Connected` / `Reconnecting` + last `PONG` timestamp).
  * Pending offline sync counts (`Pending Call Logs: X`, `Pending Audio Uploads: Y`) + **Force Sync Now** button.
  * **OEM Recording Folder Verifier:** Displays detected recording folder path, allows manual folder override via Storage Access Framework / path picker, and runs a "Test Read Latest Audio File" check.
  * Permission & Battery Optimization quick-fix links.
  * **End Shift & Logout** button.

---

### Pass 6.2 — Automated Test Suite, ProGuard/R8 & Sideload Provisioning
**Modules Covered:** `test/`, `androidTest/`, `app/proguard-rules.pro`, `scripts/`

#### Feature 6.2.1: Mandatory Automated Tests
* `PhoneNormalizerTest` — E.164 normalization & 10-digit matching edge cases.
* `SchedulerRuleEngineTest` — Business-hours cutoff, active-call collision deferral, inbound pre-emption, sequential chaining.
* `AgentPresenceFsmTest` — Idle timeout, touch reset, `ON_CALL` priority override, offline fallback.
* `OemRecordingLocatorTest` — Samsung, MIUI, ODialer, Vivo filename/timestamp matching & write-lock stability.
* `DialerDatabaseTest` (Instrumented) — Room indices, deduplication on `client_call_uuid`, sync state updates.
* `InboundOutcomeMapperTest` and `RingDurationCalculatorTest` — call-log type mapping incl. `UNKNOWN`, ringing time for answered / missed / rejected, missing ring start.
* `MissedCallFollowUpTest` — follow-up transitions, repeat-call de-duplication, server reassignment removal.
* `ProgressiveSessionControllerTest` — preview / skip / pause, safety rules, scheduler priority, restore paused after process death.
* `ScorecardCalculatorTest` — weighted totals, critical-failure override, pass mark.

#### Feature 6.2.2: Release Hardening & Enterprise Sideloading
* Add ProGuard/R8 keep rules for all `@Serializable` REST/WebSocket DTOs and Room entities.
* Create `scripts/provision_agent_device.sh`:
  * Installs release APK via `adb install -r akclinics-dialer-prod.apk` (prevents Android 13–15 "Restricted Settings" permission locks).
  * Pre-grants runtime permissions (`CALL_PHONE`, `READ_CALL_LOG`, `READ_PHONE_STATE`, `POST_NOTIFICATIONS`) and whitelists Doze battery optimization via `adb shell dumpsys deviceidle whitelist +com.akclinics.dialer`.

#### Pass 6.2 Definition of Done (DoD)
* `./gradlew testDebugUnitTest` and `./gradlew assembleProdRelease` succeed with zero errors.
* Full end-to-end smoke test passes on a real target company Android handset.

---

# PHASE 7: Future Scope Hook Points (DO NOT IMPLEMENT NOW)

AI coding agents **MUST NOT** build any of the following in Phases 0–6:
* **WhatsApp Chat / Call Scraping:** Do not add `AccessibilityService` or `NotificationListenerService` to read WhatsApp chats or calls. Keep a clean empty interface `OmnichannelActionHandler` in `domain/` for future official API deep-linking.
* **VoIP / SIP / Asterisk Softphone:** All calling is strictly cellular SIM-based via `TelecomManager`.
* **Contact-centre / cloud telephony features (decision 2026-12-16):** dedicated numbers for the 21 inbound campaigns, IVR, inbound queues, ACD routing and priority routing to the top 10 advisors, abandoned-call and waiting-time tracking, recording every call on any handset, supervisor Listen / Whisper / Barge, predictive dialling, tracked transfer and hold, live queue wallboard, and 30 concurrent calls. They need a cloud telephony layer AK Clinics does not have. What must be built later — and the forward-compatibility rules Phases 0–6 must respect — is in **`.claude/roadmap/FUTURE_CONTACT_CENTRE.md`**. Do not add telephony SDKs, webhooks, or placeholder screens for them.
* **Carrier Disconnect Sub-Reason Classification:** Track `is_connected` (`true`/`false`) + `duration_seconds` only.

---

## 3. Master Phase-to-API Coverage Matrix (Quick Reference for AI Agents)

Status legend: ✅ live in Swagger (`CRM_API_v1.md`) · 🟡 partial / live alternative exists · ⛔ PENDING (gap ID).

| Phase / Pass | Target Endpoints (README_Backend) | Live Contract Today (CRM API v1) | Status |
| :--- | :--- | :--- | :--- |
| **Phase 0 (Pass 0.2)** | `POST /auth/login`, `POST /auth/logout`, `GET /users/me` | `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`, `GET /auth/me` | ✅ (config, team, device: ⛔ G-04/G-05; roles: ⛔ G-02) |
| **Phase 1 (Pass 1.1–1.3)** | `GET /campaigns`, `GET /campaigns/{id}/leads`, `GET /leads/{id}`, `POST /leads`, `PUT /leads/{id}`, `DELETE /leads/{id}` | `GET /leads/today-calling/dump-1`, `GET /leads/lookup`, `GET /leads/lookup/{lead}/call-logs`, `GET /leads/lead-statuses`, `GET /procedure-categories`, `GET /countries` | 🟡 (campaigns replaced by Dump 1 — decision 2026-12-15; create lead `POST /leads` for new inbound callers ⛔ G-07; dialable phone ⛔ G-03) |
| **Phase 2 (Pass 2.1–2.2)** | `POST /calls/log`, `POST /calls/log/batch`, `PUT /calls/{id}`, `POST /calls/{id}/recording`, `DELETE /calls/{id}/recording`, `POST /call-events/batch` | `POST /leads/{lead}/call-logs` | 🟡 (idempotency/batch ⛔ G-09; dispositions ⛔ G-10; recordings ⛔ G-11; call events incl. missed / rejected / unknown ⛔ G-18) |
| **Phase 3 (Pass 3.1–3.3)** | `GET/POST/PUT/DELETE /scheduler/queue` (+ missed-call ownership fields) | Pass 3.3 uses `GET /leads/today-calling/dump-1` only | ⛔ G-12, G-19 (Pass 3.3 ✅ no new endpoint) |
| **Phase 4 (Pass 4.1–4.3)** | `PUT /agents/status`, `GET /agents/live-status`; WS `PING`, `PONG`, `AGENT_STATUS_CHANGE`, `SUBSCRIBE_HIERARCHY_FEED`, `AGENT_STATUS_BROADCAST`, `QUEUE_SYNC_REQUIRED`, `ERROR` | `GET/PUT /agent/status`, `POST /agent/heartbeat`; `GET /user-breaks/reasons`, `GET /user-breaks/current`, `POST /user-breaks/start`, `POST /user-breaks/end` (2026-12-23) | 🟡 (team board + WS ⛔ G-13; status vocabulary ⛔ G-23; breaks unassigned ⛔ G-24) |
| **Phase 5 (Pass 5.1–5.3)** | `GET /performance/me`, `GET /performance/team` (+ inbound KPIs), `GET /reports/inbound`, `GET /reports/missed-calls`, `GET /reports/lead-outcomes` | — | ⛔ G-14, G-20 |
| **Phase 6 (Pass 6.1)** | `GET /call-logs` (QA filters), recording playback, `GET /qa/scorecards/active`, `POST /call-logs/{id}/evaluations`, `POST /evaluations/{id}/acknowledge` | — | ⛔ G-15, G-21 |
| **CRM web only** | Data export (CSV / Excel) | — | ⛔ G-22 (not consumed by the app) |
| **Future (not planned)** | Cloud telephony / contact-centre | — | Out of scope — `.claude/roadmap/FUTURE_CONTACT_CENTRE.md` |