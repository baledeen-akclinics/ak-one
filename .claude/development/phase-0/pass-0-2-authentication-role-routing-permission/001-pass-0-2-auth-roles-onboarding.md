# Pass 0.2 — Authentication, Role Routing & Permission/SIM Onboarding

- **Phase / Pass:** `phase-0` — Pass 0.2
- **Feature / Module:** `presentation/auth`, `core/permissions`, `presentation/navigation`, `presentation/settings`
- **Branch:** `phase-0`
- **Commit:** `355b42a` — "pass 0.2"
- **Recorded At:** 2026-12-16 (written by hand; replaces 10 auto-generated fragments)
- **Status:** Code complete; builds and tests pass. Not yet checked on a device against stg.

## Description
- **Login:** live CRM login with client-side checks and friendly error messages.
- **Startup:** cold-start revalidation of the session.
- **Onboarding:** a permission checklist plus a Company SIM picker.
- **Home:** a role-based home shell with one back stack per tab.
- **Logout:** a Settings tab whose logout is blocked while data is unsynced.

The navigation host is driven entirely by `AppViewModel`. Screens never navigate between login, onboarding and home
themselves.

## Context of Changes Made
- **Harness:** `.claude/harness/harness.md` → Pass 0.2. Features 0.2.1 `LoginScreen`, 0.2.2
  `PermissionOnboardingScreen` and the dual-SIM picker, and 0.2.3 the role-based navigation shell.
- **Live endpoints only** (`CRM_API_v1.md` §3.1): `POST auth/login`, `GET auth/me`, `POST auth/logout`, and
  `POST auth/refresh` (from Pass 0.1). Swagger was re-fetched at the start of the pass and was unchanged.
- **Gaps respected:**
  - G-02 (role catalogue unknown): unknown roles get the Agent shell.
  - The Today, Queue, Performance, Live Board, Team KPIs and Call Review backends are PENDING or arrive in later
    passes, so those tabs show "Coming soon".
- **Builds on Pass 0.1:** `SecureSessionManager`, `TokenAuthenticator` / `SessionEvents.AuthExpired`, `safeApiCall`
  and the design-system components.

## Flow Diagram
```mermaid
flowchart TD
    START["App start"] --> HYD["Load encrypted session"]
    HYD -- "no session" --> LOGIN["LoginRoute"]
    HYD -- "session" --> ME["GET auth/me (roles refresh)"]
    ME -- "offline" --> GATE
    ME -- "is_active=false" --> OUT["logout + clear Room"] --> LOGIN
    ME -- "ok" --> GATE{"Permissions granted and Company SIM chosen?"}
    LOGIN -- "POST auth/login, active user" --> SAVE["saveSession"] --> GATE
    GATE -- "no" --> ONB["PermissionOnboardingRoute"]
    ONB -- "Continue / resume re-check" --> GATE
    GATE -- "yes" --> ROLE["UserRoleMapper"] --> SHELL["MainShell: tabs for role"]
    SHELL -- "Settings > Log out" --> GUARD{"Unsynced call logs or recordings?"}
    GUARD -- "yes" --> BLOCK["Blocked dialog with counts"]
    GUARD -- "no" --> OUT
    EXPIRED["SessionEvent.AuthExpired"] --> LOGIN
```

```mermaid
flowchart LR
    UI["LoginScreen / PermissionOnboardingScreen / SettingsScreen"] --> VM["Login / Onboarding / Settings ViewModels"]
    VM --> UC["ValidateLoginInput, EvaluateOnboarding, UserRoleMapper"]
    UC --> REPO["AuthRepository, DeviceSetup, PermissionStatus, SimCard, SyncStatus"]
    REPO --> NET["AuthApi"]
    REPO --> SEC["SecureSessionManager"]
    REPO --> OS["PermissionChecker, SubscriptionManager"]
    REPO --> DB["CallLogDao / RecordingDao counts"]
```

## Key Code Snippet (`domain/usecase/UserRoleMapper.kt`)
```kotlin
fun map(user: AuthUser): UserRole {
    if (user.isSuperAdmin) return UserRole.ADMIN
    val mapped = user.roles.mapNotNull { KNOWN_ROLES[normalise(it)] }.toSet()   // "telecaller", "telecaller team lead"
    return PRIVILEGE_ORDER.firstOrNull { it in mapped } ?: UserRole.AGENT        // G-02: unknown -> least privilege
}
// ShellTab.forRole: AGENT -> Today, Queue, Performance, Settings
//                   TEAM_LEADER / SUPERVISOR / ADMIN -> Live Board, Team KPIs, Today, Settings
//                   QA -> Call Review, Team KPIs, Settings
```

## Relevant Details
- **Login (`LoginViewModel`):**
  - Checks the email format and that the password isn't blank.
  - A 422 field error from the server is shown on its field.
  - Friendly messages for: 401 wrong credentials, 429 "wait a minute", disabled account, offline, and server error.
  - Double taps are ignored.
  - Only the email is kept in `SavedStateHandle`; the password is never saved.
