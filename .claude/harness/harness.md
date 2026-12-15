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
| 2026-12-15 | Dev-doc git hooks enabled per clone via `git config core.hooksPath .githooks`. |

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
│   │   ├── entity/                     # CampaignEntity, LeadEntity, ScheduledCallEntity,
│   │   │                               # PendingCallLogEntity, PendingRecordingEntity
│   │   └── dao/                        # CampaignDao, LeadDao, SchedulerDao, CallLogDao, RecordingDao
│   ├── remote/
│   │   ├── api/                        # AuthApi, CampaignApi, LeadApi, SchedulerApi,
│   │   │                               # CallApi, AgentStatusApi, PerformanceApi
│   │   ├── dto/                        # Exact JSON DTOs matching backend spec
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
│   ├── campaigns/                      # CampaignListScreen, LeadListScreen, LeadDetailScreen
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
  * Create `DialerDatabase` (`version = 1`, `exportSchema = true`) with initial table shells/entities for `campaigns`, `leads`, `scheduled_calls`, `pending_call_logs`, and `pending_recordings`. Server identifiers are `Long` (CRM integer IDs); `client_call_uuid` remains a client-generated `String` UUID. `campaigns` is a shell only until gap G-06 is resolved.
  * Add indices: `(assigned_agent_id, campaign_id, lead_status)` and `(phone_number)` on `leads`; unique index on `client_call_uuid` in `pending_call_logs`.

#### Feature 0.1.4: Design System (`AKClinicsTheme`)
* **Sub-Components:**
  * Material 3 theme tokens (`Primary`, `Secondary`, `StatusOnlineGreen`, `StatusOnCallBlue`, `StatusIdleAmber`, `StatusOfflineGrey`, `HighValueGold`, `ErrorRed`).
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
    * `AGENT`: **Campaigns**, **Queue**, **Performance**, **Settings**.
    * `TEAM_LEADER` / `SUPERVISOR` / `ADMIN`: **Live Board**, **Team KPIs**, **Campaigns** *(optional read/call)*, **Settings**.
    * `QA`: **Recordings / Audit**, **Team KPIs**, **Settings**.
  * Implements Logout (`POST /auth/logout`): stops `CallMonitorService`, closes WebSocket, cancels scheduled alarms, clears `SecureSessionManager` + Room tables, and navigates to `LoginScreen`. Local cleanup runs even if the logout request fails (token may already be revoked). **Warn and block logout while un-synced call logs/recordings exist**, offering Force Sync first.

#### Pass 0.2 Definition of Done (DoD)
* User can log in against the `stg` API (`https://staging.akclinics.com/api/v1/`), survive an access-token expiry via `POST /auth/refresh` without re-login, persist session across cold app restarts, complete all permission grants + SIM selection, and land on the correct role-based bottom navigation shell.

---

# PHASE 1: Campaigns, Customer Lists & One-Tap SIM Auto-Dialer
**Goal:** Enable agents to view CRM-synced campaign lists offline-first, inspect patient details, initiate one-tap calls on the locked company SIM, and reliably capture call lifecycle states & exact `CallLog.Calls` talk duration.

---

### Pass 1.1 — Campaign & Lead Data Layer (Offline-First Repository)
**Modules Covered:** `data/local`, `data/remote`, `data/repository`

#### Feature 1.1.1: API & DTO Contracts
* Implement `CampaignApi` & `LeadApi` matching exact backend contracts:
  * `GET /campaigns?status=ACTIVE`
  * `GET /campaigns/{campaignId}/leads?status=&tier=&search=&page=&limit=`
  * `GET /leads/{leadId}`
  * `POST /leads`
  * `PUT /leads/{leadId}`
  * `DELETE /leads/{leadId}`

