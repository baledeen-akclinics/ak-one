# AK Clinics Dialer — Backend Data Model & API Contract (CRM API v1 Aligned)

> **How to read this file**
> * **Part A — LIVE:** what the staging Swagger exposes today. Field-level truth lives in
>   `.claude/backend/CRM_API_v1.md` + `.claude/backend/swagger/*.json`; this file only summarizes it.
>   The app consumes **only** Part A.
> * **Part B — PROPOSED (`PENDING`):** extensions the dialer still needs. They are written in the CRM's own
>   conventions so the backend team can implement them directly. Each one maps to a Gap ID in `CRM_API_v1.md` §4.
>   **The app must not call a Part B endpoint until it appears in Swagger.**
> * Confirmed 2026-12-15: the Swagger topics (Auth, Leads, Procedure Categories, Campaign Leads, Countries) are the
>   complete live API.

---

## 0. Platform Conventions (Apply to Every Live and Proposed Endpoint)

| Concern | Convention |
| :--- | :--- |
| Backend | Laravel CRM + Passport OAuth2 (scope `mobile`), MySQL |
| Base URL | `stg`: `https://staging.akclinics.com/api/v1/` · `prod`: PENDING (G-01) |
| IDs | Auto-increment **integers** (`BIGINT UNSIGNED`). Kotlin `Long`. Only `client_call_uuid` is a client UUID string. |
| Envelope | `{ "status": bool, "code": int, "message": string, "data": object }` — success and error |
| Validation | `422` → `data.errors: { field: [msg] }`, `data.messages: [msg]` |
| Auth | `Authorization: Bearer <access_token>`; refresh via `POST /auth/refresh` (refresh-token **rotation**) |
| Access control | Spatie permissions (`permissions[]`) + `roles[]`; `is_super_admin` ⇒ full access |
| PII | `mobile` / `email` masked unless user has `leads.view-phone` / `leads.view-email` |
| Time | ISO-8601 with offset (`2026-04-16T11:00:00+05:30`); dates `YYYY-MM-DD`; durations `H:i:s` or whole seconds |
| Pagination | `?page=&per_page=` (≤ 100) → `data.meta { total, filtered, page, per_page, last_page }` |
| Rate limits | login 5/min/IP (+5/min/email+IP), refresh 10/min/IP, public masters 20/min/IP → `429` |

---

# PART A — LIVE CONTRACT (Swagger, 2026-12-15)

## A1. CRM Data Model as Exposed by the API

These are the CRM entities the API exposes, with field types as returned. The CRM owns the underlying tables;
the dialer never assumes columns that are not in a response.

### A1.1 `users` → `AuthUser`
| Field | Type | Notes |
| :--- | :--- | :--- |
| `id` | int | CRM user id |
| `name` | string | Display name |
| `email` | string | Login email |
| `is_super_admin` | bool | Full access when `true` |
| `is_active` | bool | Block app use when `false` |
| `roles` | string[] | e.g. Telecaller, Telecaller Team Lead (exact catalogue: G-02) |
| `permissions` | string[] | Effective permissions (direct + via roles) |

Permissions the dialer relies on: `today-calling-campaign.view`, `lead-lookup.view`, `leads.edit`,
`leads.view-phone`, `leads.view-email`.

### A1.2 `leads` → `Dump1LeadItem` (list) / `LeadLookupItem` (detail)
| Field | Type | In Dump1 | In Lookup |
| :--- | :--- | :---: | :---: |
| `id` | int | ✅ | ✅ |
| `name` | string | ✅ | ✅ |
| `mobile`, `mobile_country_code` | string? (masked) | `mobile` only | ✅ |
| `alternate_mobile`, `alternate_mobile_country_code`, `has_alternate_mobile` | string? / bool | — | ✅ |
| `email` | string? (masked) | ✅ | ✅ |
| `gender`, `city` | string? | ✅ | ✅ |
| `state_name`, `country_name`, `address`, `date_of_birth` | string? | — | ✅ |
| `lead_status` `{id,name}` / `lead_status_id`, `lead_status_name` | obj / int, string | obj | flat |
| `lead_stage` `{id,name}` / `lead_stage_id`, `lead_stage_name` | obj / int, string | obj | flat |
| `lead_owner` `{id,name}` / `lead_owner_name` | obj / string | obj | name only |
| `procedure_category` `{id,name}` / `procedure_category_name` | obj / string | obj | name only |
| `lead_source` / `lead_source_id`, `lead_source_name` | string / int, string | string | flat |
| `followup_date`, `created_at` | date-time? | ✅ | ✅ |
| `called_today`, `today_call_status` (`connected`/`not_connected`), `call_created_by` | bool / string? | ✅ | — |
| `description` | string? | — | ✅ |
| `is_opportunity_dump`, `is_opportunity_pool_unclaimed`, `exotel_calling_enabled` | bool | — | ✅ |

