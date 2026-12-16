# Update proguard-rules, AndroidManifest (+60 more)

- **Phase / Pass:** `phase-6` (Phase 6)
- **Feature / Module:** `qa-player-diagnostics-rollout`
- **Branch:** `phase-0`
- **Commit Ref:** `staged (phase-0)`
- **Recorded At:** 2026-12-16T12:03:58.391Z

## Description
Update proguard-rules, AndroidManifest (+60 more)

## Context of Changes Made
- **Harness Alignment:** Scoped to `phase-6` / `qa-player-diagnostics-rollout` per `.claude/harness/harness.md`.
- **Change Footprint:** 4 file(s) (3 added, 1 modified).
- **Key Symbols Touched:** `SettingsRoute`, `state`, `SettingsScreen`, `LogoutDialogs`, `UserRole`, `SettingsScreenPreview`, `LogoutDialog`, `Confirm`, `BlockedByPendingSync`, `SettingsUiState`, `userName`, `userEmail`

## Flow Diagram
```mermaid
flowchart LR
    UI["Compose UI Layer"]
    VM["ViewModel (StateFlow)"]
    UI --> VM
```

## Key Code Snippet (`app/proguard-rules.pro`)
```
-keep,includedescriptorclasses class com.akclinics.dialer.presentation.navigation.AppRoute** { *; }
-keep,includedescriptorclasses class com.akclinics.dialer.presentation.navigation.ShellTabKey** { *; }
-keep,includedescriptorclasses class com.akclinics.dialer.presentation.navigation.ShellTab { *; }
```

## Changed Files
- `[M]` `app/proguard-rules.pro`
- `[A]` `app/src/main/kotlin/com/akclinics/dialer/presentation/settings/SettingsScreen.kt`
- `[A]` `app/src/main/kotlin/com/akclinics/dialer/presentation/settings/SettingsViewModel.kt`
- `[A]` `app/src/test/kotlin/com/akclinics/dialer/presentation/settings/SettingsViewModelTest.kt`
