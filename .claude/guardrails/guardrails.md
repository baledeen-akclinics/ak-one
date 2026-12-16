# AK Clinics Android App — Strict AI Coding Guardrails & Engineering Standards

> **MANDATORY SYSTEM DIRECTIVE FOR AI CODING AGENTS:**
> You **MUST** treat every rule in this document as a hard compilation requirement. Never invent APIs, never bypass architecture layers, never introduce deprecated Android patterns, and never take shortcuts that cause memory leaks, thread blocking, or unnecessary Compose recompositions. If a requested feature conflicts with any rule below, **stop and flag the conflict** rather than violating the guardrail.

---

## 1. Anti-Hallucination & Banned Legacy APIs

### 1.1 Zero Hallucination Rules
* **Verify Before Importing:** Only use dependencies explicitly declared in `libs.versions.toml` / `build.gradle.kts`. Never hallucinate library artifacts, extension functions, or Compose modifiers that do not exist in the project's locked versions.
* **Respect Locked Contracts:** Match REST endpoints, JSON keys, Room columns, and WebSocket event names **verbatim** against `.claude/backend/CRM_API_v1.md` (live Swagger contract — the only consumable source) and `.claude/harness/harness.md`. Items only in `.claude/backend/README_Backend.md` are `PENDING` gaps: never call or invent them.
* **No Silent Scope Creep:** Do not add speculative utilities, unused abstractions, or unrequested features.

### 1.2 Strictly Banned Legacy Android APIs
| Banned / Legacy Pattern | Mandatory Modern Replacement |
| :--- | :--- |
| `AsyncTask`, `IntentService`, `Loader` | Kotlin Coroutines (`suspend`) + `WorkManager` / Foreground `Service` |
| `LiveData` | `StateFlow` (UI state) and `Channel` / `SharedFlow` (one-off events) |
| `GlobalScope` | Structured scopes (`viewModelScope`, `lifecycleScope`, injected `@ApplicationScope`) |
| `Handler()` (no-arg constructor) | Coroutines or `Handler(Looper.getMainLooper())` |
| `startActivityForResult()` / `onActivityResult()` | `ActivityResultContracts` (`rememberLauncherForActivityResult`) |
| `PhoneStateListener` (on API 31+) | `TelephonyCallback` (guarded by `Build.VERSION.SDK_INT >= 31` fallback) |
| `androidx.compose.ui.platform.LocalLifecycleOwner` | `androidx.lifecycle.compose.LocalLifecycleOwner` |
| `java.util.Date` / `java.util.Calendar` | `java.time.Instant`, `ZonedDateTime`, `LocalDate` (with core library desugaring if needed) |
| XML Layouts / `Fragment` / `RecyclerView` | 100% Jetpack Compose + Material 3 + **Navigation 3** (`NavDisplay`, `NavKey` back stacks) |
| `NavController` / `NavHost` (Navigation Compose 2.x) | Navigation 3 back stack owned as state (`rememberNavBackStack`) |
| `EncryptedSharedPreferences` / `MasterKey` (`androidx.security:security-crypto`, deprecated) | Jetpack DataStore + Google Tink AEAD with Android Keystore-wrapped keyset |
| `androidx.hilt:hilt-navigation-compose` `hiltViewModel` | `androidx.hilt:hilt-lifecycle-viewmodel-compose` `hiltViewModel` |

---

## 2. Strict MVVM + Clean Architecture & Modular Boundaries

### 2.1 Dependency Direction Rule (Non-Negotiable)
```text
presentation (Compose UI + ViewModel)  ──▶  domain (Models, UseCases, Repo Interfaces)  ◀──  data (Room, Retrofit, WS, Repo Impls)
```

* **`domain` Layer Purity:**
  * **MUST** contain pure Kotlin only (`domain/model`, `domain/repository`, `domain/usecase`).
  * **NEVER** import `android.*`, `androidx.*`, `retrofit2.*`, `androidx.room.*`, or `@Serializable` DTOs into `domain`.