### A1.3 `lead_statuses` → `LeadStatusItem` (server master list, "grades")
`id` int · `name` string (e.g. `Grade 1: Not Contacted`) · `color` (`secondary|info|warning|primary|success|danger`) ·
`is_lost` bool · `max_followup_days` int? (null = uncapped / appointment-locked / unknown) ·
`followup_locked_to_appointment` bool.

### A1.4 `lead_call_logs` → written by `POST /leads/{lead}/call-logs`
Stored by the CRM with `called_by` = current user and `call_date` = server now. Writable fields (all from the request):
| Field | Type | Rule |
| :--- | :--- | :--- |
| `connection_status` * | `connected` \| `not_connected` | required |
| `call_summary` * | string | required |
| `call_duration` | `H:i:s` or whole seconds | stored as MySQL `TIME` |
| `lead_status` | int (`lead_statuses.id`) | updates the lead's status |
| `followup_date` | date-time | must be 10:00–19:00 and ≤ status `max_followup_days` |
| `procedure_category_id` | int | connected calls |
| `cost_given_to_lead`, `is_kd_case`, `potential`, `is_interested` | string? | enum values undocumented (G-10) |
| `appointment_id`, `appointment_status` | int? | may update an appointment |
| `tentative_procedure_date`, `expected_procedure_date`, `expected_patient_budget` | string / number | required when connected + Grade 6C (Potential) |
| `questionnaire_id`, `questionnaire_responses` | int? / object? | optional |
Side effects: the lead stage moves from Fresh to Calling Dump; lost statuses move it to Lost Lead; Intelli sync; Dump 1 cache cleared.
Response `data`: `call_log_id` int, `call_log` {} (untyped, G-08), `lead` `LeadLookupItem`.

### A1.5 Reference masters
* `procedure_categories` → `{ id, name }` (Hair Transplant, Hair Loss Treatments, Laser Hair Removal, Acne/Acne scar, Anti-aging Treatment, Others).
* `countries` → `{ name, country_code ("+91"), max_phone_length }`.

## A2. Live Endpoints (12)

| # | Method & Path | Auth / Permission | Dialer use |
| :--- | :--- | :--- | :--- |
| 1 | `POST /auth/login` | — | Login (`{email, password}`) |
| 2 | `POST /auth/refresh` | — | `TokenAuthenticator` (rotation) |
| 3 | `POST /auth/logout` | Bearer | Logout |
| 4 | `GET /auth/me` | Bearer | Session revalidation, roles/permissions |
| 5 | `GET /leads/today-calling/dump-1` | `today-calling-campaign.view` | **Agent's calling list** (replaces campaign lists) |
| 6 | `GET /leads/lookup?phone=` | `lead-lookup.view` | Inbound caller identification, search by phone |
| 7 | `GET /leads/lookup/{lead}/call-logs` | `lead-lookup.view` | Lead call-history timeline |
| 8 | `GET /leads/lead-statuses` | Bearer | Disposition / grade picker + follow-up rules |
| 9 | `POST /leads/{lead}/call-logs` | `leads.edit` \| `today-calling-campaign.view` \| `lead-lookup.view` | Post-call submit (call outcome + lead update) |
| 10 | `GET /procedure-categories` | public | Treatment-interest dropdown |
| 11 | `GET /countries` | public | Phone validation (`max_phone_length`) |
| 12 | `POST /campaign-leads` | `Auth-Key` | **Not used by the app** (website forms only) |

