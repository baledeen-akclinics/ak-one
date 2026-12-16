# Update proguard-rules, AndroidManifest (+60 more)

- **Phase / Pass:** `phase-0` (Pass 0.1)
- **Feature / Module:** `core-network-security`
- **Branch:** `phase-0`
- **Commit Ref:** `staged (phase-0)`
- **Recorded At:** 2026-12-16T12:03:58.391Z

## Description
Update proguard-rules, AndroidManifest (+60 more)

## Context of Changes Made
- **Harness Alignment:** Scoped to `phase-0` / `core-network-security` per `.claude/harness/harness.md`.
- **Change Footprint:** 2 file(s) (2 modified).
- **Key Symbols Touched:** `provideAuthApi`

## Flow Diagram
```mermaid
flowchart LR
    A["Commit Change"] --> B["core-network-security"]
    B --> C["NetworkModule.kt, TokenAuthenticatorTest.kt"]
```

## Key Code Snippet (`app/src/main/kotlin/com/akclinics/dialer/di/NetworkModule.kt`)
```kotlin
        fun provideAuthApi(retrofit: Retrofit): AuthApi = retrofit.create(AuthApi::class.java)
```

## Changed Files
- `[M]` `app/src/main/kotlin/com/akclinics/dialer/di/NetworkModule.kt`
- `[M]` `app/src/test/kotlin/com/akclinics/dialer/core/network/TokenAuthenticatorTest.kt`
