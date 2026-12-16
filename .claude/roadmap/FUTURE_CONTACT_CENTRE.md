# AK Clinics Dialer — Future Contact-Centre Scope (Cloud Telephony)

> **Status:** Out of scope for Phases 0–6 (decision 2026-12-16). **Do not implement, scaffold, or add
> dependencies for anything in this file** until the product owner approves a cloud telephony layer and the
> harness Decision Log (`.claude/harness/harness.md` §0.3) records it.
>
> **Why:** All calling runs over individual company SIMs on agent Android phones. There is no switch between
> the caller and the agent, so a call to a SIM rings only the phone holding that SIM, and one SIM carries one
> active call. AK Clinics uses **no cloud telephony or PBX today** (confirmed 2026-12-16; the CRM's
> `exotel_calling_enabled` lead flag is not in use).
>
> **Source:** Management's inbound requirements review (21 inbound campaigns, 19 agents, 30 simultaneous calls)
> and the feasibility review doc of 2026-12-16. SIM-feasible items from that review are already planned in the
> harness (Passes 1.3, 2.1, 3.1, 3.3, 5.1–5.3, 6.1).

---

## 1. Requirements That Need a Cloud Telephony Layer

| # | Requirement | Why it cannot run on SIM phones | What the future layer must provide |
| :--- | :--- | :--- | :--- |
| F-01 | **Dedicated number per inbound campaign (21)** | A campaign number would need its own SIM and phone; 21 numbers on 19 phones cannot map one-to-one. Today an inbound call's "campaign" is only the caller's CRM `lead_source`, and unknown callers stay untagged. | 21 virtual numbers (DIDs), each tagged with a campaign / lead source in every call record. |
| F-02 | **IVR** (menu, language, treatment selection) | No switch to play prompts or collect DTMF before the call reaches a phone. | Configurable IVR flows per campaign number. |
| F-03 | **Inbound queue management** | A SIM cannot hold callers; a busy or unanswered phone just misses the call. | Queues with hold music, position announcements, max wait and overflow rules. |
| F-04 | **Routing to any available agent (ACD)** | A call rings only the phone whose number was dialled. | ACD that rings free agents (round robin / longest idle), on their existing mobiles. |
| F-05 | **Priority routing to the top 10 advisors** | Same as F-04. | Skill / priority groups: top 10 first, overflow to other agents after N seconds, then queue. |
| F-06 | **Abandoned-call tracking** (caller hangs up while waiting) | No queue exists; a caller who hangs up while ringing is recorded as *missed*. | Per-call queue outcome: answered, abandoned, overflowed, timed out. |
| F-07 | **Waiting time (time in queue)** | No queue exists. | Queue entry / exit timestamps on every call record. |
| F-08 | **Recording of every call, on any handset** | SIM recording depends on the OEM's built-in recorder (Samsung, Xiaomi, Oppo/Realme/OnePlus, Vivo); stock Google Dialer phones cannot record. | Server-side recording of every leg, stored centrally, linked to the call record. |
| F-09 | **Supervisor Listen, Whisper and Barge** | No switch for a supervisor to join a cellular call. | Live call monitoring. **Confirm with each vendor that it works when agents answer on mobile phones.** |
| F-10 | **Predictive dialling** | Needs several outbound lines per agent dialling ahead of availability; one SIM = one call. | Predictive / power dialer with abandon-rate controls and calling-hours compliance. |
| F-11 | **Tracked call transfer** (warm / cold, to agent or queue) | A conference merge in the phone dialer depends on operator and handset and is not visible to the app. | Transfer to agent, queue or external number, with each leg in the call record. |
| F-12 | **Tracked hold** | Hold in the phone's own dialer works but is not reported. | Hold start / end events and hold duration per call. |
| F-13 | **Live queue wallboard** | No queue data exists. | Real-time calls waiting, longest wait, service level, agents free. |
| F-14 | **30 simultaneous calls (inbound + outbound) with 19 agents** | One active call per SIM ⇒ ceiling of 19 with 19 phones. | ≥ 30 concurrent channels; calls beyond free agents wait in queue (F-03). |
| F-15 | **Queue / IVR / abandoned metrics in reports** | Depends on F-03, F-06, F-07. | Call detail records posted to the CRM (webhook or API) for central reporting. |

---

## 2. What Stays the Same When the Layer Is Added

The planned Android app and CRM remain the foundation. The cloud layer sits **in front of** the same agent phones:

```mermaid
flowchart LR
    P[Patient] -->|dials 1 of 21 campaign numbers| CT[Cloud telephony<br/>IVR · queue · ACD · recording · monitoring]
    CT -->|rings agent's existing mobile| A[Agent Android phone<br/>AK Clinics Dialer app]
    A -->|outbound, callbacks via company SIM| P
    CT -->|call detail records + recordings| CRM[(AK Clinics CRM)]
    A -->|call events, call logs, OEM recordings, presence| CRM
    CRM --> R[Reports & dashboards<br/>TL · Supervisor · QA · Admin]
```