---

# PART B — PROPOSED EXTENSIONS (`PENDING` — for the backend team)

All Part B items follow §0 conventions: envelope, integer IDs, Bearer + `mobile` scope, permission-gated.

## B1. Auth & Profile Extensions (G-02, G-04, G-05)
* `POST /auth/login` — accept optional `device_id` (string, app-generated UUID). Bind the device to the user so a token works on one phone only.
* `GET /auth/me` — add to `data.user`:
```json
{
  "team": { "id": 12, "name": "Hair Transplant - Team A" },
  "reports_to_id": 7,
  "assigned_sim_number": "+919876543210",
  "app_role": "AGENT",
  "config": {
    "idle_timeout_seconds": 300,
    "heartbeat_interval_seconds": 25,
    "default_scheduler_delay_minutes": 5,
    "calling_start_time": "09:30",
    "calling_end_time": "19:30",
    "timezone": "Asia/Kolkata"
  }
}
```
`app_role` ∈ `AGENT | TEAM_LEADER | SUPERVISOR | QA | ADMIN`. Alternatively, publish the exact `roles[]` → role mapping.

## B2. Dialable Phone (G-03)
Preferred: grant `leads.view-phone` to agents for leads they own. Alternative: `GET /leads/{lead}/dial-number` → `data: { mobile, mobile_country_code, alternate_mobile, alternate_mobile_country_code }`, audit-logged server-side.

## B3. Lead Management (G-07)
* `GET /leads/{lead}` → `data.lead: LeadLookupItem` (owner-scoped; unmasked phone per B2).
* `POST /leads` (mobile) → create a lead for an unknown inbound caller: `{ name*, mobile*, mobile_country_code, procedure_category_id, description }` → `data.lead`.
* Status, follow-up and notes are updated through `POST /leads/{lead}/call-logs`. No separate `PUT` is needed unless the backend prefers one.

## B4. Call-Log Extensions (G-08, G-09)
Extend `POST /leads/{lead}/call-logs` with optional fields:
```json
{
  "client_call_uuid": "999e8400-e29b-41d4-a716-446655440099",
  "direction": "OUTBOUND",
  "dial_trigger": "MANUAL_TAP",
  "started_at": "2026-12-15T10:05:02+05:30",
  "ended_at": "2026-12-15T10:08:15+05:30",
  "duration_seconds": 185
}
```
* `direction` ∈ `OUTBOUND | INBOUND`; `dial_trigger` ∈ `MANUAL_TAP | AUTO_SCHEDULER | INCOMING`.
* **Idempotency:** a unique index on `client_call_uuid`. If the same UUID is sent again, return `200` with the existing `call_log_id` and no new row.
* Response adds `recording_upload_required: bool`.
* `POST /call-logs/batch` → `{ "calls": [ { "lead_id": 101, ...same fields } ] }` → `data: { synced: [{client_call_uuid, call_log_id}], failed: [{client_call_uuid, message}] }`.
* `POST /call-logs` (no lead): log calls from numbers that are not leads (`phone`, `direction`, `duration_seconds`, timestamps).
* Type the `call_log` / `call_logs[]` item: `id, connection_status, call_duration, call_summary, lead_status{id,name}, called_by{id,name}, call_date, direction, dial_trigger, has_recording`.
* Document enum values for `cost_given_to_lead`, `is_kd_case`, `potential`, `is_interested`, `appointment_status` (G-10).

## B5. Call Recordings (G-11, G-15)
* `POST /call-logs/{callLog}/recording` — `multipart/form-data`: `audio_file` (m4a/mp3/amr/aac/wav/ogg/3gp), `duration_seconds`. Response:
  `data: { recording_id, call_log_id, file_size_bytes, mime_type, safe_to_delete_local: true }`. Idempotent per `call_log_id`.
* `DELETE /call-logs/{callLog}/recording` — Admin/QA.
* `GET /call-logs?from=&to=&agent_id=&team_id=&lead_status_id=&has_recording=&page=&per_page=` — QA/TL/Supervisor/Admin audit list.
* `GET /call-logs/{callLog}/recording` → `data: { stream_url, expires_at, mime_type }`. The URL is short-lived and signed; the app streams it in-app only.
* Proposed table `call_recordings`: `id`, `call_log_id` (unique FK → `lead_call_logs.id`), `user_id`, `storage_key`, `file_size_bytes`, `mime_type`, `duration_seconds`, `uploaded_at`, `retention_until`.