* **`data` Layer Isolation:**
  * **MUST** map all Remote DTOs (`*Dto`) and Room Entities (`*Entity`) to `domain` models via explicit mappers (`toDomain()`, `toEntity()`).
  * **NEVER** expose `*Dto` or `*Entity` classes to `ViewModel` or Compose UI.
* **`presentation` Layer (Unidirectional Data Flow — UDF):**
  * Compose UI **ONLY** observes an immutable `StateFlow<UiState>` and dispatches user actions (`onEvent(UiEvent)` or explicit lambda callbacks) to the `ViewModel`.
  * **NEVER** inject or call `Repository`, `Dao`, `Retrofit API`, `SharedPreferences`, or `WorkManager` directly inside a `@Composable`.
  * **NEVER** place business rules (e.g., clinic calling-hours math, scheduler chaining, phone normalization) inside Composables or `Activity`. Put them in pure, unit-testable `domain/usecase` classes.
* **Modular Discipline:** Keep features cleanly separated by package/module (`auth`, `leads`, `disposition`, `scheduler`, `livestatus`, `performance`, `settings`). Features must communicate via navigation arguments/IDs or shared `domain` contracts—never by reaching into another feature's `ViewModel` or internal UI state.

---

## 3. Coroutines, Structured Concurrency & Context Switching

### 3.1 Scope Governance (Zero Memory Leaks)
* **NEVER use `GlobalScope` anywhere in the codebase.**
* **NEVER construct ad-hoc `CoroutineScope(Dispatchers.IO).launch { ... }` inside classes, Composables, or Repositories** without an explicit lifecycle owner that cancels it.
* **Use ONLY the exact scope matching the lifecycle of the work:**
  1. **UI / Screen Work:** `viewModelScope` (auto-cancelled in `ViewModel.onCleared()`).
  2. **Composable Transient UI Work (e.g., scrolling, snackbar):** `rememberCoroutineScope()` or `LaunchedEffect`.
  3. **Foreground Service (`CallMonitorService`):** A dedicated `serviceScope = CoroutineScope(SupervisorJob() + dispatchers.default)` explicitly cancelled in `Service.onDestroy()`.
  4. **App-Wide Long-Lived Work (e.g., WebSocket singleton, Presence FSM):** An Hilt-injected `@ApplicationScope CoroutineScope` backed by `SupervisorJob()`.
  5. **Guaranteed Background / Offline Sync Work:** `CoroutineWorker` (`WorkManager`) — never rely on `viewModelScope` for uploads or DB sync that must survive screen closure.
* **NEVER use `runBlocking` in production code** (strictly allowed only in unit tests via `runTest`).

### 3.2 Dispatcher Injection & Proper Context Switching
* **NEVER hardcode `Dispatchers.IO`, `Dispatchers.Default`, or `Dispatchers.Main` inside repositories, use cases, or ViewModels.** Always inject a `DispatcherProvider` interface via Hilt so unit tests can substitute `StandardTestDispatcher`.
* **Main-Safety Rule:** Every `suspend` function in `data/` and `domain/` must be **main-safe**—meaning it switches to the appropriate dispatcher internally via `withContext(dispatchers.io)` (network, disk, Room, `ContentResolver`, file I/O) or `withContext(dispatchers.default)` (JSON parsing, sorting/filtering large lists, regex matching).
* **ViewModels run on `Dispatchers.Main.immediate`:** Keep `viewModelScope.launch` light; offload heavy computation or I/O cleanly via main-safe UseCases/Repositories.

### 3.3 `CancellationException` & `Flow` Sharing Safety
* **NEVER swallow `CancellationException`:** Catching `Exception` or `Throwable` breaks structured concurrency unless `CancellationException` is explicitly rethrown.
* **Use `SharingStarted.WhileSubscribed(5_000)`** when converting cold Flows to `StateFlow` in ViewModels (survives configuration changes without wasting resources in background).

