# PC_DIALER_BUILD_BRIEF (part 2 of 3)

> Continued from: [PC_DIALER_BUILD_BRIEF.md](./PC_DIALER_BUILD_BRIEF.md)

**Requirements**
- Identify the inbound campaign by the SIM/number dialled (each SIM or DID mapped to a lead source, already in
  1.8.6). Optional IVR menu per campaign (exists).
- Routing: owner agent first if free (**CONFIRM**), then the campaign's top-10 priority agents in order, then any
  free agent in the campaign; ring each for `ring_next_sec` (default 20, setting); **auto-answer OFF for inbound**.
- Queue with music on hold while all agents are busy; max wait setting; play a "we'll call you back" message on timeout.
- Screen pop via `GET /leads/lookup?phone=` (CRM). Unknown numbers → "New caller" with Create Lead in wrap-up (8.3).
- **Missed-call callback:** every missed, abandoned or declined inbound call creates a callback item
  `{owner, phone, lead, campaign, first_missed_at, missed_count, attempts, status Pending→Attempted→Connected→Closed,
  close_reason}`. It enters the owner's auto-call queue with priority; closes automatically if the patient calls
  again and connects. TL can reassign or close with a reason; auto-reassign after X hours / owner offline (**CONFIRM**).
- Capture per inbound call: caller number, campaign/source, agent, queue wait, ring time, talk time, outcome
  (answered / missed / abandoned / declined), recording.

### 6.5 Recording to S3
- Record every connected call (inbound and outbound) from bridge start; play a short recording notice to the
  patient (exists: `sound:akd-recording-notice`).
- Background job (new module `server/recordings.js`): WAV → MP3 (`ffmpeg`, mono 32 kbps), upload with
  `@aws-sdk/client-s3` to `s3://<bucket>/recordings/yyyy/mm/dd/<callId>.mp3` with SSE encryption, verify with
  `HeadObject` (size + checksum), then set `calls.recording_s3_key`, then delete the local file. Retry with backoff;
  keep a queue table `recording_uploads(call_id, state, attempts, last_error)`.
- Playback: server returns a **5-minute pre-signed GET URL** only to allowed roles (agent: own calls; TL: own team;
  supervisor: their teams; QA/admin: all). No download button for agents. Log every playback in `audit`.
- Retention via an S3 lifecycle rule (**CONFIRM** days; current local default 180). IAM user may only
  `PutObject/GetObject/HeadObject` on that bucket prefix.
- Later (PENDING G-11): send the recording reference to the CRM call log.

### 6.6 Listen / Whisper / Barge
- Keep the existing ARI snoop/bridge implementation. Change permission: **TL → own team, supervisor/manager →
  agents under them (via `reports_to`), admin → all**. QA: listen only (**CONFIRM**).
- The superior's softphone rings to join; panel shows Listen / Whisper / Barge / Leave buttons on each live call.
- Every monitor action is audited. Agents are not notified (**CONFIRM** policy).

### 6.7 Post-call wrap-up form
- Opens automatically when the call ends; agent state = ACW; auto-close after the campaign's `wrapup_sec` or
  2 minutes offline (exists).
- Fields (map 1:1 to `POST /leads/{lead}/call-logs`): grade (`lead_status`, from `GET /leads/lead-statuses`,
  coloured), `call_summary` (required), `followup_date` (10:00–19:00, ≤ the grade's `max_followup_days`, disabled if
  `followup_locked_to_appointment`), treatment (`procedure_category_id` from `GET /procedure-categories`), and for
  grade 6C + connected: `tentative_procedure_date`, `expected_patient_budget`, `expected_procedure_date`.
  Optional: `cost_given_to_lead`, `is_kd_case`, `potential`, `is_interested` (enum values PENDING G-10).
- Show CRM 422 field errors inline. Save locally first, then sync (section 9.4).

---

## 7. Use case B — Reporting and live visibility

### 7.1 Hierarchy and scope (new)
- Add `users.reports_to` (user id) and keep `team`, `is_tl`. Scope rule: a user sees themselves + everyone below
  them in the tree; admin sees all; QA sees calls of all agents but no admin screens.
