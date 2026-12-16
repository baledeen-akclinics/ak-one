# Update proguard-rules, AndroidManifest (+60 more)

- **Phase / Pass:** `phase-0` (Pass 0.1)
- **Feature / Module:** `core-foundation-theme`
- **Branch:** `phase-0`
- **Commit Ref:** `staged (phase-0)`
- **Recorded At:** 2026-12-16T12:03:58.391Z

## Description
Update proguard-rules, AndroidManifest (+60 more)

## Context of Changes Made
- **Harness Alignment:** Scoped to `phase-0` / `core-foundation-theme` per `.claude/harness/harness.md`.
- **Change Footprint:** 6 file(s) (4 added, 2 modified).
- **Key Symbols Touched:** `OnboardingPermissions`, `PHONE_AND_CALL_LOGS`, `LEGACY_STORAGE`, `runtimePermissionsFor`, `settingsActionFor`, `PermissionChecker`, `hasPermission`, `hasAll`, `canDrawOverlays`, `canScheduleExactAlarms`, `isIgnoringBatteryOptimizations`, `areNotificationsAllowed`

## Flow Diagram
```mermaid
flowchart LR
    A["Commit Change"] --> B["core-foundation-theme"]
    B --> C["OnboardingPermissions.kt, PermissionChecker.kt, SystemSettingsLauncher.kt"]
```

## Key Code Snippet (`app/src/main/kotlin/com/akclinics/dialer/core/permissions/OnboardingPermissions.kt`)
```kotlin
object OnboardingPermissions {
    private val PHONE_AND_CALL_LOGS = listOf(
        Manifest.permission.CALL_PHONE,
        Manifest.permission.READ_PHONE_STATE,
        Manifest.permission.READ_PHONE_NUMBERS,
        Manifest.permission.READ_CALL_LOG,
    )
    /** Below Android 11, OEM recording folders are reached with legacy storage permissions. */
    private val LEGACY_STORAGE = listOf(
        Manifest.permission.READ_EXTERNAL_STORAGE,
        Manifest.permission.WRITE_EXTERNAL_STORAGE,
    )
```

## Changed Files
- `[A]` `app/src/main/kotlin/com/akclinics/dialer/core/permissions/OnboardingPermissions.kt`
- `[A]` `app/src/main/kotlin/com/akclinics/dialer/core/permissions/PermissionChecker.kt`
- `[A]` `app/src/main/kotlin/com/akclinics/dialer/core/permissions/SystemSettingsLauncher.kt`
- `[M]` `app/src/main/kotlin/com/akclinics/dialer/core/security/SecureSessionManager.kt`
- `[M]` `app/src/main/kotlin/com/akclinics/dialer/core/security/SecureStoreData.kt`
- `[A]` `app/src/main/kotlin/com/akclinics/dialer/di/RepositoryModule.kt`