```kotlin
// ✅ DO: Structured concurrency, injected dispatcher, safe cancellation
class LeadRepositoryImpl @Inject constructor(
    private val leadDao: LeadDao,
    private val dispatchers: DispatcherProvider
) : LeadRepository {
    override suspend fun findLeadByPhone(rawPhone: String): Lead? = withContext(dispatchers.io) {
        val last10 = PhoneNormalizer.last10Digits(rawPhone)
        leadDao.findByPhoneSuffix(last10)?.toDomain()
    }
}

// ❌ DON'T: GlobalScope, ad-hoc unmanaged scope, swallowed CancellationException
fun loadBad() {
    GlobalScope.launch(Dispatchers.IO) { ... } // BANNED
    CoroutineScope(Dispatchers.Main).launch { ... } // BANNED — leaks!
}
```

---

## 4. Lifecycle-Aware State Collection & One-Time UI Events

### 4.1 Mandatory Lifecycle Collection
* **In Jetpack Compose:** **ALWAYS** use `collectAsStateWithLifecycle()` (`androidx.lifecycle.compose.collectAsStateWithLifecycle`) to collect any `StateFlow` or `Flow`.
  * **NEVER** use plain `collectAsState()` for repository/ViewModel Flows (it keeps upstream Flows and WebSocket/DB observers active while the app is in the background, wasting battery and causing stale background updates).
* **In Activities / LifecycleOwners (non-Compose):** **ALWAYS** wrap flow collection in `lifecycleScope.launch { repeatOnLifecycle(Lifecycle.State.STARTED) { ... } }`. Never call bare `lifecycleScope.launch { flow.collect { ... } }`.

### 4.2 State vs. One-Time Events
* **Persistent UI State:** Exposed as a single immutable `StateFlow<ScreenUiState>` (e.g., `val uiState: StateFlow<LeadListUiState>`).
* **One-Time UI Effects (Navigation, Snackbars, Post-Call Sheet Trigger):** Exposed via `Channel<ScreenEffect>(Channel.BUFFERED)` converted with `.receiveAsFlow()`, collected inside `LaunchedEffect(Unit)` with `lifecycleOwner.repeatOnLifecycle(Lifecycle.State.STARTED)`.
* **NEVER** model navigation or one-shot toasts as `Boolean` flags in `StateFlow` without atomic consumption, and **NEVER** expose `MutableStateFlow` publicly (`asStateFlow()` only).

```kotlin
// ✅ DO: Lifecycle-aware state & effect collection in Compose
@Composable
fun LeadListRoute(
    viewModel: LeadListViewModel = hiltViewModel(),
    onNavigateToDetail: (String) -> Unit
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val lifecycleOwner = LocalLifecycleOwner.current

    LaunchedEffect(viewModel.effects, lifecycleOwner) {
        lifecycleOwner.repeatOnLifecycle(Lifecycle.State.STARTED) {
            viewModel.effects.collect { effect ->
                when (effect) {
                    is LeadListEffect.OpenDetail -> onNavigateToDetail(effect.leadId)
                }
            }
        }
    }

    LeadListScreen(state = uiState, onLeadClick = viewModel::onLeadClicked)
}
```

---

## 5. Centralized Error Handling (Zero Sprawling `try-catch`)

* **NEVER write long `try { ... 30 lines ... } catch (e: Exception) { ... }` blocks** inside ViewModels, Repositories, or Composables.
* **Single Centralized Execution Wrapper:** All network and I/O calls **MUST** route through a centralized `safeApiCall` / `safeDbCall` helper returning `ApiResult<T>`.
* **Centralized `ErrorMapper`:** Translate `HttpException`, `IOException`, `SocketTimeoutException`, and `SerializationException` in **one single class** (`NetworkErrorMapper`) into typed `DomainError` variants (`Unauthorized`, `NetworkUnavailable`, `ServerError`, `ValidationError`, `Unknown`).
* **Guard `runCatching`:** Never use raw `runCatching { ... }` around `suspend` functions because `runCatching` catches `CancellationException`. Create a centralized `suspendRunCatching` that rethrows `CancellationException`.

