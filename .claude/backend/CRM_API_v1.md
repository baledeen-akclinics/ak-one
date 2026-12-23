# AK Clinics CRM API v1 — Live Contract (Authoritative) & Gap Register

> **Source:** Swagger UI `https://staging.akclinics.com/api/documentation/` → OpenAPI 3.0.0 JSON
> `https://staging.akclinics.com/docs?api-docs.json` ("AK Clinics CRM API" `1.0.0`).
> **Snapshot:** `.claude/backend/swagger/crm-api-v1.stg.2026-12-23.json` (captured 2026-12-23; the
> 2026-12-15 snapshot is kept for history). 2026-12-23 change: +7 endpoints (§3.4 Agent Status, §3.5 User
> Breaks), +6 schemas; the 12 earlier endpoints and their schemas are unchanged.
> Re-fetch and diff at the start of every Pass that consumes the API: `node .claude/scripts/swagger-diff.mjs`.

## 0. Contract Precedence (Read First)

1. **This file + the Swagger snapshot are the ONLY consumable backend contract.** Use field names, types,
   paths and enums verbatim.
2. `.claude/backend/README_Backend.md` is the **target / proposed** contract. Any endpoint, field, or
   WebSocket event that appears there but **not** here is `PENDING`: do **not** call it, and do **not**
   invent a substitute. Build the client-side layer behind a repository interface and wire it only once the
   endpoint appears in Swagger (see §4 Gap Register).
3. If this file and the Swagger snapshot disagree, the newer Swagger wins — update this file.

## 1. Environments & Transport

| Flavor | Label | App ID | REST Base URL (`BASE_URL`) | WebSocket URL (`WS_URL`) | Swagger JSON (`SWAGGER_URL`) |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `stg` | STG | `com.akclinics.dialer.stg` | `https://staging.akclinics.com/api/v1/` | `""` **PENDING** (not exposed) | `https://staging.akclinics.com/docs?api-docs.json` |
| `prod` | PROD | `com.akclinics.dialer` | `""` **PENDING** (G-01) | `""` **PENDING** | `""` **PENDING** |

* Values live only in `app/build.gradle.kts` `productFlavors` as `BuildConfig` fields. An empty string means
  "not provided yet": `NetworkModule.requireBaseUrl()` fails fast with the G-01 message instead of guessing a host.
  When the prod URL arrives, change only its `buildConfigField` line (and this table).
* `SWAGGER_URL` is for debug tooling / reference only; the app never fetches it at runtime.

* Backend stack: Laravel + Passport (OAuth2 personal/password tokens). Access token default `expires_in = 3600`.
* Auth header: `Authorization: Bearer <access_token>`. Mobile tokens carry scope `mobile`.
* Permission-gated (Spatie-style permission names), not role-gated. See §3.
* **IDs are integers** (`lead`, `user`, `call_log_id`, `lead_status`), not UUIDs.

## 2. Response Envelope (Every Endpoint)

```json
{ "status": true, "code": 200, "message": "Human readable", "data": { } }
```
* Error (`401/403/404/429/500`): `{ "status": false, "code": 4xx, "message": "...", "data": {} }`
* Validation (`422`): `data.errors` = `{ "<field>": ["msg", ...] }`, `data.messages` = `["msg", ...]`.
* Client rule: unwrap `data` in the data layer; map `status=false` / non-2xx into `ApiResult.HttpError(code, message)`
  and expose `422` field errors to forms.

## 3. Endpoints Available (19)

### 3.1 Auth (`/auth/*`)
| Method & Path | Auth | Request | `data` on success | Notes |
| :--- | :--- | :--- | :--- | :--- |
| `POST /auth/login` | none | `{ email*, password* }` | `access_token*, refresh_token*, token_type*, expires_in*, user*: AuthUser` | 401 bad creds, 422, **429 (5/min/IP & 5/min/email+IP)**, 500 |
| `POST /auth/refresh` | none | `{ refresh_token* }` | `access_token*, refresh_token*, token_type*, expires_in*` | **Rotation:** old refresh token revoked. 401 invalid/expired, 429 (10/min/IP) |
| `POST /auth/logout` | Bearer | — | `{}` | Revokes access + refresh tokens |
| `GET /auth/me` | Bearer | — | `user: AuthUser` | Replaces proposed `GET /users/me` |

