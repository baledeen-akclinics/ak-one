# Update build.gradle, proguard-rules (+77 more)

- **Phase / Pass:** `phase-0` (Pass 0.1)
- **Feature / Module:** `core-foundation-theme`
- **Branch:** `phase-0`
- **Commit Ref:** `staged (phase-0)`
- **Recorded At:** 2026-12-16T11:30:35.875Z

## Description
Update build.gradle, proguard-rules (+77 more)

## Context of Changes Made
- **Harness Alignment:** Scoped to `phase-0` / `core-foundation-theme` per `.claude/harness/harness.md`.
- **Change Footprint:** 28 file(s) (24 added, 4 deleted).
- **Key Symbols Touched:** `DialerApplication`, `workManagerConfiguration`, `onCreate`, `BusinessDefaults`, `CLINIC_CALLING_START_TIME`, `CLINIC_CALLING_END_TIME`, `CLINIC_ZONE`, `DispatcherProvider`, `main`, `io`, `default`, `DefaultDispatcherProvider`

## Flow Diagram
```mermaid
flowchart LR
    A["Commit Change"] --> B["core-foundation-theme"]
    B --> C["MainActivity.kt, Color.kt, Theme.kt"]
```

## Key Code Snippet (`app/src/main/kotlin/com/akclinics/dialer/DialerApplication.kt`)
```kotlin
 * Hilt entry point. WorkManager is initialised on demand with [HiltWorkerFactory] so `@HiltWorker` workers get
 * their dependencies; the default App Startup initializer is removed in the manifest.
 */
@HiltAndroidApp
class DialerApplication : Application(), Configuration.Provider {
    @Inject
    lateinit var workerFactory: HiltWorkerFactory
    override val workManagerConfiguration: Configuration
        get() = Configuration.Builder()
            .setWorkerFactory(workerFactory)
            .setMinimumLoggingLevel(if (BuildConfig.DEBUG) Log.DEBUG else Log.ERROR)
            .build()
```

## Changed Files
- `[D]` `app/src/main/kotlin/com/akclinics/akone/MainActivity.kt`
- `[D]` `app/src/main/kotlin/com/akclinics/akone/ui/theme/Color.kt`
- `[D]` `app/src/main/kotlin/com/akclinics/akone/ui/theme/Theme.kt`
- `[D]` `app/src/main/kotlin/com/akclinics/akone/ui/theme/Type.kt`
- `[A]` `app/src/main/kotlin/com/akclinics/dialer/DialerApplication.kt`
- `[A]` `app/src/main/kotlin/com/akclinics/dialer/core/common/ApplicationScope.kt`
- `[A]` `app/src/main/kotlin/com/akclinics/dialer/core/common/BusinessDefaults.kt`
- `[A]` `app/src/main/kotlin/com/akclinics/dialer/core/common/DispatcherProvider.kt`
- `[A]` `app/src/main/kotlin/com/akclinics/dialer/core/common/PhoneNormalizer.kt`
- `[A]` `app/src/main/kotlin/com/akclinics/dialer/core/common/SuspendRunCatching.kt`
- `[A]` `app/src/main/kotlin/com/akclinics/dialer/core/designsystem/Color.kt`
- `[A]` `app/src/main/kotlin/com/akclinics/dialer/core/designsystem/Shape.kt`
- `[A]` `app/src/main/kotlin/com/akclinics/dialer/core/designsystem/Spacing.kt`
- `[A]` `app/src/main/kotlin/com/akclinics/dialer/core/designsystem/Theme.kt`
- `[A]` `app/src/main/kotlin/com/akclinics/dialer/core/designsystem/Type.kt`
- `[A]` `app/src/main/kotlin/com/akclinics/dialer/core/designsystem/component/ConfirmationDialog.kt`
- `[A]` `app/src/main/kotlin/com/akclinics/dialer/core/designsystem/component/EmptyStateView.kt`
- `[A]` `app/src/main/kotlin/com/akclinics/dialer/core/designsystem/component/ErrorRetryBanner.kt`
- `[A]` `app/src/main/kotlin/com/akclinics/dialer/core/designsystem/component/LoadingView.kt`
- `[A]` `app/src/main/kotlin/com/akclinics/dialer/core/designsystem/component/StatusPillBadge.kt`
- `[A]` `app/src/main/kotlin/com/akclinics/dialer/core/security/SecureSessionManager.kt`
- `[A]` `app/src/main/kotlin/com/akclinics/dialer/core/security/SecureStoreData.kt`
- `[A]` `app/src/main/kotlin/com/akclinics/dialer/core/security/SecureStoreSerializer.kt`
- `[A]` `app/src/main/kotlin/com/akclinics/dialer/core/security/SessionEvents.kt`
- `[A]` `app/src/main/kotlin/com/akclinics/dialer/di/CoroutinesModule.kt`
- `[A]` `app/src/main/kotlin/com/akclinics/dialer/di/SecurityModule.kt`
- `[A]` `app/src/main/kotlin/com/akclinics/dialer/presentation/MainActivity.kt`
- `[A]` `app/src/test/kotlin/com/akclinics/dialer/core/common/PhoneNormalizerTest.kt`
