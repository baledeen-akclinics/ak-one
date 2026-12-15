---
name: kotlin-coroutines-flow
description: Implements structured Kotlin Coroutines, Flow, StateFlow, SharedFlow, callbackFlow, dispatcher injection, cancellation safety, and coroutine unit testing on Android. Use when writing async repositories, ViewModels, CallLogReader ContentObserver, TelephonyCallback, DialerWebSocketManager, or coroutine tests.
---

# Kotlin Coroutines & Flow Guidelines

Grounded in official Android Coroutines & Flow docs (`developer.android.com/kotlin/coroutines`, `developer.android.com/kotlin/flow`) and `.claude/harness/harness.md`.

## 1. Structured Concurrency & Scopes

- **Never use `GlobalScope`:** Tie coroutines to `viewModelScope`, `lifecycleScope`, or a supervised application/service scope (`SupervisorJob() + CoroutineExceptionHandler`) owned by `CallMonitorService` or `DialerWebSocketManager` and explicitly cancelled in `onDestroy()` / `disconnect()`.
- **Make suspend functions main-safe:** Data sources and repositories must switch to the injected IO/Default dispatcher (`withContext(ioDispatcher) { ... }`) for blocking file I/O (`OemRecordingLocator`, `FileStabilityChecker`), `ContentResolver` queries (`CallLogReader`), or heavy parsing—never block `Dispatchers.Main`.
- **Do not create raw `CoroutineScope` inside repositories** unless it is an explicit application-scoped long-lived manager injected via Hilt with a clear lifecycle.

## 2. Cancellation Safety (CRITICAL)

- **NEVER catch `Throwable` or `Exception` and swallow `CancellationException`:**
  ```kotlin
  suspend fun <T> safeCall(block: suspend () -> T): ApiResult<T> = try {
      ApiResult.Success(block())
  } catch (e: CancellationException) {
      throw e // ALWAYS rethrow to preserve structured concurrency
  } catch (e: HttpException) {
      ...
  } catch (e: IOException) {
      ApiResult.NetworkError(e)
  }
  ```
- Use `ensureActive()` or `isActive` inside CPU loops (e.g., `FileStabilityChecker` polling or directory scans).

## 3. Choosing the Right Flow Primitive

- **`Flow<T>` (cold stream):** Room DAO queries (`@Query` returning `Flow<List<LeadEntity>>`), repository streams, and `callbackFlow` wrappers.
- **`StateFlow<T>` (hot state holder):** UI state (`UiState`), active call state (`ActiveCallTracker`), agent presence (`AgentPresenceController.state`), WebSocket connection status. Always has a current value and replays the latest state.
- **`SharedFlow<T>` (hot event stream):** Broadcast events with multiple observers (e.g., incoming WebSocket broadcasts `AGENT_STATUS_BROADCAST`, `QUEUE_SYNC_REQUIRED`, `CompletedCallEvent`).
- **Debounce & distinctness:** Use `.debounce(300)` + `.distinctUntilChanged()` + `.flatMapLatest { ... }` for live lead search queries.

## 4. `callbackFlow` for Android System Callbacks

Wrap Android callback APIs (`ContentObserver` on `CallLog.Calls.CONTENT_URI`, `TelephonyCallback`, `ConnectivityManager.NetworkCallback`) cleanly:
```kotlin
fun observeCallLogChanges(): Flow<Unit> = callbackFlow {
    val observer = object : ContentObserver(null) {
        override fun onChange(selfChange: Boolean) {
            trySend(Unit)
        }
    }
    contentResolver.registerContentObserver(CallLog.Calls.CONTENT_URI, true, observer)
    awaitClose { contentResolver.unregisterContentObserver(observer) }
}
```
Always pair `register...` with `awaitClose { unregister... }`, and combine with `withTimeoutOrNull(CALL_LOG_SETTLE_DELAY_MS)` when waiting for the system dialer to flush `CallLog.Calls`.

## 5. Testing Coroutines & Flows

- Use `kotlinx.coroutines.test.runTest` with `UnconfinedTestDispatcher` or `StandardTestDispatcher`.
- Inject `CoroutineDispatcher`s into `ViewModel`s, `SchedulerRuleEngine`, `AgentPresenceController`, and repositories so tests can advance virtual time deterministically (`advanceTimeBy(...)`, `advanceUntilIdle()`) for idle timeouts (`300s`), heartbeats (`25s`), and debounce (`300ms`).
- For `StateFlow` backed by `SharingStarted.WhileSubscribed(5_000)`, attach a collector (`backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { viewModel.uiState.collect {} }`) before asserting emitted states.