- Source of truth: **CONFIRM** whether the hierarchy lives in the CRM (then sync it) or is maintained in the dialer.

### 7.2 Live status board
- One card/row per agent: state (**Available, Ringing, On call + timer + patient name + direction, On hold,
  Wrap-up, Break + reason, Idle, Logged out**), time in state, calls today, talk time today, current campaign.
- **Idle** = logged in, available, no call and no panel activity for `idle_threshold_min` (**CONFIRM** 5 min).
- **Logged out** within ~60 s of the browser closing or the network dropping (SSE heartbeat; exists in 1.8 fixes).
- Colours from design tokens: available = success, on call = primary, idle = warning, break = info, logged out = gray.
- Filters: team, campaign, state. Click an agent → their timeline (`/api/timeline` exists) and live call controls.

### 7.3 Agent performance card
Periods: Today / This week / This month / Custom. Per agent, team roll-up, and comparison table.
- **Calls:** total, outbound, inbound, connected, not connected, connect rate = connected ÷ attempted × 100.
- **Talk:** total talk time, average talk time = total ÷ connected, total ring, hold and wrap-up time.
- **Inbound:** received, answered, missed, abandoned, answer rate, average ring/wait time.
- **Leads:** leads called (unique), **leads cleared**, **leads advanced to a next stage/grade** (**CONFIRM** which
  grade changes count), follow-ups due vs done.
- **Callbacks:** completed, still open, age of the oldest.
- **Business:** onboarded / converted, high-value (**CONFIRM** definitions, gap G-10), appointments, walk-ins (from
  CRM; the 1.8.6 conversion report reads CRM DB today — switch to API when available, else keep read-only).
- **Time:** logged-in time, available, on-call, idle, break (approved / unapproved), occupancy %.
- Built from `calls` + `agent_events` (+ CRM for conversions). Cache per `report_cache_sec`. CSV export by role.

### 7.4 Campaign dashboard
Per campaign / lead source, live and by date range: leads in dump, leads left today, dialled, connected, connect
rate, abandon rate, average wait (inbound), agents logged in / on call, appointments, conversions, SIM usage.

### 7.5 Existing reports to keep
Hourly, call-to-call gaps, grades, QA scores, SIM-wise, audit — all with CSV export, hierarchy-scoped.

---

## 8. Use case C — Lead creation and distribution

### 8.1 Global dump
- Every new lead without an owner goes to the **global dump** (a dialer view over `leads` with
  `assigned_user_id IS NULL`). Sources:
  1. **CRM push** (preferred): CRM calls `POST /api/ext/leads` (API key, idempotent on `crm_lead_id`) when a lead is
     created. **PENDING** — needs the CRM team to add a webhook.
  2. **Pull fallback:** poll the CRM every few minutes. **PENDING** — no "new leads since" endpoint exists yet;
     Dump 1 only returns leads visible to the account.
  3. Morning import of follow-ups (exists, but via DB — move to `GET /leads/today-calling/dump-1`).
  4. CSV upload by admin (exists).
- Dedupe by normalised phone (E.164, `+91` default, rules from `GET /countries`).

### 8.2 Assignment to agent dumps
- Rule engine (new `server/assign.js`), per campaign/lead source, run on every new lead:
  1. Returning patient → previous owner if active.
  2. Eligible agents = active, logged in today, in the campaign, under daily cap.
  3. Order by agent **priority tier**, then **seniority**, then **fewest open leads** (round-robin tie-break).
  (**CONFIRM** the rules and whether the CRM already auto-assigns — if the CRM assigns owners itself, the dialer
  must follow the CRM and not reassign.)
- Manual: TL/supervisor screen to move single or bulk leads between global dump and agent dumps, with audit.
- The new owner must be written back to the CRM — **PENDING** (no owner-update endpoint in Swagger).