```kotlin
// ✅ DO: Centralized safeApiCall with CancellationException protection
suspend inline fun <T> safeApiCall(
    dispatcher: CoroutineDispatcher,
    errorMapper: NetworkErrorMapper,
    crossinline block: suspend () -> T
): ApiResult<T> = withContext(dispatcher) {
    try {
        ApiResult.Success(block())
    } catch (ce: CancellationException) {
        throw ce // NEVER swallow cancellation
    } catch (throwable: Throwable) {
        errorMapper.map(throwable)
    }
}
```

---

## 6. Centralized SDK & Dependency Initialization (Dagger Hilt)

* **Single Source of Initialization:** Every SDK, client, and system wrapper **MUST** be initialized **strictly once** inside `di/` Hilt modules (`NetworkModule`, `DatabaseModule`, `SecurityModule`, `TelephonyModule`, `AudioModule`) or `DialerApplication.onCreate()`.
* **Strict Prohibitions:**
  * **NEVER** call `Retrofit.Builder()`, `OkHttpClient.Builder()`, `Room.databaseBuilder()`, `Json { ... }`, `DataStoreFactory.create()` / `dataStore(...)`, Tink `AndroidKeysetManager.Builder()` / `AeadConfig.register()`, or `ExoPlayer.Builder()` inside a Repository, ViewModel, Service, or Composable.
  * **NEVER** use manual `object` singletons holding Android `Context` or mutable network clients—use Hilt `@Singleton` bindings instead.
* **WorkManager Integration:** Configure `DialerApplication` to implement `Configuration.Provider` with `HiltWorkerFactory`, disable the default `WorkManagerInitializer` in `AndroidManifest.xml`, and annotate all workers with `@HiltWorker`.
* **Token Refresh Concurrency Guard:** Implement `TokenAuthenticator` inside `core/network/` with a `Mutex` / `synchronized` lock so parallel `401 Unauthorized` responses trigger **only one** refresh request rather than a race-condition logout storm.

---

## 7. Jetpack Compose Performance & Recomposition Guardrails

AI models frequently write Compose code that triggers excessive recompositions and jank on mid-range/company Android phones. Obey every rule below:

### 7.1 Mandatory Keys & Content Types in Lazy Lists
* **EVERY** `LazyColumn`, `LazyRow`, and `LazyVerticalGrid` **MUST** supply a stable, unique `key` (e.g., `key = { lead -> lead.id }`) AND `contentType` when mixing item types (headers, cards, loaders).
* **NEVER** use list index (`index`) as a `key` for dynamic/filterable lists.

```kotlin
// ✅ DO: Stable unique key + contentType
LazyColumn(modifier = Modifier.fillMaxSize()) {
    items(
        items = state.leads,
        key = { lead -> lead.id },
        contentType = { "lead_card" }
    ) { lead ->
        LeadListItemCard(
            lead = lead,
            onCallClick = { onCallClick(lead.id) },
            onCardClick = { onCardClick(lead.id) }
        )
    }
}
```

### 7.2 Strong Stability & Minimizing Recompositions
* **Immutable UI State Models:**
  * Annotate every Compose UI state and UI item model with `@Immutable` (or `@Stable` when verified).
  * Use `kotlinx.collections.immutable.ImmutableList` (via `.toImmutableList()`) instead of raw `kotlin.collections.List` inside UI state classes—standard `List` is treated as unstable by the Compose compiler unless Strong Skipping is verified, and `ImmutableList` guarantees structural immutability.
  * Never pass `var` properties, `MutableState`, `ArrayList`, or unstable third-party classes directly into Composable parameters.
