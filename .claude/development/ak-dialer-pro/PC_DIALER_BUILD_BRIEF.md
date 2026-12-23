# AK Clinics PC Dialer — Build Brief and Full Context

> **Who this is for:** an AI coding assistant (or developer) starting work on the AK Clinics PC dialer.
> Read this whole file before writing code. It is the single source of context: business goal, hardware,
> existing code, CRM contract, the three use cases, the build phases and the rules of work.
> Written 2026-12-18. Facts about the code were read from AK Dialer Pro 1.8.6; nothing was run.

---

## 0. How to use this brief

1. Read sections 1–5 for context, 6–8 for what to build, 9–10 for the contracts, 11–13 for how to work.
2. Start with **Phase 0** (section 11). Do not jump to later phases: each phase ends with a test that must pass.
3. Anything marked **PENDING** depends on something the CRM team or the clinic has not delivered yet.
   Build it behind an interface, keep it switched off, and never invent the missing endpoint or field.
4. Anything marked **CONFIRM** is an assumption that the product owner must confirm (section 15).

---

## 1. The product in one page

**AK Clinics** (hair, skin and cosmetic clinics, India) runs a sales floor of Patient Advisors ("agents") who call
leads from Google Ads, Meta Ads and the website, book consultations and follow up. Today they:

- read leads in the in-house **CRM web app**,
- dial by hand on company phones,
- then retype the outcome, notes and follow-up date into the CRM.

Result: lost calling time, missed follow-ups, missed inbound calls nobody calls back, no live view of who is
working, no reliable talk-time data, and no central call recordings.

**We are building a PC-based calling platform** that fixes this, by **forking and changing AK Dialer Pro 1.8.6**,
a self-hosted Node.js dialer the company already has. Agents work in **Chrome/Edge on a desk PC with a USB headset**.
Calls go through the clinic's **GSM gateway SIMs**, switched by **Asterisk** on the clinic's **Dell T40 server**.
The **CRM stays the master copy** of leads, owners, statuses and follow-ups; the dialer reads from it and writes
call results back through its REST API.

The platform must deliver **three use cases**:

- **A. Calling** — click-to-call, automatic calling, inbound routing, live call status, recording to S3,
  listen/whisper/barge, post-call wrap-up synced to the CRM.
- **B. Reporting and live visibility** — live agent status board, agent performance card, campaign dashboard,
  inbound/missed-call reports.
- **C. Lead creation and distribution** — global dump of new leads, assignment to agent dumps by rules,
  create-lead for unknown inbound callers.

---

## 2. Glossary

- **Agent / Patient Advisor:** frontline caller. **TL:** Team Leader (manages one team). **Supervisor / Manager:**
  oversees several TLs. **QA:** quality team, reviews recordings. **Admin:** full access.
- **Lead / Patient:** a prospective customer in the CRM. Has an owner (agent), a status (**grade**, e.g.
  "Grade 1: Not Contacted", "Grade 6C: Potential"), a stage, a lead source and a follow-up date.
- **Lead source / Campaign:** where the lead came from (Google Ads, Meta – Hair Transplant, Website…). There are
  about **21 inbound campaigns** (each tied to a lead source / phone number). In the dialer, a "campaign" is also a
  calling configuration (mode, hours, retries, caller SIMs).
- **Dump:** a pool of leads. **Global dump** = unassigned new leads. **Agent dump** = leads owned by one agent.
  The CRM's **Today Calling — Dump 1** is the agent's daily work list (fresh leads + follow-ups due).
- **Connected call:** the patient answered and talk time > 0 s. **Not connected:** no conversation.
- **Disposition / wrap-up:** the outcome form after a call (grade, summary, follow-up date, treatment…).
- **Wrap-up time / ACW:** after-call work time while filling the form.
- **Progressive dialling:** dial one lead per free agent, after a short preview. **Predictive:** dial more numbers
  than free agents, betting some won't answer (risky on SIMs — see 6.2).
- **Listen / Whisper / Barge:** a superior hears a live call silently / talks only to the agent / joins all parties.
- **SIM port:** one SIM slot on the GSM gateway = one simultaneous call.