`AuthUser` = `id* (int), name*, email*, is_super_admin* (bool), is_active* (bool), roles* [string], permissions* [string]`.
`is_super_admin = true` ⇒ treat as full access (same as web).

### 3.2 Leads
| Method & Path | Permission (any of) | Purpose |
| :--- | :--- | :--- |
| `GET /leads/today-calling/dump-1` | `today-calling-campaign.view` | Agent's "Today Calling — Dump 1" queue (paged) |
| `GET /leads/lookup?phone=` | `lead-lookup.view` | Org-wide lookup by phone (≥ 8 digits, most recent match) |
| `GET /leads/lookup/{lead}/call-logs?page=&per_page=` | `lead-lookup.view` | Paged call history of a lead |
| `GET /leads/lead-statuses` | scope `mobile` | Lead status master (grades) for the call-log form |
| `POST /leads/{lead}/call-logs` | `leads.edit` / `today-calling-campaign.view` / `lead-lookup.view` | Save call outcome + update lead |

**Dump 1 query params:** `page, per_page (≤100), lead_owner_id, lead_status_id, procedure_category_id,
call_status (connected|not_connected), sort_by (priority|followup_asc|followup_desc|created_asc|created_desc|name_asc|name_desc),
followup_date_from/to, created_at_from/to (date), phone, q`. Server rules: stage Fresh Lead / Calling Dump, follow-up null or
today/yesterday, no pending appointment, lost excluded, owner hierarchy visibility.
`Dump1LeadItem` = `id*, name*, gender, mobile, email, city, created_at, followup_date, lead_stage{id,name},
lead_status{id,name}, lead_owner{id,name}, procedure_category{id,name}, lead_source, call_created_by, today_call_status, called_today`.
List `meta` = `total, filtered, page, per_page, last_page`.

**`LeadLookupItem`** = `id*, name*, mobile, mobile_country_code, alternate_mobile, alternate_mobile_country_code, email, city,
state_name, country_name, address, gender, date_of_birth, lead_source_id/name, lead_status_id/name, lead_stage_id/name,
is_opportunity_dump, is_opportunity_pool_unclaimed, procedure_category_name, lead_owner_name, followup_date, created_at,
description, exotel_calling_enabled, has_alternate_mobile`.

> ⚠️ **PII masking:** `mobile` / `email` are masked (PhoneMask) unless the user holds `leads.view-phone` /
> `leads.view-email`. A masked number **cannot be dialed** — see Gap G-03.

**`LeadStatusItem`** = `id*, name* ("Grade 1: Not Contacted"), color* (secondary|info|warning|primary|success|danger),
is_lost*, max_followup_days (null = uncapped), followup_locked_to_appointment*`.

**`POST /leads/{lead}/call-logs` request (`LeadCallLogStoreRequest`):**
`connection_status* (connected|not_connected), call_summary*, call_duration ("H:i:s" or whole seconds), lead_status (int id),
followup_date (ISO date-time +05:30), procedure_category_id, cost_given_to_lead, is_kd_case, potential, is_interested,
appointment_id, appointment_status, tentative_procedure_date, expected_patient_budget, expected_procedure_date,
questionnaire_id, questionnaire_responses{}`.
Server rules: follow-up must be **10:00–19:00** and ≤ status `max_followup_days`; Grade 6C (Potential) + connected requires
`tentative_procedure_date`, `expected_patient_budget`, `expected_procedure_date`. Response `data`: `call_log_id (int), call_log {}, lead: LeadLookupItem`.

### 3.3 Reference / Public
| Method & Path | Auth | Notes |
| :--- | :--- | :--- |
| `GET /countries?q=` | public | `name, country_code ("+91"), max_phone_length` — feeds `PhoneNormalizer` validation |
| `GET /procedure-categories?q=` | public | `id, name` — feeds disposition "treatment interest" dropdown |
| `POST /campaign-leads` | `Auth-Key` (website secret) | **Website forms only — the app must NOT call this** (no site secret on devices) |

