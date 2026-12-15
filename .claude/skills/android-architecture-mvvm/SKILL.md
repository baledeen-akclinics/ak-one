---
name: android-architecture-mvvm
description: Implements Clean Architecture, MVVM, Unidirectional Data Flow (UDF), Hilt DI, ViewModel state production, and lifecycle-aware UI state collection in Kotlin Android apps. Use when designing or reviewing presentation/, domain/, data/, di/, ViewModels, UiState/UiEvent models, SavedStateHandle, or Hilt bindings for the AK Clinics Sales Dialer app.
---

# Android Clean Architecture, MVVM & ViewModel Guidelines

Grounded in official Android Architecture Recommendations (`developer.android.com/topic/architecture`) and `.claude/harness/harness.md`.

## 1. Layered Architecture & Dependency Direction

Enforce strict unidirectional dependencies across packages under `com.akclinics.dialer`:

- **`presentation/` (UI Layer):** Composables + `@HiltViewModel` classes. Observes `StateFlow<UiState>` and sends user actions/events to ViewModels. Never touches `Dao`, `Api`, or `SharedPreferences` directly.
- **`domain/` (Domain Layer):** Pure Kotlin models, enums, repository interfaces, and focused use cases (e.g., `SchedulerRuleEngine`). **Zero Android framework imports** (`android.*`) in pure domain logic so unit tests run fast on JVM.
- **`data/` (Data Layer):** Repository implementations, Room `entity`/`dao`/`DialerDatabase`, Retrofit `api`/`dto`, `ws/DialerWebSocketManager`. Maps DTOs and Room entities to `domain/model` types at the repository boundary.

## 2. ViewModel & Unidirectional Data Flow (UDF)

- **State Down, Events Up:** Expose a single immutable `StateFlow<UiState>` (or sealed UI state hierarchy) from each ViewModel; receive user intents via explicit methods (`onSearchQueryChanged(query)`, `onCallClicked(leadId)`, `onRetry()`).
- **Avoid `init { ... }` network side effects where reactive streams work:** Prefer combining repository `Flow`s and trigger flows with `.stateIn(...)` so data refreshes cleanly and survives configuration changes.
- **Lifecycle-Conscious `StateFlow` Production:**
  ```kotlin
  val uiState: StateFlow<LeadListUiState> =
      combine(filtersFlow, leadsFlow) { filters, leads ->
          LeadListUiState.Success(leads = leads, filters = filters)
      }.stateIn(
          scope = viewModelScope,
          started = SharingStarted.WhileSubscribed(5_000),
          initialValue = LeadListUiState.Loading
      )
  ```
- **Never expose mutable state:** Keep `MutableStateFlow` / `MutableSharedFlow` `private` inside the ViewModel; expose `.asStateFlow()` or `.stateIn(...)`.
- **No Android Context or Views in ViewModels:** Never hold `Activity`, `Context`, `View`, or the Navigation 3 back stack inside a `ViewModel`. Pass navigation arguments from the `NavKey` into the ViewModel via Hilt assisted injection (`@HiltViewModel(assistedFactory = ...)` + `hiltViewModel(creationCallback = ...)`, per the `navigation-3` `modular-hilt` / `passingarguments` recipes); use `SavedStateHandle` for process-death-resilient transient state.
- **Role & Permission Model:** `UserRole` (`AGENT`, `TEAM_LEADER`, `SUPERVISOR`, `QA`, `ADMIN`) is a pure domain enum derived by a unit-tested mapper from the CRM `AuthUser` (`roles: List<String>`, `permissions: List<String>`, `isSuperAdmin`). Feature gating checks **permissions** (e.g. `today-calling-campaign.view`, `lead-lookup.view`, `leads.edit`, `leads.view-phone`) in addition to role. Unknown roles map to the least-privileged shell.

## 3. One-Off UI Events (Navigation, Snackbars, Bottom Sheets)

- Prefer modeling durable UI states (e.g. `showDispositionSheet: Boolean`, `errorBanner: String?`, `navigateToHome: Boolean` with `onNavigated()` consumed callback) inside `UiState` when guaranteed delivery across config changes matters.
- For ephemeral side effects (e.g., triggering a one-shot Snackbar or navigation when the screen is active), use a `SharedFlow` (`replay = 0`) or `Channel(Channel.BUFFERED).receiveAsFlow()` collected inside `LaunchedEffect(Unit)` with `repeatOnLifecycle(Lifecycle.State.STARTED)`.

## 4. Hilt Dependency Injection Rules

- Annotate `DialerApplication` with `@HiltAndroidApp` and implement `Configuration.Provider` for `HiltWorkerFactory` (`@HiltWorker`).
- Bind repository interfaces to implementations using `@Binds` in an `@InstallIn(SingletonComponent::class)` module (`RepositoryModule`).
- Provide Retrofit, OkHttp, `Json`, `DialerDatabase`, and DAOs in `@Provides` `@Singleton` modules (`NetworkModule`, `DatabaseModule`).
- Provide the session `DataStore` and Tink `Aead` (Keystore-wrapped keyset) once in `SecurityModule`; `SecureSessionManager` is the only class that reads/writes them, and it does so off the main thread.
- Inject `CoroutineDispatcher` qualifiers (`@IoDispatcher`, `@DefaultDispatcher`, `@MainDispatcher`) rather than hardcoding `Dispatchers.IO` inside testable classes.

## 5. Checklist Before Completing Any MVVM Feature

1. Does the ViewModel have zero `android.*` UI/Context references?
2. Is `UiState` immutable (`val`, persistent/immutable lists or data classes)?
3. Are `StateFlow`s collected with `collectAsStateWithLifecycle()` in Compose?
4. Do all repository methods return domain models or `ApiResult<T>` rather than raw Retrofit/Room types?