- **Inactive accounts:** login with `is_active = false` revokes the just-issued token
  (`POST auth/logout` with that token's `Authorization` header) and never stores it. `GET auth/me` returning inactive
  signs the user out.
- **Onboarding checklist:**
  - The six items, in order: phone and call logs, notifications, display over apps, exact alarms, battery
    optimization, all files access.
  - Runtime permissions are requested with `RequestMultiplePermissions`.
  - Special access opens the app-scoped Settings screen, falling back to app details on OEM builds that lack it.
  - "Don't ask again" changes the button to Open settings.
  - Notifications that are granted but switched off route to the notification settings.
  - Phones on API 26–29 use legacy storage permissions instead of all-files access.
  - All-files access can be skipped only after a warning dialog, and only for a non-recording QA phone; the choice is
    stored per device.
- **SIM picker:** lists active SIMs via `SubscriptionManager` on the IO dispatcher, with `SecurityException`s
  handled. If the stored SIM is no longer active it counts as not chosen.
- **Re-checks:** `AppViewModel` re-checks on every resume. Revoking a permission in system Settings sends the user
  back to onboarding.
- **Navigation 3:**
  - The root back stack always holds exactly one route (Splash, Login, PermissionOnboarding or Home), so back can
    never re-enter the shell after logout.
  - `ShellNavigator` keeps one `NavBackStack` per tab plus a tab history. Back pops within the tab first, then returns
    to the start tab.
- **Logout:**
  - `CallLogDao.countUnsyncedForms()` counts calls still awaiting a form or with an unsent form.
  - Telephony event sync is excluded while G-18 is pending.
  - `RecordingDao.countNotUploaded()` counts recordings still on the phone and not uploaded.
  - The count is checked again on confirm.
  - Local cleanup runs under `NonCancellable`, even if `POST auth/logout` fails.
  - "Force Sync" arrives with the Phase 1–2 workers.
- **Storage:** `DeviceSettings.allFilesAccessSkipped` and `SecureSessionManager.updateUser` / `setAllFilesAccessSkipped`.
  No Room schema change: queries only.
- **R8:** keeps `AppRoute`, `ShellTabKey` and `ShellTab` so saved back stacks restore after process death.

## Verification
- `gradlew assembleStgDebug assembleProdDebug assembleStgRelease assembleProdRelease testStgDebugUnitTest testProdDebugUnitTest`
  → BUILD SUCCESSFUL.
- 60 unit tests pass (33 new):
  - `AuthRepositoryImplTest` (9): MockWebServer with contract-shaped responses.
  - `LoginViewModelTest` (6).
  - `SettingsViewModelTest` (4).
  - `EvaluateOnboardingUseCaseTest` (5).
  - `UserRoleMapperTest` (5).
  - `ValidateLoginInputUseCaseTest` (4).
- **Device smoke test (2026-12-16, vivo V2431, Android 15 / API 35, 720p, low-end Unisoc):**
  - `stgDebug`, a debug-key-signed `stgRelease` (R8) and `prodDebug` all install, side by side.
  - Cold start: release 0.45–0.71 s; debug about 1.0 s (2.6 s on the first launch after install).
  - Login screen: 3.1% janky frames, p50 10 ms; 74 MB PSS.
  - Debug StrictMode found no main-thread disk or network work at startup.
  - Passed: empty-field errors, offline message, R8 network/error path, landscape, process death (email kept,
    password cleared).
  - **Fixed after the test:** a 5xx response whose body isn't the CRM envelope showed an **empty** error box. The
    mapper now never yields a blank message, and Login shows a fixed "server problem" text for 5xx (+3 tests).
- **Blocked by the backend:** stg `POST auth/login` returns 500 `LogicException: Invalid key supplied` (Passport
  keys misconfigured) for every request. Debug output with stack traces is also enabled on stg. Login success,
  token refresh, session restore, onboarding and role shells can't be checked on a device until this is fixed.
- `prodDebug` crashes on launch with the intended G-01 fail-fast (`BASE_URL` empty).

## Changed Files
| Area | Files |
| :--- | :--- |
| Build & manifest | `app/proguard-rules.pro`; `AndroidManifest.xml` (legacy storage ≤ API 29, `requestLegacyExternalStorage`) |
| Resources | `values/strings.xml`; 10 vector icons (`ic_tab_*`, `ic_visibility*`, `ic_check_circle`) |
| `core/permissions` | `OnboardingPermissions`, `PermissionChecker` (+ `AndroidPermissionStatusRepository`), `SystemSettingsLauncher` |
| `core/security` | `SecureSessionManager` (modified), `SecureStoreData` (modified) |
| `data` | `remote/api/AuthApi`, `remote/dto/AuthDtos`; `repository/AuthRepositoryImpl`, `AuthMappers`, `DeviceSetupRepositoryImpl` (+ `SyncStatusRepositoryImpl`); `local/LocalDataCleaner`; `CallLogDao` and `RecordingDao` (modified) |
| `domain` | `model/AuthModels`, `DeviceSetupModels`, `DomainResult`, `DomainError` (+`AccountInactive`); `repository/AuthRepository`, `DeviceSetupRepository`; `usecase/UserRoleMapper`, `ValidateLoginInputUseCase`, `EvaluateOnboardingUseCase` |
| `di` | `RepositoryModule`, `TelephonyModule`; `NetworkModule` (modified: `AuthApi`) |
| `telephony` | `SimCardReader` |
| `presentation` | `AppViewModel`; `auth/` Login and PermissionOnboarding screens and ViewModels; `navigation/` `AppNavHost` (modified), `AppRoutes`, `MainShell`, `ShellNavigator`, `ShellTab`; `settings/` screen and ViewModel; `common/ComingSoonScreen` |
| Tests | the six test classes above, plus `testutil/` `FakeAuthRepository`, `InMemoryDataStore`, `MainDispatcherRule`; `TokenAuthenticatorTest` (uses shared `InMemoryDataStore`) |
