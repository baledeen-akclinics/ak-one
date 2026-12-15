# Align Specs & Skills with Live CRM Swagger + Setup Decisions

- **Phase / Pass:** `tooling` (pre-Pass 0.1 setup)
- **Feature / Module:** `backend-contract-alignment`
- **Branch:** `main`
- **Commit Subject:** `[tooling/backend-contract-alignment] Align specs with live CRM Swagger and record setup decisions`
- **Recorded At:** 2026-12-15
- **Status:** Docs/config only. No application code changed.

## Description
Brings the project specs, guardrails, and project-tailored skills in line with the live staging Swagger
("AK Clinics CRM API" v1.0.0) and records the product owner's setup decisions. The commit also turns on the
dev-doc git hooks.

## Context of Changes Made
- The harness had been written against a proposed backend (`README_Backend.md`). The staging Swagger exposes a smaller
  CRM-style API: 12 endpoints, integer IDs, a `{status, code, message, data}` envelope, permission-based
  access, and Passport refresh-token rotation.
- `CRM_API_v1.md` is now the only consumable contract. Anything that exists only in `README_Backend.md` is `PENDING`
  and is tracked in the Gap Register (G-01 to G-17).
- Decisions recorded in `harness.md` §0.3:
  - package `com.akclinics.dialer`; SDK 26/34/37
  - Navigation 3; `stg`/`prod` flavors
  - DataStore + Tink session storage (no `EncryptedSharedPreferences`); no FCM
  - `kotlinx-collections-immutable` and core library desugaring are approved
  - harness business-rule defaults apply until management confirms otherwise
- Downstream impact: Pass 0.1 and Pass 0.2 now target the live auth contract (`/auth/login`, `/auth/refresh`,
  `/auth/logout`, `/auth/me`). Passes 1–6 are gated on the gaps listed in the coverage matrix (`harness.md` §3).

## Flow Diagram
```mermaid
flowchart TD
    A["Staging Swagger JSON"] --> B["Snapshot: .claude/backend/swagger/"]
    B --> C["CRM_API_v1.md (authoritative contract)"]
    C --> D["Gap Register G-01..G-17"]
    E["README_Backend.md (target contract)"] -->|"not in Swagger"| D
    C --> F["harness.md Pass 0.1 / 0.2 + coverage matrix"]
    G["Product owner decisions"] --> H["harness.md 0.3 Decision Log"]
    F --> I["guardrails.md + project skills"]
    H --> I
```

## Key Code Snippet
The CRM response envelope that every DTO is unwrapped from (see `CRM_API_v1.md` §2):
```json
{ "status": true, "code": 200, "message": "Human readable", "data": { } }
```

## Relevant Details & Changed Files
- **Added:**
  - `.claude/backend/CRM_API_v1.md`
  - `.claude/backend/swagger/crm-api-v1.stg.2026-12-15.json`
  - this document
- **Modified:**
  - `.claude/backend/README_Backend.md` (status banner)
  - `.claude/harness/harness.md` (contract rule, §0.3 decisions, stack, §1.4, Pass 0.1/0.2, coverage matrix)
  - `.claude/guardrails/guardrails.md` (contract sources, banned APIs, DataStore + Tink, masked PII)
  - `CLAUDE.md` (spec sources, STG build commands, hooks setup)
  - Skills: `retrofit-okhttp-error-handling`, `room-offline-first`, `jetpack-compose-ui`, `android-architecture-mvvm`
- **Mode change:** `.githooks/pre-commit` and `.githooks/pre-push` are now executable (`100755`).
- **Local config (not committed):** `git config core.hooksPath .githooks`. Every clone has to run it once.
- **Verification:** no Gradle build is needed because no source or build files changed.
- **Top blockers before Pass 0.1/0.2:**
  - G-03: masked phone numbers can't be dialed
  - G-01: prod and WebSocket URLs
  - G-02: role names
  - G-09: call-log idempotency (needed before Pass 2.1)