* **Defer State Reads:**
  * For rapidly changing values (timers, scroll offsets, animations), pass lambdas (`progressProvider: () -> Float`) or read state inside `Modifier.graphicsLayer { ... }` / `Modifier.offset { ... }` so only the layout/draw phase runs—skipping recomposition completely.
* **Use `derivedStateOf` Smartly:**
  * Wrap threshold/filtered computations driven by rapidly changing state (e.g., `val showScrollToTop by remember { derivedStateOf { listState.firstVisibleItemIndex > 3 } }`) so UI only recomposes when the *result* flips.
* **Zero Allocations in Composition Body:**
  * **NEVER** instantiate `DateTimeFormatter`, `Regex`, `SimpleDateFormat`, `NumberFormat`, or heavy objects directly inside a `@Composable` function body. Put them in `remember { ... }` or top-level constants.
* **Hoist State & Isolate `ViewModel`:**
  * Only the top-level `*Route` composable receives `hiltViewModel()`. All child `*Screen` and component composables **MUST** be stateless (receiving plain state + event lambdas) so they are 100% previewable and avoid unnecessary recomposition scopes.
* **Side Effects:**
  * **NEVER** launch network calls, logging, or state mutations directly in the Composable body. Always use `LaunchedEffect`, `DisposableEffect`, or `SideEffect`.

---

## 8. Idiomatic Kotlin Best Practices

* **Zero `!!` (Not-Null Assertion Operator):** Strictly forbidden everywhere in production code. Use safe calls (`?.`), Elvis (`?:`), `requireNotNull(...)` with descriptive messages, or smart casts.
* **Immutability First:** Default to `val`, read-only collections (`List`, `Map`, `Set`), and immutable `data class` with `.copy()`.
* **Exhaustive Modeling:** Use `sealed interface` / `sealed class` and `enum class` with exhaustive `when` expressions (avoid catch-all `else ->` branches on sealed hierarchies so the compiler flags missing states).
* **No Magic Numbers or Raw Strings:** Extract all delays, timeouts, status strings, notification channel IDs, and column names into typed `Constants` or `enum`s.
* **Clean Visibility & Imports:** Mark internal helpers `private` or `internal`; **never** use wildcard imports (`import foo.bar.*`).
* **Explicit Public Types:** Always declare explicit return types on `public` repository, use case, and utility functions.

---

## 9. Threading, Memory Leak Prevention & Device Health

* **Zero Main-Thread Blocking:** Never execute Room queries, `ContentResolver` (`CallLog.Calls`), `File` I/O (`OemRecordingLocator`, `File.delete()`), `EncryptedSharedPreferences` first-init, or JSON serialization on `Dispatchers.Main`.
* **Leak-Free Component Lifecycles:**
  * **NEVER** hold references to `Activity`, `View`, or `Context` inside `ViewModel` or `@Singleton` classes (use `@ApplicationContext` only when genuinely required by Android system services).
  * **ALWAYS** unregister every `TelephonyCallback`, `ContentObserver`, `BroadcastReceiver`, and `NetworkCallback` in matching teardown hooks (`onDestroy()`, `DisposableEffect.onDispose`, `awaitClose`).
  * **ALWAYS** release `ExoPlayer` on dialog dismiss / lifecycle stop, and release `WakeLock` inside a `try { ... } finally { if (wakeLock.isHeld) wakeLock.release() }` block with a strict timeout (`acquire(10_000L)`).
* **Memory-Safe File Uploads:**
  * When uploading call recordings via Retrofit Multipart, stream directly from `File.asRequestBody(mimeType)`—**NEVER** call `file.readBytes()` into heap RAM (prevents `OutOfMemoryError` on long calls).
* **Bounded Resources & Battery Hygiene:**
  * Avoid busy-wait loops (`while (true)`) without suspension/delay.
  * Use `WorkManager` with `Constraints(requiredNetworkType = NetworkType.CONNECTED)` and exponential backoff instead of custom retry timers.