---

## 3. Hardware, network and people (current state)

- **Server:** Dell PowerEdge T40 (Xeon E-2224G, 4 cores, 16 GB RAM, SATA disks), already at the clinic.
  AK Dialer Pro ships a `t40` install profile (line cap 80, A-law, HDD-tuned SQLite, nightly MP3 compression,
  storage on a third disk `/srv/akd-storage`).
- **GSM gateway(s):** the business reports **19 SIMs for national calling + 2 SIMs for international calls**.
  AK Dialer Pro's docs assume **2 gateways × 32 ports (64 SIMs)**. **CONFIRM make, model and port count** before
  any telephony work (common makes: Dinstar, Synway, Yeastar, OpenVox). The gateway must let each SIM port register
  to Asterisk as its own SIP account.
- **Capacity rule:** one SIM = one call at a time. With 19 SIMs the floor can never have more than 19 simultaneous
  national calls, inbound and outbound combined.
- **Agents:** about 19–30 on the floor (the dialer is sized for 60), 7 Team Leaders, supervisors, QA, admin.
- **CRM:** Laravel + Passport web app. Staging API `https://staging.akclinics.com/api/v1/`, prod URL **PENDING**.
- **Cloud:** AWS S3 (region `ap-south-1`, Mumbai) for recordings — **CONFIRM account and bucket**.

---

## 4. Related work (so you don't duplicate or break it)

- **Android app** (`C:\Users\visha\StudioProjects\ak-one`, package `com.akclinics.dialer`): a separate track that
  solves the same problem on agents' own phone SIMs (Phase 0 done: flavors `stg`/`prod`, login). It cannot do
  listen/barge, routing or reliable central recording — which is why this PC platform exists.
  **Do not change Android code from this project.** Both products share the same CRM, so keep CRM usage compatible.
- Useful specs in that repo (read-only for you):
  - `README.md` — business requirements, roles, KPIs, flows, business rules.
  - `.claude/backend/CRM_API_v1.md` — the **authoritative live CRM API contract** and Gap Register.
  - `.claude/backend/README_Backend.md` — the *proposed* (not yet built) CRM endpoints.
  - `.claude/roadmap/FUTURE_CONTACT_CENTRE.md` — IVR, queues, routing, barge (the scope this PC dialer covers).
  - `.claude/design/design-tokens.json` — colours, radii, font (use for the PC panel too).
- Earlier explainer artifacts (claude.ai): "CRM gateway dialer plan" and "GSM dialer build plan".

---

## 5. The existing AK Dialer Pro 1.8.6 code (your starting point)

Location: `AK_Dialer_Pro_v1.8.6/ak-dialer-pro` (same code as GitHub `baledeen-akclinics/ak-dialer-pro`,
2 upload commits, no history, no tests, `package.json` licence `UNLICENSED`).

### 5.1 Stack
- **Node.js ≥ 22.5**, no web framework (plain `http` server), **built-in `node:sqlite`** (`DatabaseSync`),
  one DB file `data/akdialer.db` (WAL mode). Only optional dependency: `mysql2`.
- Front end: vanilla JS + one HTML page (`public/index.html`, `app.js`, `msg.js`, `userwise.js`, `activity.js`,
  `style.css`, Inter font files). Live updates by **Server-Sent Events** (`/api/stream`).
- About 3,500 lines in total. Data dir from `AKD_DATA` env (default `./data`), with `recordings/` and `backups/`.

### 5.2 Server modules (`server/`)
- `index.js` (~540 lines): HTTP router, about 40 routes under `/api/*` — login/signout/me/password, agent actions
  (`/api/agent/*`), supervisor actions (`/api/sup/*`, incl. `/api/sup/monitor`), campaigns, leads, users, DNC,
  calls, QA, settings, GSM, telephony, timeline, audit, backup, hooks (`/api/hooks/wati`, `/api/hooks/sms`),
  stream, health. Session token auth; role checks with `need(u, 'admin', 'supervisor', …)`.