### 3.4 Agent Status (added 2026-12-23)
| Method & Path | Auth | Request | Responses | Notes |
| :--- | :--- | :--- | :--- | :--- |
| `GET /agent/status` | Bearer | — | 200 "Current status retrieved", 401 | Current live status of the signed-in agent |
| `PUT /agent/status` | Bearer | `{ status* (string, e.g. "on_call"), meta (object, nullable) }` | 200, 401, 422 | Values per description: `idle \| ringing \| on_call \| wrap_up \| offline`. Broadcast to the CRM live-agents board via **Laravel Reverb** |
| `POST /agent/heartbeat` | Bearer | — | 200 "Heartbeat accepted", 401 | Touches `last_seen_at`; creates an `idle` status row if none exists |

> ⚠️ All three responses are **untyped** in Swagger (no `data` schema), `status` is a free string (no `enum`),
> and `meta` has no defined keys. Status values are lowercase and differ from the harness FSM
> (`ONLINE / IDLE / ON_CALL / OFFLINE`). See G-13 and G-23 before building on these.

### 3.5 User Breaks (added 2026-12-23)
| Method & Path | Auth | Request | `data` on success | Errors |
| :--- | :--- | :--- | :--- | :--- |
| `GET /user-breaks/reasons` | Bearer | — | `break_reasons: [UserBreakReasonItem]` | 401 |
| `GET /user-breaks/current` | Bearer | — | `has_active_break (bool), break: UserBreakItem \| null` | 401 |
| `POST /user-breaks/start` | Bearer | `UserBreakStartRequest { break_reason* (string, a reason `value`) }` | `break: UserBreakItem` | 401, **422 already on break** / validation |
| `POST /user-breaks/end` | Bearer | — | `break: UserBreakItem` | 401, **422 no active break** |

* `UserBreakReasonItem` = `value* ("tea_break"), label* ("Tea Break"), max_duration_minutes (int, nullable)`.
  Reasons come from server `constants.user_break_reasons` (same list as the web break modal) — never hardcode them.
* `UserBreakItem` = `id* (int), break_reason* (string), break_reason_label (string), start_time* (date-time),
  end_time (date-time, nullable), is_active* (bool)`.
* Errors use the common `ApiErrorResponse` envelope (§2). Same server rules as web `POST /user-breaks/start|end`.

## 4. Gap Register — Harness Needs vs. Swagger (status as of 2026-12-23)