---

## 10. Graceful Permission Handling & Feature Gating

* **Just-In-Time & Contextual Requests:** Request permissions cleanly via `rememberLauncherForActivityResult` with a clear, human-readable explanation of *why* AK Clinics Dialer needs each permission.
* **Zero Crashes (`SecurityException` Proof):**
  * **ALWAYS** check `PermissionChecker.hasPermission(...)` immediately before calling protected Android APIs (`TelecomManager.placeCall`, `CallLog.Calls`, `SubscriptionManager`, `AlarmManager.canScheduleExactAlarms`, `Settings.canDrawOverlays`).
* **Graceful Feature / Screen Blocking (No Infinite Loops):**
  * Distinguish cleanly between:
    1. **First-time / Rationale Denied:** Show a clear rationale card with a **"Grant Permission"** button.
    2. **Permanently Denied ("Don't Ask Again") or Special System Permission:** Stop re-prompting the system dialog. Render a dedicated `PermissionBlockedView` blocking **only** the affected feature or screen, explaining what is blocked and providing a one-tap **"Open App Settings"** button (`Settings.ACTION_APPLICATION_DETAILS_SETTINGS` or the specific special permission intent).
* **Scoped Degradation:**
  * If `CALL_PHONE` / `READ_CALL_LOG` / `READ_PHONE_STATE` is denied $\rightarrow$ block dialer screens via `PermissionOnboardingScreen`.
  * If `MANAGE_EXTERNAL_STORAGE` is denied $\rightarrow$ disable only automatic OEM recording scan/upload and show a non-crashing warning banner in `SettingsHealthScreen` (do **not** crash the dialer or block calling).
  * If `POST_NOTIFICATIONS` or `SCHEDULE_EXACT_ALARM` is denied $\rightarrow$ block the Auto-Call Scheduler queue screen with an actionable unblock card while keeping manual one-tap calling operational.

```kotlin
// ✅ DO: Graceful permission gating without crashing or infinite dialogs
if (!permissionState.isGranted) {
    PermissionBlockedView(
        title = "Auto-Call Scheduler Paused",
        rationale = "Exact alarm permission is required to trigger 5-minute backlog callbacks accurately.",
        isPermanentlyDenied = permissionState.isPermanentlyDenied,
        onRequestPermission = permissionState.onRequest,
        onOpenSettings = permissionState.onOpenAppSettings
    )
    return
}
```

---

## 11. Build Hardening: ProGuard/R8 Obfuscation, Shrinking & Security

### 11.1 Mandatory Release Build Configuration (`app/build.gradle.kts`)
```kotlin
buildTypes {
    release {
        isMinifyEnabled = true
        isShrinkResources = true
        isDebuggable = false
        proguardFiles(
            getDefaultProguardFile("proguard-android-optimize.txt"),
            "proguard-rules.pro"
        )
    }
}
```

### 11.2 Mandatory `proguard-rules.pro` Guardrails
* Keep all `@Serializable` REST & WebSocket DTO classes and their `$serializer` companion objects.
* Keep Retrofit service interfaces, parameter annotations, and generic signatures (`Signature`, `InnerClasses`, `EnclosingMethod`).
* Keep Room `@Entity` and `@Database` generated implementations.
* Strip `Log.v` / `Log.d` / `Log.i` calls in release builds via `-assumenosideeffects` and plant `Timber.DebugTree()` **only** when `BuildConfig.DEBUG == true`.