#### Feature 1.1.2: Room Persistence & Repository Sync
* `CampaignRepositoryImpl`: Exposes `Flow<List<Campaign>>` from Room; `refreshCampaigns()` fetches remote and upserts inside a Room `@Transaction`.
* `LeadRepositoryImpl`:
  * Exposes reactive `Flow<List<Lead>>` filtered by `campaignId`, `leadStatus`, `leadTier`, and search query (matches `full_name` or `phone_number`).
  * Implements `findLeadByPhone(rawPhone: String): Lead?` using `PhoneNormalizer.last10Digits()` for fast inbound call lookup.
  * Optimistically updates local Room state on `PUT /leads/{leadId}` and reverts/queues if offline.

#### Pass 1.1 Definition of Done (DoD)
* Campaign and lead lists load instantly from Room cache when offline and sync cleanly when online.
* `findLeadByPhone()` matches `+919811223344`, `09811223344`, and `9811223344` identically.

---

### Pass 1.2 — Campaign, Customer List & Lead Detail Screens
**Modules Covered:** `presentation/campaigns`

#### Feature 1.2.1: `CampaignListScreen`
* **Components:**
  * Top app bar showing Agent Name, Live Status Dot (wired in Phase 4), and manual Refresh button.
  * `CampaignCard`: Displays `name`, `status` badge, `pending_leads` / `total_leads` progress bar, and `completed_leads` count.
  * Pull-to-refresh (`PullToRefreshBox`), shimmer loading state, empty state.

#### Feature 1.2.2: `LeadListScreen`
* **Components:**
  * Debounced ($300\text{ ms}$) Search Bar (Name or Phone).
  * Horizontal Filter Chips: `All`, `New`, `Pending Backlog`, `Callback`, `High-Value`.
  * `LeadListItemCard`:
    * Patient `full_name`, `phone_number`, `lead_status` pill, `HIGH_VALUE` gold star badge if `lead_tier == HIGH_VALUE`, `attempt_count` indicator, `next_followup_at` formatted in IST.
    * Primary **One-Tap Call Button** (triggers `SimDialerManager` immediately).
    * Card tap navigates to `LeadDetailScreen`.
  * Pagination footer / infinite scroll trigger for `page` & `limit`.

#### Feature 1.2.3: `LeadDetailScreen`
* **Components:**
  * Patient Header Card (`full_name`, `phone_number`, `alternate_phone` with separate call button, `lead_tier`, `is_onboarded`, `deal_value`).
  * Latest Notes & Follow-up Banner.
  * Action Row: **Call Now**, **Add to Callback Queue**, **Edit Status/Notes**.
  * Call History Timeline (from `GET /leads/{leadId}`): shows direction icon, Connected (`mm:ss`) vs. Not Connected badge, disposition tag, and timestamp.
  * Unknown Caller Creation Flow (`CreateLeadDialog` -> `POST /leads`) for unrecognized inbound SIM calls.

#### Pass 1.2 Definition of Done (DoD)
* Agents can browse campaigns, filter/search leads, open lead history, and tap the Call button from either `LeadListScreen` or `LeadDetailScreen`.

---

### Pass 1.3 — SIM Auto-Dialer Engine, Foreground Monitor & Exact Duration Reader
**Modules Covered:** `telephony`

#### Feature 1.3.1: `SimDialerManager`
* **Technical Spec:**
  * Accepts `DialRequest(leadId: String?, campaignId: String?, phoneNumber: String, dialTrigger: DialTrigger, queueItemId: String?)`.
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
    * `CALL_STATE_RINGING`: Records inbound `incomingNumber`, resolves `LeadEntity` via `findLeadByPhone()`, sets `ActiveCallTracker` direction = `INBOUND`, emits `ON_CALL` presence event.
    * `CALL_STATE_OFFHOOK`: Marks call active, captures `offhookTimestamp`, emits `ON_CALL` presence event.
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
    * `callType = row.type` (`OUTGOING_TYPE`, `INCOMING_TYPE`, `MISSED_TYPE`, `REJECTED_TYPE`).
  * **Missed Incoming Auto-Capture:** If `callType == MISSED_TYPE` and number matches a known lead (or company SIM inbound), triggers an event to enqueue a `MISSED_INCOMING` item into the Auto-Call Scheduler (wired in Phase 3).
  * Emits immutable `CompletedCallEvent` to Phase 2's logging & recording pipeline.