- `engine.js` (~630 lines): the dialer brain. Agent states `OFF, IDLE, RING, TALK, HOLD, ACW, BREAK`.
  Modes: `preview`, `progressive`, `predictive` (adaptive pacing, 3% abandon cap with brake), `inbound` (ACD queue,
  IVR options, top-10 priority agents per source), `manual`, `whatsapp` (virtual call timing), `intl` (TL-only
  international SIMs with daily limit). `dialLead()` picks the route (`trunk`, `gsm`, `gsm_then_trunk`).
- `telephony/asterisk.js` (~150 lines, **marked beta**): ARI driver over REST + WebSocket (`/ari/events`).
  Outbound: originates the **customer leg first** on a SIM/trunk, plays a recording notice + music on hold on
  answer, then creates a mixing bridge and originates the agent leg with auto-answer headers. Records the bridge as
  `<callId>.wav`. Monitor: `snoop` channel (spy both, whisper out) for listen/whisper, `addChannel` for barge.
- `telephony/simulator.js`: default driver — fake calls and bot agents for training/demo.
- `gsm.js`: SIM port pool, `pickPort()`, per-SIM daily/hourly limits, auto-block of failing SIMs, dedicated SIMs
  per agent, international SIM flags, operator-approval flag for predictive on GSM.
- `crm.js`: **writes directly into the CRM MySQL** (`lead_call_logs`, `leads`, `lead_status_logs`) with dry-run /
  live modes; `importFollowups()` imports a day's follow-ups (auto at `crm_auto_import_time`, default 09:45);
  conversion report reads New-CRM appointments and Old-CRM bills.
- `reports.js`: productivity, hourly, call-to-call gaps, campaigns, grades, CRM write-back, QA; CSV export.
- `messaging.js`: SMS (GSM/DLT) and WhatsApp (WATI) templates — **switched off by default; out of scope here**.
- `activity.js`, `waactivity.js`: ActivityWatch PC usage + WhatsApp counter — optional, out of scope here.
- `maintenance.js` (nightly jobs, recording retention 180 days), `upgrade.js` (schema migrations, seed data),
  `db.js` (schema, settings, password hashing with scrypt).

### 5.3 SQLite schema (abridged)
- `users(id, username, name, role ∈ admin|supervisor|qa|agent, team, extension, crm_user_id, pass_hash,
  must_change, active, …)` + later columns `is_tl`, `wa_number`. **Team Leaders are `role=agent|supervisor` with
  `is_tl=1` and a `team`**; there is no "reports to" link.
- `campaigns(type ∈ predictive|progressive|preview|inbound, status, max_ratio, target_abandon, ring_timeout,
  max_attempts, retry_minutes, start_time, end_time, caller_id, wrapup_sec, amd, recording, inbound_did, crm_sync…)`
- `campaign_agents(campaign_id, user_id)`
- `leads(id, campaign_id, crm_lead_id, name, phone, city, procedure, source, grade, assigned_user_id, status,
  attempts, next_attempt_at, last_result, last_comment, followup_at, priority, callback_user_id, …)`
- `calls(id TEXT, campaign_id, lead_id, user_id, direction, phone, start, answer, connect, end, wrap_end, ring_sec,
  talk_sec, hold_sec, acw_sec, queue_sec, result, status_id, comment, followup, crm_state, recording, hangup_by, extra JSON)`
- `agent_events(user_id, state, start, end, reason, call_id, campaign_id)` — the source for all time reports.
- `qa_reviews`, `dnc`, `crm_log`, `settings(key,value)`, `audit`, `notes`, `sessions`.

### 5.4 Known problems to fix
1. **Live calling unproven:** Asterisk driver is beta; product runs in Simulator mode out of the box.
2. **Direct CRM database writes** — must be replaced by the CRM REST API (section 9).
3. **Own user list with default passwords printed in the README** (`admin/Admin@2026`, `agent01–30/Agent@2026`, …).
4. **No tests, no lint, no CI**; settings (incl. ARI password `change-me`) live in SQLite, not env.
5. **Port config assumes 64 SIMs**; must match the real gateway.
6. **Listen/barge limited to supervisor/admin**, not hierarchy-scoped.
7. **Licence/authorship unknown** — get written permission from the company to modify and own the code.

