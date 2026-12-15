# Align Local Schemas & Pass Contracts to the Live CRM API

- **Phase / Pass:** `tooling` (spec update affecting Pass 0.1, 1.1, 1.2, 1.3, 2.1)
- **Feature / Module:** `backend-contract-alignment`
- **Branch:** `main`
- **Commit Subject:** `[tooling/backend-contract-alignment] Align local schemas and pass contracts to live CRM API`
- **Recorded At:** 2026-12-16
- **Status:** Docs only. No application code changed.

## Description
The product owner confirmed that the staging Swagger topics (Auth, Leads, Procedure Categories, Campaign Leads,
Countries) are the complete live API. This commit aligns the local data model, the Room plan, and the Pass 1–2
contracts with that API. Every capability the API does not have is recast as a proposal written in CRM conventions.

## Context of Changes Made
- `README_Backend.md` now has two parts:
  - **Part A, LIVE:** CRM conventions, the entities as the API exposes them, and the 12 endpoints with what the dialer uses each for.
  - **Part B, PROPOSED (`PENDING`):** auth/profile extensions, dialable phone, lead create, call-log idempotency and batch,
    recordings and the QA list, scheduler, live status and teams, performance, and WebSocket. All follow the CRM's envelope and integer IDs.
- **Decision:** with no campaign endpoints, the agent list is **Today Calling — Dump 1**. Lead detail comes from `leads/lookup`.
  The disposition is a CRM lead-status grade submitted once through `POST leads/{lead}/call-logs` after the post-call form.
- **Room plan (Pass 0.1.3):**
  - Tables: `leads`, `lead_statuses`, `procedure_categories`, `countries`, `pending_call_logs`, plus queue/recording shells.
  - No `campaigns` table. Indices on `(lead_owner_id, lead_status_id)`, `phone_last10`, `followup_date`, and a unique `client_call_uuid`.
- **Pass changes:**
  - Pass 1.1: Dump 1 and lookup repositories, a master-data repository, and masked-number detection.
  - Pass 1.2: `TodayCallingScreen`, `LeadLookupScreen`, and a `LeadDetailScreen` built from lookup fields.
  - Pass 2.1: a CRM-grade form with a `FollowUpRuleEngine` (10:00–19:00 window, `max_followup_days`) and Grade 6C required fields.
    The sync worker has `IN_FLIGHT` and `NEEDS_RECONCILIATION` states, because the server does not support idempotency yet (G-09).
- **Gap Register:** G-06 is closed, G-07 is partial, and G-10 is narrowed to enum values and the Onboarded / High-Value KPI definitions.

## Flow Diagram
```mermaid
sequenceDiagram
    participant Tel as "CallMonitorService"
    participant Room as "Room (pending_call_logs)"
    participant UI as "PostCall Form"
    participant W as "CallLogSyncWorker"
    participant CRM as "CRM API v1"
    Tel->>Room: "insert AWAITING_FORM (client_call_uuid, duration, connection_status)"
    UI->>Room: "store form fields, SUBMITTED"
    W->>Room: "mark IN_FLIGHT"
    W->>CRM: "POST leads/{lead}/call-logs"
    CRM-->>W: "status=true, call_log_id, lead"
    W->>Room: "SYNCED + upsert lead"
    Note over W,Room: "timeout after send -> NEEDS_RECONCILIATION (never auto-resend)"
```

## Relevant Details & Changed Files
- **Modified:**
  - `.claude/backend/README_Backend.md` (rewritten)
  - `.claude/backend/CRM_API_v1.md` (Gap Register)
  - `.claude/harness/harness.md` (decision log, package tree, Pass 0.1.3, 0.2.3 tabs, Phase 1, Pass 1.1–1.3, Pass 2.1, matrix)
  - `.claude/guardrails/guardrails.md` (module names, index list)
  - `.claude/skills/room-offline-first/SKILL.md`, `.claude/skills/jetpack-compose-ui/SKILL.md`
  - `CLAUDE.md`
- **Verification:** no source or build files changed, so no Gradle run is needed.
- **Open blockers:**
  - G-03: masked phone numbers
  - G-01: prod and WebSocket URLs
  - G-02: role catalogue
  - G-09: server-side call-log idempotency
