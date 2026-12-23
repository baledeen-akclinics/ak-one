# Swagger refresh (2026-12-23) and stg / prod environment config

- **Phase / Pass:** `phase-0` (backend contract + Pass 0.1 environments)
- **Feature / Module:** `backend-contract`
- **Branch:** `phase-0`
- **Recorded At:** 2026-12-23
- **Plan:** `.claude/plans/api-docs-and-environments.md`

## Description
Re-fetched the staging Swagger and brought the live contract up to date. Added a dependency-free diff
script so each API Pass can check for drift. Added a `SWAGGER_URL` BuildConfig field and a stg config test.
The `stg` / `prod` flavors already existed (Pass 0.1); prod URLs stay empty until they are provided (G-01).

## Context of Changes Made
- **Swagger drift:** 12 → 19 endpoints. New: `GET/PUT /agent/status`, `POST /agent/heartbeat`,
  `GET /user-breaks/reasons`, `GET /user-breaks/current`, `POST /user-breaks/start`, `POST /user-breaks/end`;
  6 new `UserBreak*` schemas. The 12 earlier endpoints and their schemas are byte-for-byte unchanged.
- **Gap Register:** G-13 → Partial. New G-23 (server status `idle|ringing|on_call|wrap_up|offline` vs FSM
  `ONLINE|IDLE|ON_CALL|OFFLINE`) and G-24 (breaks have no owning Pass yet).
- **No Kotlin for the new endpoints:** they wait on G-23 / G-24 (harness Pass 4.2 note).

## Environments
| Flavor | App ID | `BASE_URL` | `WS_URL` | `SWAGGER_URL` |
| :--- | :--- | :--- | :--- | :--- |
| `stg` | `com.akclinics.dialer.stg` | `https://staging.akclinics.com/api/v1/` | `""` | `https://staging.akclinics.com/docs?api-docs.json` |
| `prod` | `com.akclinics.dialer` | `""` | `""` | `""` |

```kotlin
// app/build.gradle.kts (stg)
buildConfigField("String", "SWAGGER_URL", "\"https://staging.akclinics.com/docs?api-docs.json\"")
```

## Flow Diagram
```mermaid
flowchart LR
    A["Start of an API Pass"] --> B["node .claude/scripts/swagger-diff.mjs"]
    B -->|exit 0| C["No drift: build against CRM_API_v1.md"]
    B -->|exit 1| D["--save new dated snapshot"]
    D --> E["Update CRM_API_v1.md §3 + Gap Register"]
    E --> F["Update harness.md §3 coverage matrix"]
```

## Verification
- `.\gradlew.bat assembleStgDebug assembleProdDebug testStgDebugUnitTest`: both APKs build, all unit tests pass
  (incl. `StgEnvironmentConfigTest`, 3 tests).
- `node .claude/scripts/swagger-diff.mjs`: "No differences." against the 2026-12-23 snapshot.

## Changed Files
- `[A]` `.claude/backend/swagger/crm-api-v1.stg.2026-12-23.json`
- `[A]` `.claude/scripts/swagger-diff.mjs`
- `[A]` `.claude/plans/api-docs-and-environments.md`
- `[A]` `app/src/testStg/kotlin/com/akclinics/dialer/StgEnvironmentConfigTest.kt`
- `[M]` `.claude/backend/CRM_API_v1.md`
- `[M]` `.claude/harness/harness.md`
- `[M]` `app/build.gradle.kts`