## B6. Auto-Call Scheduler Queue (G-12)
Proposed table `scheduled_call_queue`: `id`, `user_id`, `lead_id`, `queue_type` (`YESTERDAY_BACKLOG|MISSED_INCOMING|REQUESTED_CALLBACK`), `sequence_order`, `delay_minutes`, `scheduled_for`, `status` (`PENDING|NOTIFIED|SNOOZED|COMPLETED|CANCELLED`), timestamps.
* `GET /scheduler/queue?status=PENDING` → `data.queue: [{ id, sequence_order, queue_type, delay_minutes, scheduled_for, status, lead: { id, name, mobile, mobile_country_code } }]`
* `POST /scheduler/queue` `{ lead_id, queue_type, delay_minutes }` → `data.item`
* `PUT /scheduler/queue/{item}` `{ status, delay_minutes }` → `data: { id, status, scheduled_for }`
* `DELETE /scheduler/queue/{item}` → `data: { id, status: "CANCELLED" }`
* Alternative: the server builds `YESTERDAY_BACKLOG` from Dump 1 rules (follow-up yesterday / not connected).

## B7. Agent Live Status & Teams (G-13)
Proposed tables: `agent_live_status` (`user_id` PK, `current_status`, `active_lead_id`, `battery_percent`, `last_heartbeat_at`, `status_since`), `agent_status_history` (`id`, `user_id`, `status`, `started_at`, `ended_at`, `duration_seconds`).
* `PUT /agents/status` `{ status, active_lead_id, battery_percent }` → `data: { status, updated_at }`
* `GET /agents/live-status?team_id=&status=` → `data: { summary: { total_agents, online, on_call, idle, offline }, agents: [{ user_id, name, team_name, current_status, active_customer_name, status_since, seconds_in_current_status, battery_percent }] }`
* `GET /teams` → `data.teams: [{ id, name, team_leader: {id,name} }]` (hierarchy-scoped)
* `status` ∈ `ONLINE | IDLE | ON_CALL | OFFLINE`. The server sets `OFFLINE` after 2 missed heartbeats (~55 s).

## B8. Performance KPIs (G-14)
* `GET /performance/me?period=TODAY|WEEK|MONTH` or `?from=YYYY-MM-DD&to=YYYY-MM-DD` → `data: { period, kpis: { total_calls_made, connected_calls, not_connected_calls, connect_rate_percent, total_talk_duration_seconds, average_talk_duration_seconds, pending_calls_cleared, customers_onboarded, high_value_clients_onboarded, total_revenue_onboarded, active_online_seconds, idle_seconds } }`
* `GET /performance/team?period=&team_id=` → `data: { period, team_totals: {...}, agent_breakdown: [{ user_id, name, total_calls_made, connected_calls, total_talk_duration_seconds, average_talk_duration_seconds, customers_onboarded, high_value_clients_onboarded }] }`
* "Onboarded" and "High-Value" must be defined in CRM terms (G-10): e.g. a specific grade, `potential`, or `expected_patient_budget` threshold.

## B9. WebSocket (G-01, G-13)
Endpoint `wss://{WS_HOST}/ws/dialer?token=<access_token>` (or Laravel Reverb/Pusher channel — backend's choice, must be documented).
Envelope: `{ "event", "message_id", "timestamp", "payload" }`. IDs inside payloads are integers.
* Client → Server: `PING { current_status, battery_percent, network_type }` every 25 s; `AGENT_STATUS_CHANGE { status, active_lead_id, active_phone_number, direction }`; `SUBSCRIBE_HIERARCHY_FEED { team_id }`.
* Server → Client: `PONG { server_time }`; `AGENT_STATUS_BROADCAST { user_id, name, previous_status, current_status, active_customer_name, status_since }`; `QUEUE_SYNC_REQUIRED { reason }`; `ERROR { code: "TOKEN_EXPIRED" | ..., message }`.
