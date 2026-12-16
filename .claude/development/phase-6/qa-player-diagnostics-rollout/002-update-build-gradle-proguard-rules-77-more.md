# Update build.gradle, proguard-rules (+77 more)

- **Phase / Pass:** `phase-6` (Phase 6)
- **Feature / Module:** `qa-player-diagnostics-rollout`
- **Branch:** `phase-0`
- **Commit Ref:** `staged (phase-0)`
- **Recorded At:** 2026-12-16T11:30:35.875Z

## Description
Update build.gradle, proguard-rules (+77 more)

## Context of Changes Made
- **Harness Alignment:** Scoped to `phase-6` / `qa-player-diagnostics-rollout` per `.claude/harness/harness.md`.
- **Change Footprint:** 2 file(s) (2 modified).

## Flow Diagram
```mermaid
flowchart LR
    A["Commit Change"] --> B["qa-player-diagnostics-rollout"]
    B --> C["proguard-rules.pro, settings.gradle.kts"]
```

## Key Code Snippet (`app/proguard-rules.pro`)
```
-keep,includedescriptorclasses class com.akclinics.dialer.data.remote.dto.** { *; }
-keep,includedescriptorclasses class com.akclinics.dialer.data.remote.ws.** { *; }
-keep,includedescriptorclasses class com.akclinics.dialer.core.security.SecureStoreData { *; }
-keep,includedescriptorclasses class com.akclinics.dialer.core.security.AuthSession { *; }
-keep,includedescriptorclasses class com.akclinics.dialer.core.security.SessionUser { *; }
-keep,includedescriptorclasses class com.akclinics.dialer.core.security.DeviceSettings { *; }
-keep,includedescriptorclasses class com.akclinics.dialer.core.security.RuntimeConfig { *; }
# Retrofit service interfaces.
-keep,allowobfuscation interface com.akclinics.dialer.data.remote.api.** { *; }
# Strip verbose logging from release builds (Timber is only planted in debug).
-assumenosideeffects class android.util.Log {
    public static int v(...);
```

## Changed Files
- `[M]` `app/proguard-rules.pro`
- `[M]` `settings.gradle.kts`