---

## 6. Use case A — Calling

### 6.1 Target call architecture
```
[Agent PC: Chrome panel + softphone + headset]
        │ HTTPS + SSE                         │ SIP/RTP (LAN)
        ▼                                     ▼
[Dialer Server (Node, T40)] ──ARI──► [Asterisk 22 (T40)] ──SIP──► [GSM gateway] ──SIM──► Patient
        │ REST (service account)              │ WAV recordings
        ▼                                     ▼
[AK Clinics CRM API]                 [Recording job → MP3 → AWS S3]
```
- Softphone: **MicroSIP** (free Windows SIP app) in phase 2; a **WebRTC phone inside the panel** (e.g. SIP.js or
  JsSIP + Asterisk `res_pjsip` WSS) is a later improvement so agents use one window.
- Each SIM port = one PJSIP endpoint in Asterisk (`gsm1-p01 …`). International SIMs flagged `intl`.

### 6.2 Outbound — click-to-call and automatic calling
**User stories**
- As an agent, I click **Call** on a lead and within a few seconds I'm talking to the patient.
- As an agent, I start a **Progressive session** on my filtered list: each lead is previewed for N seconds
  (default 15) with **Call now / Skip / End session**, then dialled; the next one comes only after my call
  *and* wrap-up are done.
- As a TL, I can set the order leads are dialled in for a campaign.

**Requirements**
- Click-to-call from the panel; also `POST /api/ext/call {crm_lead_id, agent_crm_user_id}` (API key) so the CRM
  can add a Call button later.
- **Agent-first originate for manual and progressive** (ring the agent's softphone, then dial the patient) so a
  patient never answers into silence; keep customer-first only for predictive. (The current driver is customer-first
  for all modes — change it.)
- Lead order per campaign: `followup_due_first` (default), `priority`, `oldest_first`, `rotation` (spread across
  agents). Respect `max_attempts`, `retry_minutes`, DNC, calling hours.
- **Predictive stays OFF** until the SIM operator gives written approval (operators block SIMs used by auto-dialers;
  `gsm.js` already has an approval flag). Progressive is the default mode.
- Masked phone numbers can't be dialled — the CRM service account needs `leads.view-phone` (gap G-03).

**Safety rules (must have tests)**
- Never dial for an agent who is RING/TALK/HOLD/ACW/BREAK/OFF or paused.
- Never dial outside calling hours (**CONFIRM**: 09:30–19:30 IST Mon–Sat; CRM follow-ups must be 10:00–19:00).
- Never dial a DNC number; one active call per SIM; per-SIM daily/hourly limits; auto-block a failing SIM.
- Remaining queued calls at shift end roll over to the next morning.

### 6.3 Live call status
Map Asterisk hang-up causes / ARI events to one `result` per call, shown live on the agent's screen and wallboard
and stored on `calls.result`:
- `connected` (answered, talk > 0) · `no_answer` (rang out, cause 19/18) · `busy` (17) · `rejected` (21)
- `invalid_number` (1, 28) · `network_failure` (34, 38, 41, 42 / gateway errors) · `dropped` (hung up during talk by network)
- `abandoned` (predictive/inbound: patient waiting, no agent) · `machine` (AMD) · `cancelled` (agent cancelled)
- Also store `hangup_by` (agent / patient / system) and `ring_sec`, `talk_sec`, `hold_sec`, `acw_sec`.
- For the CRM, collapse to `connection_status = connected | not_connected`.
- **Acceptance:** a test table (cause → result) in `test/` and a manual test of each result on the real gateway.

### 6.4 Inbound calls
**User stories**
- As an agent who is free, I get a **browser notification + ringing panel with Answer / Decline** and a screen pop
  (name, grade, source, last notes) when a patient calls.
- If I'm busy or don't answer in time, the call moves to the next free agent — the patient is never dropped silently.
- As a TL, I see every missed or abandoned call and who owns its callback.

> Continued in: [PC_DIALER_BUILD_BRIEF-part-2.md](./PC_DIALER_BUILD_BRIEF-part-2.md)