### 8.3 Create lead for a new inbound caller
- When an unknown number calls and the agent talks, the wrap-up form shows **Create Lead**: phone (pre-filled,
  normalised), name, gender, city, treatment (procedure category), lead source (default = inbound campaign's source),
  notes. Then the call log is saved against the new lead.
- CRM `POST /leads` + `GET /lead-sources` are **PENDING (gap G-07)**. Until then: store as a local lead with
  `crm_state='pending_create'`, show it in a "Pending CRM sync" list, and sync automatically once the endpoint exists.
- Never call `POST /campaign-leads` (website-only, needs the site secret).

---

## 9. CRM API contract (authoritative: `.claude/backend/CRM_API_v1.md` in the Android repo)

### 9.1 Transport
- Base: `https://staging.akclinics.com/api/v1/` (prod PENDING). Envelope on every response:
  `{ "status": true, "code": 200, "message": "…", "data": {…} }`; errors `status:false`; 422 →
  `data.errors {field:[msg]}`. IDs are integers. Permission-gated (Spatie names), `is_super_admin` = full access.
- Auth (Laravel Passport): `POST /auth/login {email,password}` → `access_token, refresh_token, expires_in (3600),
  user`; `POST /auth/refresh {refresh_token}` (**rotates** — store the new one); `POST /auth/logout`; `GET /auth/me`.
  Login rate limit 5/min per IP/email.

### 9.2 Endpoints you may call
- `GET /leads/today-calling/dump-1` — paged (`per_page ≤ 100`), filters `lead_owner_id, lead_status_id,
  procedure_category_id, call_status, sort_by, followup_date_from/to, created_at_from/to, phone, q`.
- `GET /leads/lookup?phone=` (≥ 8 digits) and `GET /leads/lookup/{lead}/call-logs`.
- `GET /leads/lead-statuses` — grades with `color, is_lost, max_followup_days, followup_locked_to_appointment`.
- `POST /leads/{lead}/call-logs` — save the call outcome (fields in 6.7). Returns `call_log_id` and the updated lead.
- `GET /countries`, `GET /procedure-categories` (public).

### 9.3 Identity model (decision needed, recommend option 1)
1. **Users log in to the dialer with their CRM email/password** (dialer calls `/auth/login`, keeps the agent's
   token server-side, maps `user.id` → `users.crm_user_id`, roles/permissions → dialer role). Call logs are then
   written as the real agent. Remove the local default accounts.
2. Or one **service account** for all CRM writes (simpler, but every call log shows the same author).

### 9.4 Sync rules
- **Write locally first, then sync.** Each call gets a stable `calls.id`; a `crm_sync` outbox table holds pending
  writes; retry with backoff; never send the same call twice (mark `crm_state=synced` with `call_log_id`).
- Replace every direct MySQL statement in `crm.js` with API calls; keep a **dry-run** mode that logs the request
  body instead of sending it (useful for the week-long comparison in Phase 3).
- Redact phone numbers and tokens in logs.

### 9.5 Gaps that block parts of this plan (ask the CRM team)
G-03 unmasked phone for dialling · G-07 create lead + lead sources · owner update / assignment endpoint ·
new-lead webhook or "since" query · G-09/G-18 call events for calls without a lead (missed/unknown) with an
idempotency key · G-10 enum values and KPI definitions · G-11 recording reference on a call log ·
G-13 live status in the CRM (optional) · G-20 reports in the CRM (optional) · G-21 QA scorecards (optional — the
dialer already has QA).

---

## 10. New dialer-side API (for the CRM and other systems)

All under `/api/ext/*`, authenticated by `X-Api-Key` (stored hashed in settings, rotatable), JSON in/out,
same envelope style as the CRM:
- `POST /api/ext/leads` — new lead from CRM `{crm_lead_id, name, phone, source, procedure, owner_crm_user_id?}`;
  idempotent on `crm_lead_id`.
- `POST /api/ext/call` — click-to-call from CRM `{crm_lead_id, agent_crm_user_id}` → `{call_id}` or 409 if the
  agent isn't free.
- `GET /api/ext/agents` — live state of each agent (for a CRM widget).
- `GET /api/ext/calls/{id}` — call result, durations, recording availability.

---

## 11. Build phases (each ends with a Definition of Done)

**Phase 0 — Repo, laptop and cleanup (2–3 days)**
- New git repo from the 1.8.6 code (company permission first). Branch per phase; small commits.
- Laptop: Node.js 22 LTS, Git, VS Code (ESLint, SQLite Viewer, REST Client), Bruno or Postman, WSL2 + Ubuntu 24.04
  with Asterisk 22 for local tests, MicroSIP, USB headset, DB Browser for SQLite, AWS CLI, ffmpeg.
- Move secrets/config to `.env` (`AKD_DATA`, ARI credentials, CRM base URL, AWS keys, API key); add `.gitignore`.
- Remove default passwords from code and README (force first-login password change at minimum).
- Add `node --test` with a first test suite (dialling safety rules, state machine), ESLint, a GitHub Actions job.
- **DoD:** `npm test` passes; app starts in Simulator mode; no secrets in the repo.

**Phase 1 — Telephony proof on the real gateway (~1 week, with a telecom engineer)**
- Record gateway make/model/firmware; register each SIM port to Asterisk (PJSIP); mark the 2 international SIMs;
  set A-law; close SIP/ARI ports to the internet (LAN only, firewall).
- Generate Asterisk config with `install/asterisk/generate-config.js` updated to the real port count.
- **DoD:** with MicroSIP, one outbound call to a test mobile and one inbound call to a SIM number both work with
  two-way audio; then the same calls work via ARI from the dialer with recording.

**Phase 2 — Use case A: Calling (2–3 weeks)**
- Agent-first originate; click-to-call; progressive session with preview; lead-order setting; hang-up cause mapping;
  inbound ring-next with notifications and auto-answer off; missed-call callbacks; recording → S3; scoped monitor.
- **DoD:** on the real gateway with 2 agents: 20 outbound and 10 inbound calls, every result type seen at least
  once, recordings in S3 and deleted locally, TL barges into a team call, all safety-rule tests pass.

**Phase 3 — CRM link (1–2 weeks)**
- CRM login + token refresh; Dump 1 as the agent list; lookup screen pop; wrap-up → `POST /leads/{lead}/call-logs`
  via the outbox; remove all direct MySQL writes.
- **DoD:** one week in dry-run with a daily comparison against what agents entered by hand; then live with zero
  duplicates and zero lost call logs.

**Phase 4 — Use cases B and C (2 weeks)**
- `reports_to` hierarchy; live board; performance card; campaign dashboard; inbound and missed-call ageing reports;
  global dump; assignment engine; manual reassign; Create Lead (pending-sync until G-07 lands).
- **DoD:** TL/supervisor/admin each see exactly their scope; KPI numbers match a hand count on a test day.

**Phase 5 — Pilot and hardening (1–2 weeks)**
- 3–5 agents, progressive only, one week. HTTPS (Caddy or nginx with an internal certificate), nightly SQLite
  backup to S3, alerts for SIM/gateway offline and recording-upload backlog, runbook for the support person.
- **DoD:** a full pilot week with no lost calls or logs; then roll out to the floor team by team.

Rough total: 9–11 weeks. These are estimates, not commitments.

---

## 12. Non-functional requirements
- **Reliability:** a dialer crash must not drop live calls silently; restart recovers state (1.8 has crash
  recovery — keep and test it). Health endpoint monitored.
- **Performance:** panel updates < 1 s; click-to-call to agent ring < 3 s; T40 profile limits respected.
- **Security:** HTTPS only; sessions expire; role + hierarchy checks on every endpoint (server-side, not just UI);
  API keys hashed; SIP/ARI never exposed to the internet; audit log for logins, monitor, playback, reassignments,
  settings changes.
- **Privacy:** patient phone numbers masked in UI for roles without need; never in logs; recordings encrypted at rest
  and accessible only via short-lived signed URLs.
- **Compliance (India):** calling hours, DNC list, recording notice, operator rules for SIM-based bulk calling;
  predictive dialling only with written operator approval.


> Continued in: [PC_DIALER_BUILD_BRIEF-part-3.md](./PC_DIALER_BUILD_BRIEF-part-3.md)