* Agents keep their company phones and SIMs; the app keeps logging calls, dispositions, presence and OEM
  recordings exactly as built in Phases 0–6.
* Telephony call records join the same CRM call tables, matched on lead phone + timestamps (or a vendor call ID).
* Reports built in Pass 5.3 gain queue, IVR and abandoned columns once telephony records exist.

### Forward-compatibility rules for Phases 0–6 (no extra work, just don't block it)
1. Keep `direction`, `dial_trigger` and inbound `call_type` as open enums in DTOs (unknown values map to an
   `UNKNOWN` case, never crash) so a future `TELEPHONY_ROUTED` trigger or `ABANDONED` type can be added.
2. Keep call identity on `client_call_uuid`; a future `telephony_call_id` will be an extra nullable field.
3. Do not hard-code "one call = one recording file from the OEM folder" in the domain model; recording source
   becomes `OEM | TELEPHONY` later.
4. Live presence (`ON_CALL`, etc.) stays app-driven; the telephony layer may later also report agent state.

---

## 3. Work Needed to Deliver It (Future Phase)

### 3.1 Business decisions (owner: AK Clinics management)
- [ ] Approve a cloud telephony layer and budget (per-minute, per-channel and per-number costs; the original
      README excluded these on purpose).
- [ ] Final list of the 21 inbound campaigns and the lead source each maps to.
- [ ] Top 10 advisors, overflow timing, and after-hours handling (voicemail, missed-call SMS, next-day callback).
- [ ] IVR scripts and languages per campaign.
- [ ] Service-level targets (e.g. % answered within N seconds) and abandoned-call callback policy.
- [ ] Recording consent announcement wording and retention period.

### 3.2 Vendor evaluation checklist
- [ ] Rings agents on **regular mobile numbers** (no softphone required), with ACD and priority groups.
- [ ] Listen / Whisper / Barge supported **for mobile-answered calls** (F-09) — verify in a live trial.
- [ ] ≥ 30 concurrent channels, 21+ virtual numbers in India, DLT / TRAI compliance for outbound.
- [ ] Call detail record webhook or API with: caller, DID, campaign, agent, ring / wait / talk / hold times,
      queue outcome, transfer legs, recording URL.
- [ ] Click-to-call API (agent's mobile ↔ patient bridged) for outbound and predictive modes.
- [ ] Data residency and recording storage acceptable to AK Clinics.

### 3.3 Backend (CRM) work
* Telephony webhook receiver → `telephony_calls` table (call ID, DID, campaign, agent, timestamps per stage,
  queue outcome, recording URL), linked to `leads` by phone and to `lead_call_logs` by agent + time window.
* Auto-create leads for unknown callers on campaign numbers, tagged with the campaign's lead source, then apply
  the existing lead auto-assignment rules.
* Abandoned calls → missed-call callback queue (reuse B6 `scheduled_call_queue`, new `queue_type = ABANDONED`).
* Extend Pass 5.3 report endpoints with queue / IVR / abandoned / service-level metrics; add a wallboard feed
  (WebSocket event, e.g. `QUEUE_STATS_BROADCAST`).
* Supervisor monitoring endpoints that proxy the vendor's Listen / Whisper / Barge APIs, permission-gated.

### 3.4 Android app work
* `TeamLiveStatusScreen`: per-agent **Listen / Whisper / Barge** actions (TL / Supervisor / Admin only) that
  call the backend proxy; the supervisor's own phone is rung by the telephony layer.
* `QueueWallboardScreen` (TL / Supervisor / Admin): live calls waiting, longest wait, agents free, service level.
* Inbound call screen: show campaign / DID and IVR selection for telephony-routed calls (from a backend lookup
  by caller number at ring time).
* Outbound: optional **click-to-call via telephony** mode (bridged call, central recording) alongside SIM
  dialling; **predictive** sessions driven by the vendor dialer, with the app showing the connected patient.
* Recording player: play telephony recordings through the same role-gated Media3 player (no download / share).

### 3.5 Suggested sequencing
1. Vendor trial with 2–3 campaign numbers and 3–4 agents (verify F-04, F-05, F-09 on mobiles).
2. Inbound: numbers, IVR, queues, routing, CDR webhook, reports (F-01 – F-08, F-13 – F-15).
3. Supervisor monitoring (F-09) and tracked transfer / hold (F-11, F-12).
4. Outbound click-to-call and predictive (F-10).

---

## 4. Related Files
* Product requirements: `README.md` §7 (scope boundaries) and §8 (open questions).
* Technical plan: `.claude/harness/harness.md` Phase 7 (future scope hook points).
* Backend contract: `.claude/backend/README_Backend.md` (Part B), `.claude/backend/CRM_API_v1.md` (Gap Register).
