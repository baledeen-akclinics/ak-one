# Inbound Requirements Added to Specs; Contact-Centre Scope Deferred

- **Phase / Pass:** `tooling` (spec update affecting Pass 0.1, 0.2, 1.2, 1.3, 2.1, 3.1, new 3.3, 5.1, 5.2, new 5.3, 6.1, 6.2, Phase 7)
- **Feature / Module:** `inbound-requirements-scope`
- **Branch:** `spec/inbound-requirements-scope`
- **Commit Subject:** `[tooling/inbound-requirements-scope] Add inbound tracking requirements and defer contact-centre scope`
- **Recorded At:** 2026-12-16
- **Status:** Docs only. No application code changed.

## Description
Management asked for complete inbound visibility across 21 inbound campaigns, plus QA evaluation, dialling modes,
IVR / queues, transfer / hold, reporting, central recording, dashboards and export. A feasibility review split these
into what works on agent SIM phones and what needs a cloud telephony layer. This commit puts every SIM-feasible item
into the passes and moves the rest to a new future-scope file that must not be implemented.

## Context of Changes Made
- **Decisions (harness §0.3, 2026-12-16):**
  - SIM-feasible inbound requirements adopted into the passes.
  - Contact-centre features out of scope: AK Clinics uses no cloud telephony or PBX.
  - Leads come from digital marketing automatically or from agents manually for new inbound callers. They are not
    assigned to campaigns; the CRM auto-assigns each lead to an agent. Inbound "campaign" = caller's `lead_source`.
  - Data export is CRM-web only; the app never exports patient data.
- **Pass changes (`harness.md`):**
  - 0.1.3 Room: inbound fields on `pending_call_logs` (`call_type`, ring timestamps, `ring_duration_seconds`,
    `lead_source`, `event_sync_status`, `wrap_up_state = NOT_REQUIRED`); missed-call ownership fields on `scheduled_calls`.
  - 0.2: QA tab becomes **Call Review**; reports live as sub-tabs under Team KPIs.
  - 1.2: new `CreateLeadScreen` (G-07). 1.3: `InboundOutcomeMapper`, `RingDurationCalculator`, `PROGRESSIVE` trigger.
  - 2.1: `CallEventSyncWorker` for every call incl. missed / rejected / unknown (G-18); Create Lead in post-call form.
  - 3.1: missed-call owner, follow-up status, de-duplication, server-side reassignment (G-19).
  - 3.3 (new): Progressive Dialling Session over Today Calling, no new endpoint.
  - 5.1 / 5.2: inbound KPIs; 5.3 (new): inbound, missed-call ageing and lead-outcome reports (G-20).
  - 6.1: `QaCallReviewScreen`, `CallEvaluationScreen` scorecard, agent acknowledge (G-15, G-21). 6.2: new unit tests.
  - Phase 7: contact-centre items listed as forbidden; points to the roadmap file.
- **Backend:** `README_Backend.md` B3 (create lead, lead sources), B4 (`PROGRESSIVE`), B5 (QA filters), B6.1, B8
  (inbound KPIs), new B10–B13. `CRM_API_v1.md` Gap Register: G-07 priority raised, G-15 widened, G-18–G-22 added.
- **Product:** `README.md` glossary, Modules 7–10, Flows F–G, rules 9–10, phase scope, out-of-scope list, open questions 8–13.
- **New:** `.claude/roadmap/FUTURE_CONTACT_CENTRE.md` (F-01–F-15, forward-compatibility rules, future work and vendor checklist).

## Flow Diagram
```mermaid
flowchart LR
    REQ["Management inbound requirements"] --> REV["Feasibility review"]
    REV -->|"works on SIM phones"| PASSES["harness.md passes 1.2-6.2"]
    REV -->|"needs cloud telephony"| ROAD["roadmap FUTURE_CONTACT_CENTRE.md"]
    PASSES --> GAPS["Gap Register G-07, G-15, G-18 to G-22"]
    GAPS --> BACK["README_Backend.md B3-B13"]
    ROAD -.->|"forward-compatibility rules only"| PASSES
```

## Relevant Details & Changed Files
- Added: `.claude/roadmap/FUTURE_CONTACT_CENTRE.md`, this doc.
- Modified: `README.md`, `CLAUDE.md`, `.claude/harness/harness.md`, `.claude/backend/README_Backend.md`, `.claude/backend/CRM_API_v1.md`.
- No dependencies, permissions or build changes. No Gradle run needed (docs only).
- Open questions for management: README §8 Q8–Q13 (lead sources of the 21 campaigns, reassignment rule,
  progressive preview time, QA scorecard, handset models, export scope).