### 11.3 Data & Network Security
* **No Hardcoded Secrets or URLs:** Read `BASE_URL` and `WS_URL` strictly from `BuildConfig` product flavors.
* **Zero PII in Logs:** Never log `access_token`, `refresh_token`, passwords, full patient phone numbers, or audio URLs in release builds. Redact `Authorization` header in OkHttp logging interceptor (`HttpLoggingInterceptor.redactHeader("Authorization")`).
* **HTTPS/WSS Only in Production:** Enforce `cleartextTrafficPermitted="false"` in `res/xml/network_security_config.xml` for `prod` builds.
* **Encrypted Token Storage:** Store access/refresh tokens exclusively in the Tink-encrypted DataStore behind `SecureSessionManager` (AEAD keyset wrapped by an Android Keystore master key)—never in plain `SharedPreferences`, plain DataStore, or Room. Persist rotated refresh tokens atomically (Passport revokes the previous one). Exclude the session DataStore file from Auto Backup (`backup_rules.xml` / `data_extraction_rules.xml`) because Keystore keys do not survive restore.
* **Masked PII:** The CRM masks `mobile`/`email` for users lacking `leads.view-phone` / `leads.view-email`. Never attempt to dial, normalize, or log a masked value; surface a "number unavailable" state instead.

---

## 12. Database (Room) & Offline Sync Guardrails

* **Atomic Multi-Step Writes:** Wrap any upsert/replace/delete+insert sequence inside `@Transaction`.
* **Mandatory Indexing:** Index every foreign key and lookup column (`phone_last10`, `lead_owner_id`, `lead_status_id`, `followup_date`, unique `client_call_uuid`).
* **Safe Schema Evolution:** Set `exportSchema = true` and write explicit `Migration(from, to)` objects for every version bump. **NEVER** enable `fallbackToDestructiveMigration()` in `prod` (wipes unsynced offline call logs and recordings!).
* **Idempotent Sync:** Every outbound call log must carry a client-generated `client_call_uuid` persisted to Room **before** enqueueing `CallLogSyncWorker`. Never mark local data synced or delete local recordings until HTTP `200 OK` confirms server persistence.

---

## 13. Mandatory AI Self-Audit Checklist (Run Before Finishing Every Task)

Before presenting any generated or modified code, the AI agent **MUST** verify all 12 items:

1. **Scopes:** Zero `GlobalScope`, zero unmanaged `CoroutineScope(...)`, zero `runBlocking` in production code.
2. **Lifecycle Collection:** Every Compose state uses `collectAsStateWithLifecycle()`; non-Compose collectors use `repeatOnLifecycle(STARTED)`.
3. **Dispatchers:** All I/O and heavy CPU work runs off `Dispatchers.Main` using injected `DispatcherProvider`; `CancellationException` is never swallowed.
4. **Error Handling:** No sprawling `try-catch` blocks; all network/DB errors go through centralized `safeApiCall` / `ErrorMapper`.
5. **Centralized DI:** Retrofit, OkHttp, Room, WorkManager, ExoPlayer, DataStore, and Tink are initialized strictly in `di/` modules.
6. **Architecture:** Clean MVVM + UDF respected; zero Android/Room/DTO imports in `domain/`; zero Repository/DAO calls in Composables.
7. **Compose Hygiene:** Every `LazyColumn`/`LazyRow` has a unique `key` (and `contentType`); UI state uses `@Immutable` + `ImmutableList`; zero allocations or side effects in composition body; `ViewModel` stays at Route level.
8. **Kotlin Safety:** Zero `!!` assertions; exhaustive `when` on sealed classes; no wildcard imports; no magic numbers.
9. **Resource & Leak Hygiene:** All listeners/callbacks/players/WakeLocks unregistered or released; multipart files streamed (no `readBytes()`).
10. **Permissions:** Runtime/special permissions checked before sensitive API calls; denied permissions gracefully block only the affected feature/screen with an Open Settings fallback—never crash or infinite-loop.
11. **Release Hardening:** `isMinifyEnabled = true`, `isShrinkResources = true`, ProGuard keep rules updated for any new DTO/Entity/API, and PII/tokens excluded from release logs.
12. **Zero Hallucinations:** Every import, library API, endpoint, and JSON field exists in the project dependencies and `CRM_API_v1.md` (no `PENDING` endpoints called).