#### Pass 1.3 Definition of Done (DoD)
* Tapping a lead places a call automatically via the selected company SIM.
* Ending a call that rang without answer logs `is_connected = false`, `duration_seconds = 0`.
* Ending a call answered for 25 seconds (after 10 seconds of ringing) logs `is_connected = true`, `duration_seconds = 25` (NOT 35).

---

# PHASE 2: Call Logging Sync, Post-Call Disposition & OEM Recording Pipeline
**Goal:** Guarantee zero-loss offline call logging, launch a fast post-call CRM feedback form, and automatically discover, upload, and locally delete OEM call recordings.

---

### Pass 2.1 — Offline-First Call Logging & Post-Call Disposition Flow
**Modules Covered:** `worker`, `presentation/disposition`, `data/local`, `data/remote`

#### Feature 2.1.1: `PendingCallLogEntity` & `CallLogSyncWorker`
* **Technical Spec:**
  * On every `CompletedCallEvent`, immediately insert a `PendingCallLogEntity` into Room (`syncStatus = PENDING`, `client_call_uuid` as unique idempotency key).
  * Enqueue `CallLogSyncWorker` (`OneTimeWorkRequest` with `NetworkType.CONNECTED`, `BackoffPolicy.EXPONENTIAL`, initial delay $15\text{ s}$).
  * Worker Logic:
    * Queries all `PENDING` logs from Room.
    * If count == 1: calls `POST /calls/log`, receives `{ call_log_id, recording_upload_required }`.
    * If count > 1: calls `POST /calls/log/batch`, marks non-failed UUIDs as `SYNCED`.
    * Stores returned server `call_log_id` back into Room and links it to any `PendingRecordingEntity` awaiting upload.

#### Feature 2.1.2: `PostCallDispositionBottomSheet` / Screen
* **Trigger:** Automatically presented via `MainActivity` event channel (or high-priority post-call notification if app is backgrounded) immediately after `CompletedCallEvent` for any outbound or connected inbound call.
* **UI Components:**
  * Read-only Call Summary Header: Patient Name, Phone, `Connected (03:15)` or `Not Connected (00:00)`.
  * **Disposition Chips (Mandatory):** `INTERESTED`, `CALLBACK_LATER`, `ONBOARDED`, `NO_RESPONSE`, `NOT_INTERESTED`.
  * **Structured Patient Fields:**
    * Patient Problem / Treatment Interest (dropdown + text input).
    * Resolution / Next Step Sought (text input).
  * **Conversion & High-Value Controls (shown/highlighted when `ONBOARDED` or `INTERESTED`):**
    * Toggle: `Mark as High-Value Client` (`lead_tier = HIGH_VALUE`).
    * Numeric Input: `Deal / Package Value (INR)` (`deal_value`).
  * **Follow-Up Picker (shown when `CALLBACK_LATER` or `Not Connected`):**
    * Quick chips (`+10 min`, `+2 hours`, `Tomorrow 10 AM`, `Custom Date/Time`) -> populates `next_followup_at` and optionally inserts into `POST /scheduler/queue`.
  * **Submit Action:**
    * Updates local Room `LeadEntity` + `PendingCallLogEntity`.
    * Fires `PUT /calls/{callLogId}` (once `call_log_id` exists, or bundles disposition into initial `POST /calls/log` if submitted before sync completes) AND `PUT /leads/{leadId}`.
    * Notifies `SchedulerRuleEngine` that wrap-up is complete (unblocking Queue Item $N+1$ in Phase 3).