| ID | Needed by | Requirement | Swagger status |
| :--- | :--- | :--- | :--- |
| G-01 | Pass 0.1 | **Prod REST base URL** and **WebSocket URL** (stg + prod) | Missing |
| G-02 | Pass 0.2 | Role catalogue: exact `roles[]` strings for Agent / Team Leader / Supervisor / QA / Admin, or permission names to route on | Missing (QA role not documented) |
| G-03 | Pass 1.2/1.3 | **Unmasked dialable phone** for assigned leads (`leads.view-phone` for agents, or a dedicated dial endpoint) | Masked by default |
| G-04 | Pass 0.2 | Runtime config (`idle_timeout_seconds`, `heartbeat_interval_seconds`, `default_scheduler_delay_minutes`, calling hours) — proposed in `GET /users/me` | Missing on `/auth/me` |
| G-05 | Pass 0.2 | Device binding (`device_id` on login / `X-Device-Id`), `team_id`, `team_name`, `assigned_sim_number` on user | Missing |
| G-06 | Pass 1.1 | Campaigns (`GET /campaigns`, `/campaigns/{id}/leads`) | **Closed 2026-12-15:** Swagger confirmed complete; Today Calling Dump 1 is the agent list (no campaigns) |
| G-07 | Pass 1.2/2.1 | Create lead for unknown inbound caller (`POST /leads`, server-side auto-assignment, phone dedupe) + `GET /lead-sources` master; optional `GET /leads/{id}`. **Priority raised 2026-12-16:** agents add leads manually for new inbound callers | Partial: detail via `leads/lookup`; status/follow-up updates via `POST leads/{lead}/call-logs`; create + lead-source master still missing |
| G-08 | Pass 1.2 | Typed schema for call-log history items (`call_logs[]` is untyped `{}`) | Partial |
| G-09 | Pass 2.1 | Call-log **idempotency key** (`client_call_uuid`), `direction`, `dial_trigger`, `started_at`, `ended_at`, `is_connected`, `duration_seconds`; **batch** endpoint; disposition/notes update on existing log (`PUT /calls/{id}`); logging of **unknown-number** calls (no lead id) | Partial (`POST /leads/{lead}/call-logs` only) |
| G-10 | Pass 2.1 | Enum values for `cost_given_to_lead`, `is_kd_case`, `potential`, `is_interested`, `appointment_status`; KPI definitions of **Onboarded** and **High-Value** in CRM terms (grade / `potential` / `expected_patient_budget`). The disposition UI uses CRM grades directly (decided) | Missing (enums + KPI definitions) |
| G-11 | Pass 2.2 | Recording upload `POST /calls/{id}/recording` with `safe_to_delete_local`, and admin `DELETE` | Missing |
| G-12 | Pass 3.x | Scheduler queue CRUD (`/scheduler/queue`) — backlog + missed incoming + requested callbacks | Missing |
| G-13 | Pass 4.x | `PUT /agents/status`, `GET /agents/live-status`, WebSocket (`PING/PONG`, `AGENT_STATUS_*`, `QUEUE_SYNC_REQUIRED`, `ERROR`) | **Partial (2026-12-23):** own status `GET/PUT /agent/status` + REST `POST /agent/heartbeat` are live (§3.4; singular `agent`, untyped responses). Still missing: `GET /agents/live-status` (team board), `active_lead_id` / `battery_percent` fields, typed responses, and the WebSocket (server uses Laravel Reverb — URL, channel and auth still unknown) |
| G-14 | Pass 5.x | `GET /performance/me`, `GET /performance/team` (incl. teams list for selector) | Missing |
| G-15 | Pass 6.1 | QA: list/filter calls with recordings (date / agent / team / lead source / direction / call type / evaluated) and authenticated playback `file_url` | Missing |
| G-16 | Pass 0.2 | Logout semantics for presence (`OFFLINE`) and FCM token | Not required now (no FCM — decision 2026-12-15) |
| G-17 | Pass 2.1 | Server follow-up window 10:00–19:00 vs harness calling window 09:30–19:30 — confirm both | Needs confirmation |
| G-18 | Pass 2.1 | **Telephony call events** for every call incl. missed / rejected / blocked / unknown number: `POST /call-events/batch`, idempotent on `client_call_uuid`, fields `call_type`, `ring_started_at`, `answered_at`, `ring_duration_seconds` (`README_Backend.md` B10) | Missing (added 2026-12-16) |
| G-19 | Pass 3.1 | **Missed-call ownership & follow-up** on the scheduler queue: `owner_user_id`, `followup_status`, `attempt_count`, `missed_count`, `close_reason`, server-side reassignment + `QUEUE_SYNC_REQUIRED { reason: REASSIGNED }` (B6.1) | Missing (added 2026-12-16) |
| G-20 | Pass 5.1–5.3 | Inbound KPIs on `/performance/*` and reports `GET /reports/inbound`, `/reports/missed-calls`, `/reports/lead-outcomes` (calls → appointments → walk-ins → conversions → revenue) (B8, B11) | Missing (added 2026-12-16) |
| G-21 | Pass 5.1 / 6.1 | **QA evaluation scorecards**: active scorecard, create evaluation, list, agent acknowledge / dispute; QA role permissions (B12) | Missing (added 2026-12-16) |
| G-22 | CRM web | Data export CSV / XLSX (`POST /exports`, `GET /exports/{id}`) — **not consumed by the Android app** (B13) | Missing (added 2026-12-16) |
| G-23 | Pass 4.2 | **Presence vocabulary:** server `status` is `idle \| ringing \| on_call \| wrap_up \| offline` (free string, no enum); harness FSM is `ONLINE \| IDLE \| ON_CALL \| OFFLINE`. Need: an `enum` in Swagger, the mapping (is "ONLINE" = `idle`? when to send `ringing` / `wrap_up`?), allowed `meta` keys, and the server offline timeout for missed heartbeats | Needs confirmation (added 2026-12-23) |
| G-24 | Product | **Agent breaks** (`/user-breaks/*`, §3.5) are live but no Pass covers them yet. Decide: which Pass owns the break UI, how a break maps to presence (pause auto-dial? status?), and whether `max_duration_minutes` triggers a local reminder | Needs product decision (added 2026-12-23) |

When a gap closes: update its row, update the harness coverage matrix (`harness.md` §3), and re-snapshot the Swagger.