#### Pass 2.1 Definition of Done (DoD)
* Airplane-mode test: Making 3 offline calls saves 3 `PENDING` logs in Room; restoring network auto-syncs all 3 via `CallLogSyncWorker` with zero duplicates on retry.
* Submitting post-call disposition updates both the call log and lead status/tier/onboarding fields cleanly.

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

# PHASE 3: Sequential Auto-Call Scheduler (Backlog & Missed Callbacks)
**Goal:** Implement the disciplined sequential auto-calling engine for yesterday's pending backlog and missed/requested callbacks with advance 5/10-minute notifications, snooze/pause controls, collision prevention, and business-hours cutoffs.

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
* Wire `CallLogReader`'s `MISSED_TYPE` inbound event to automatically call `POST /scheduler/queue` with `queue_type = MISSED_INCOMING` and `delay_minutes = 5` (or configured default).

#### Feature 3.1.2: `SchedulerRuleEngine` (Pure Domain Logic — 100% Unit Tested)
* **Rules Enforced Deterministically:**
  1. **Sequential Chaining Rule:** Only **one** queue item may be in `ARMED` / `NOTIFIED` state at any moment. Item $N+1$ is armed **ONLY AFTER** Item $N$ transitions to `COMPLETED`, `SNOOZED`, or `CANCELLED` (and after Item $N$'s post-call wrap-up is submitted or explicitly skipped).
  2. **Clinic Calling Hours Cutoff:** Checks `ZonedDateTime.now(ZoneId.of("Asia/Kolkata"))`. If outside `[09:30, 19:30]`, pauses auto-dialing and rolls remaining `PENDING` items to `09:30` next working day. Never fires auto-dial alarms overnight.
  3. **Active Call Collision Prevention:** If the Stage-B auto-dial alarm triggers while `ActiveCallTracker.isCallInProgress == true`, **do not dial**—mark item as `DEFERRED_FOR_ACTIVE_CALL` and re-arm its 5-minute countdown once the active call ends.
  4. **Inbound Pre-Emption Rule:** If a patient in the `PENDING` queue calls the agent inbound and connects (`duration_seconds > 0`), automatically mark their queue item `CANCELLED` (`DELETE /scheduler/queue/{id}`) and advance to the next item.
  5. **Queue Pause State:** Maintains persisted `isQueuePaused: Boolean`. When paused by the agent, cancels active alarms until resumed.

#### Pass 3.1 Definition of Done (DoD)
* 100% unit test coverage on `SchedulerRuleEngine` proving: no overnight dialing, active-call collision deferral, inbound pre-emption cancellation, and strict $N \rightarrow N+1$ sequential chaining.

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
  * Handles `QUEUE_SYNC_REQUIRED` by immediately refreshing `GET /scheduler/queue` and `GET /campaigns`.

#### Pass 4.1 Definition of Done (DoD)
* Socket connects, exchanges `PING`/`PONG` every 25s, auto-reconnects after airplane mode toggle, and refreshes queue on `QUEUE_SYNC_REQUIRED`.

---

### Pass 4.2 — Agent Presence Finite State Machine (`AgentPresenceController`)
**Modules Covered:** `presence`, `presentation/MainActivity`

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

---

### Pass 5.2 — Team Performance & Comparative Breakdown (`TeamPerformanceScreen`)
**Modules Covered:** `presentation/performance` (Accessible to `TEAM_LEADER`, `SUPERVISOR`, `ADMIN`, `QA`)

#### Feature 5.2.1: Team Totals & Sortable Agent Breakdown
* **API Contract:** `GET /performance/team?period=...&team_id=...`
* **UI Components:**
  * Team Aggregate Header Banner (`total_calls_made`, `connected_calls`, `customers_onboarded`, `high_value_clients_onboarded`).
  * Team Selector Dropdown (for `SUPERVISOR` / `ADMIN`).
  * Sort Selector: `Most Onboarded`, `High-Value Clients`, `Highest Talk Time`, `Most Calls`.
  * `AgentPerformanceRow`: Displays agent name, calls (`connected / total`), total & avg talk time, onboarded count, and high-value count.

#### Pass 5.2 Definition of Done (DoD)
* Agent sees strictly their own KPIs; TL/Supervisor/Admin sees team totals and sortable breakdown for their authorized hierarchy across `TODAY`, `WEEK`, `MONTH`, and custom date ranges.

---

# PHASE 6: QA Audio Playback, Device Diagnostics, Testing & Fleet Rollout
**Goal:** Add secure in-app recording playback for QA/Managers, build diagnostics for OEM troubleshooting, pass automated tests, and package the sideloaded APK cleanly.

---

### Pass 6.1 — Secure QA Recording Player & Device Health Screen
**Modules Covered:** `presentation/settings`

#### Feature 6.1.1: `RecordingPlayerDialog` (Role-Gated: `QA`, `TEAM_LEADER`, `SUPERVISOR`, `ADMIN`)
* Uses AndroidX `Media3 ExoPlayer` to stream `file_url` directly with auth headers.
* Controls: Play/Pause, Seek bar, `1x / 1.5x / 2x` speed toggle, `±10s` skip.
* **Privacy Guardrail:** No download button, no Android ShareSheet, and releases player cleanly on dismiss.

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
* **Predictive Dialing / Live Whisper / Barge-In:** Explicitly out of scope for SIM-based Android architecture.
* **Carrier Disconnect Sub-Reason Classification:** Track `is_connected` (`true`/`false`) + `duration_seconds` only.

---

## 3. Master Phase-to-API Coverage Matrix (Quick Reference for AI Agents)

Status legend: ✅ live in Swagger (`CRM_API_v1.md`) · 🟡 partial / live alternative exists · ⛔ PENDING (gap ID).

| Phase / Pass | Target Endpoints (README_Backend) | Live Contract Today (CRM API v1) | Status |
| :--- | :--- | :--- | :--- |
| **Phase 0 (Pass 0.2)** | `POST /auth/login`, `POST /auth/logout`, `GET /users/me` | `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`, `GET /auth/me` | ✅ (config, team, device: ⛔ G-04/G-05; roles: ⛔ G-02) |
| **Phase 1 (Pass 1.1–1.2)** | `GET /campaigns`, `GET /campaigns/{id}/leads`, `GET /leads/{id}`, `POST /leads`, `PUT /leads/{id}`, `DELETE /leads/{id}` | `GET /leads/today-calling/dump-1`, `GET /leads/lookup`, `GET /leads/lookup/{lead}/call-logs`, `GET /leads/lead-statuses`, `GET /procedure-categories`, `GET /countries` | 🟡 (campaigns ⛔ G-06; detail/CRUD ⛔ G-07; dialable phone ⛔ G-03) |
| **Phase 2 (Pass 2.1–2.2)** | `POST /calls/log`, `POST /calls/log/batch`, `PUT /calls/{id}`, `POST /calls/{id}/recording`, `DELETE /calls/{id}/recording` | `POST /leads/{lead}/call-logs` | 🟡 (idempotency/batch ⛔ G-09; dispositions ⛔ G-10; recordings ⛔ G-11) |
| **Phase 3 (Pass 3.1–3.2)** | `GET/POST/PUT/DELETE /scheduler/queue` | — | ⛔ G-12 |
| **Phase 4 (Pass 4.1–4.3)** | `PUT /agents/status`, `GET /agents/live-status`; WS `PING`, `PONG`, `AGENT_STATUS_CHANGE`, `SUBSCRIBE_HIERARCHY_FEED`, `AGENT_STATUS_BROADCAST`, `QUEUE_SYNC_REQUIRED`, `ERROR` | — | ⛔ G-13 |
| **Phase 5 (Pass 5.1–5.2)** | `GET /performance/me`, `GET /performance/team` | — | ⛔ G-14 |
| **Phase 6 (Pass 6.1)** | QA recordings list + playback `file_url` | — | ⛔ G-15 |