# AK Clinics — Sales Dialer & Agent Productivity App

## 1. Executive Summary & Business Vision

**AK Clinics** handles high-intent patient enquiries daily across multiple marketing channels and treatment campaigns. Currently, Patient Advisors (Agents) rely on a fragmented manual workflow: viewing patient records on an in-house desktop CRM, manually typing phone numbers into company-allotted mobile phones, and then manually updating call outcomes, patient concerns, and follow-up schedules back into the CRM.

This manual process creates five major operational challenges:
1. **Lost Productivity:** Agents lose valuable calling time manually dialing numbers and re-entering call data across two separate screens.
2. **Leaked Leads & Missed Follow-Ups:** Pending leads from previous days, missed incoming patient calls, and "call back later" requests frequently slip through the cracks.
3. **Zero Real-Time Visibility:** Team Leaders, Supervisors, and Admins have no live view of which agents are actively talking, sitting idle, or offline during shift hours.
4. **Unverified Activity & Call Quality:** Management cannot reliably verify whether calls actually connected, how long agents spoke with patients, or review call recordings systematically for quality coaching.
5. **High Telecom API Costs:** Relying on per-minute third-party cloud calling APIs for a 60+ agent floor creates heavy recurring monthly expenses despite the clinic already paying for unlimited company SIM plans.

### The Solution
The **AK Clinics Sales Dialer App** is an internal mobile application built specifically for company-allotted agent phones and SIM cards. It connects directly to the clinic's in-house CRM to transform everyday agent phones into a unified, automated calling, follow-up, recording, and productivity tracking platform—eliminating manual dialing, enforcing calling discipline, and giving leadership transparent, real-time performance visibility across the entire sales hierarchy.

---

## 2. Core Glossary & Business Terminology

To ensure every stakeholder—from Clinic Management and Team Leaders to QA and Developers—uses the exact same language, all key terms are defined below:

| Term | Business Definition |
| :--- | :--- |
| **Patient / Lead** | A prospective or existing clinic customer assigned to an agent for outreach, consultation booking, or follow-up. |
| **Campaign / Lead Source** | The marketing source a lead came from (e.g., *Google Ads*, *Meta – Hair Transplant*, *Website*). Leads are **not** assigned to campaigns: every fresh lead is auto-assigned to one agent by the CRM's internal business rules, and agents work their **daily dump** (Today Calling list) built from follow-up dates. For inbound tracking, a call's "inbound campaign" is the caller's CRM `lead_source` (decision 2026-12-16). |
| **Lead Intake** | Leads enter the CRM in two ways: **automatically** from digital marketing (Google Ads, Meta Ads – Facebook / Instagram, website forms) and **manually**, when an agent creates a lead for a new patient who called in. |
| **Inbound Call Outcome** | How an incoming call to the agent's company SIM ended, read from the phone's call log: **Answered**, **Missed** (rang out or caller hung up while ringing), **Rejected** (agent declined), or **Blocked**. |
| **Ringing Time** | Seconds an incoming call rang on the agent's phone before it was answered or ended. Never counted as talk time. |
| **Missed-Call Callback** | A queue item created automatically for every missed or rejected inbound call, owned by the agent whose phone missed it, with a follow-up status (*Pending → Attempted → Connected → Closed*). |
| **Progressive Dialling Session** | An agent-started run through their filtered Today Calling list: the app previews the next patient for a few seconds, then dials, and moves on only after the current call and its wrap-up finish. |
| **QA Evaluation** | A scored review of a recorded call by the QA team against a standard scorecard, visible to the agent and their Team Leader. |
| **Agent (Patient Advisor)** | Frontline clinic representative responsible for calling leads, understanding patient concerns, scheduling consultations, and onboarding clients. |
| **Pending Backlog** | Leads assigned to an agent from a previous day (or earlier in the shift) that were not yet dialed or remained unconnected and still require outreach. |
| **Callback / Missed Queue** | A dedicated priority list of patients who either called the agent's SIM and went unanswered, or spoke to the agent and explicitly asked for a callback later. |
| **Auto-Call Scheduler** | The built-in timed calling mechanism that alerts an agent in advance (e.g., 5 minutes prior) and automatically places queued backlog or callback calls one after another. |
| **Connected Call** | Any inbound or outbound call where the patient actually answered and conversation took place (talk duration greater than `0` seconds). |
| **Not Connected Call** | Any outbound attempt where no conversation took place (`0` seconds talk duration). The system intentionally tracks only *Connected* vs. *Not Connected* without requiring granular network sub-reasons (such as switched off, busy, or declined). |
| **Disposition / Feedback** | The structured business outcome logged by the agent after a call (e.g., *Interested*, *Callback Later*, *Onboarded*, *Not Interested*), including the patient's problem, resolution sought, and next follow-up time. |
| **Onboarded Customer** | A lead who has successfully converted—such as booking a paid consultation, paying an advance, or enrolling in a clinic treatment package. |
| **High-Value (High-End) Client** | A converted or high-potential customer representing premium treatment packages or high revenue value, tracked separately as a key sales KPI. |
| **Duty Session** | The active working window from when an agent opens/starts work in the app in the morning until they end their shift or log out. |
| **Live Status** | Real-time operational state of an agent visible to superiors: `Online`, `Idle`, `On Call`, or `Offline`. |
| **Recording Sync & Cleanup** | The automated lifecycle where call recordings are captured temporarily on the agent's phone, uploaded securely to central clinic storage, and then deleted from the phone to protect storage and patient privacy. |

---

## 3. Organizational Hierarchy & Role Permissions

The application enforces strict **hierarchical data visibility**. No user can view leads, call logs, live statuses, or performance metrics outside their authorized scope.

```
                      [ Admin ]
                          │
                    [ Supervisor ]
                    ╱            ╲
          [ Team Leader ]    [ Quality Assurance (QA) ]
                │
            [ Agent ]
```

### Role Breakdown

1. **Agent (Patient Advisor)**
   * Logs in using assigned clinic email and password.
   * Views only their own assigned campaigns, customer lists, pending backlog, and callback queues.
   * Places manual one-tap calls and processes automated scheduled calls.
   * Updates post-call feedback, patient concerns, follow-up dates, and conversion/onboarding status.
   * Views their own **Personal Performance & KPI Screen**.

2. **Team Leader (TL)**
   * Manages a specific assigned team of agents.
   * Views the **Live Status Board** for all agents reporting under them (`Online`, `Idle`, `On Call`, `Offline`).
   * Monitors team-level and individual agent performance KPIs, daily call volume, backlog clearance, and client onboarding numbers.
   * Reviews call history and recordings for their team to coach agents.

3. **Quality Assurance (QA)**
   * Accesses call logs, dispositions, and uploaded call recordings for audit and compliance reviews.
   * Evaluates agent communication quality, script adherence, and accuracy of CRM updates.
   * Cannot alter campaigns or system administration rules.

4. **Supervisor**
   * Oversees multiple Team Leaders and teams across the floor.
   * Views aggregated and drill-down **Live Status** and **Comparative Performance Reports** across all teams under their supervision.
   * Identifies floor-wide bottlenecks (excessive idle time, low connect rates, uncleared backlogs).

5. **Admin**
   * Holds full organizational access across all teams, campaigns, agents, recordings, and historical reports.
   * Manages user accounts, hierarchy mappings, business rule thresholds (e.g., idle timeout duration, default scheduler intervals), and data governance.

---

## 4. Detailed Feature Modules

### Module 1: Account Access & Shift Management
* **Email & Password Login:** Every user authenticates with their official AK Clinics credentials. Their role and reporting hierarchy are automatically loaded upon login.
* **Single-Device Accountability:** Each agent account is linked to their company-allotted phone and SIM so all calling metrics accurately reflect individual work.
* **Shift Lifecycle:** Opening the app during working hours activates the agent's live presence; logging out or closing the app ends active duty.

### Module 2: Campaign-Wise Customer Lists & One-Tap Calling
* **Dynamic Lead Lists:** Customer details are pulled automatically from the in-house CRM and grouped cleanly by **Campaign** and **Status** (e.g., *New Leads*, *Pending Backlog*, *Scheduled Callbacks*, *High-Value Prospects*).
* **Rich Patient Context:** Before dialing, the agent sees the patient's name, phone number, campaign source, lead tier, previous call count, last interaction notes, and scheduled follow-up date.
* **One-Tap Auto-Dial:** Tapping any customer entry immediately places an outbound call using the company SIM—removing manual number entry and misdialing errors.
* **Incoming Call Recognition:** When an existing patient calls the agent's company SIM, the app recognizes the number against the CRM lead list and logs the inbound conversation automatically.
* **New Caller → New Lead:** When an unknown number calls and the agent speaks to them, the post-call form offers **Create Lead** (name, phone pre-filled, treatment interest, lead source, notes). The CRM then applies its normal lead auto-assignment rules.
* **Note (2026-12-16):** The CRM exposes no campaign lists. The agent's list is the **Today Calling** daily dump, filterable by lead status, treatment and call status; each card shows the lead source.

### Module 3: Automated Call Scheduler (Backlog & Missed Callbacks)
To guarantee that pending leads and requested callbacks are never forgotten, the app features a **Sequential Auto-Call Scheduler** covering two dedicated queues:

1. **Pending Backlog Queue:** Contains uncalled or unconnected leads carried over from yesterday (e.g., 10 pending calls from yesterday's dump).
2. **Missed Incoming & Requested Callback Queue:** Contains incoming calls from yesterday that the agent could not pick up, as well as patients who asked to be called back later.

#### How the Sequential Auto-Dial Flow Works
1. **Advance Alert:** The scheduler selects **Call #1** from the queue and sends a clear notification to the agent:
   > *"Upcoming Auto-Call: [Patient Name] (Pending Call #1) will be dialed automatically in 5 minutes."*
2. **Countdown & Preparation:** The agent gets a 5-minute window (configurable to 5, 10, or custom minutes depending on queue rules) to finish any current note-taking and review the patient's profile.
3. **Automatic Call Initiation:** When the countdown reaches zero, the app automatically places the call to **Call #1**.
4. **Completion & Chaining:** Only **after Call #1 finishes** (and the agent completes wrap-up) does the scheduler queue **Call #2** and fire the next advance notification:
   > *"Upcoming Auto-Call: [Patient Name] (Pending Call #2) will be dialed automatically in 5 minutes."*
5. **Continuous Clearing:** This chain repeats smoothly until every pending backlog lead and callback is cleared.

#### Dialling Modes Supported on Company SIMs
| Mode | How it works in the app |
| :--- | :--- |
| **Manual** | Agent taps **Call** on any lead. |
| **Preview** | Agent sees the full patient context (status, treatment, source, last notes, history) before tapping **Call**. |
| **Progressive** | Agent starts a **Progressive Session** on their filtered Today Calling list. Each patient is previewed for a short countdown (default 15 s) with **Call Now / Skip / End Session**, then dialled. The next patient comes up only after the current call and its wrap-up are done. Same calling-hours, active-call and pause rules as the Auto-Call Scheduler. |
| **Predictive** | Not possible on SIMs (needs several lines per agent). See `.claude/roadmap/FUTURE_CONTACT_CENTRE.md`. |

### Module 4: Automated Call Tracking, Post-Call Disposition & Recording Lifecycle
* **Simplified Call Outcome Capture:**
  * Every inbound and outbound call is automatically evaluated once it ends.
  * **Connected (`Yes`):** Exact conversation duration (in minutes and seconds) is recorded automatically.
  * **Not Connected (`No`):** Marked cleanly as not connected with `0` talk duration.
  * **Inbound outcome:** Every incoming call is also classified as **Answered**, **Missed**, **Rejected** or **Blocked**, with its **ringing time**, and synced to the CRM even when no post-call form is needed (missed and rejected calls).
  * **Captured per call:** caller number, lead (if known), lead source, agent, direction, start / answer / end time, ringing time, talk duration, recording (supported handsets).
* **Structured Post-Call Feedback (Two-Way CRM Sync):**
  * Immediately following a call, the agent updates the customer's disposition:
    * *What problem/treatment is the patient enquiring about?*
    * *What resolution or next step are they seeking?*
    * *Did the patient convert/onboard? Is this a High-Value client?*
    * *If not connected or undecided, when should the next follow-up occur?*
  * All call details and feedback sync automatically back to the in-house CRM, eliminating duplicate manual entry on the desktop.
* **Automatic Call Recording & Storage Hygiene:**
  * Connected calls are recorded automatically on supported company handsets.
  * Recordings are stored locally only as a temporary buffer.
  * Once the app syncs and confirms successful upload to the clinic's central storage, the **local audio file is automatically deleted** from the agent's phone.
  * This prevents phone memory from filling up and ensures sensitive patient audio does not stay permanently on personal/mobile storage.

### Module 5: Real-Time Agent Live Status & Floor Visibility
Management gains instant visibility into how every agent spends their working hours through four clear live states:

| Live State | Trigger / Meaning | What Superiors See |
| :--- | :--- | :--- |
| **Online** | Agent has opened the app for duty and is actively browsing leads, reviewing notes, or preparing for calls. | Green indicator + time active. |
| **On Call** | Agent is currently engaged in an active incoming or outgoing patient call. | Blue indicator + live call timer + active customer name. |
| **Idle** | App is open and duty is active, but the agent has had no activity, screen interaction, or calls for longer than the configured idle threshold (e.g., 5 minutes). | Amber/Orange indicator + exact idle duration. |
| **Offline** | Agent has logged out, closed the app, lost internet connectivity, or powered off the device. | Grey/Red indicator + last seen timestamp. |

* **Continuous Presence Verification:** The app continuously confirms active presence while on duty. If an agent's phone loses internet, runs out of battery, or the app is force-closed, the system automatically transitions them to `Offline` within roughly a minute so dashboards never show stale "Online" statuses.

### Module 6: Agent Performance & KPI Dashboard
A dedicated **Performance Screen** gives agents self-accountability and gives managers objective evaluation data across selectable time windows (**Today**, **This Week**, **This Month**, or **Custom Date Range**).

#### Core Tracked KPIs
* **Calling Activity:**
  * Total Calls Made (Outbound & Inbound)
  * Connected Calls vs. Not Connected Calls
  * **Connect Rate (%)**:
    $$\text{Connect Rate} = \frac{\text{Connected Calls}}{\text{Total Calls Attempted}} \times 100$$
* **Talk Time Engagement:**
  * Total Talk Duration (cumulative connected hours/minutes)
  * **Average Call Duration**:
    $$\text{Average Call Duration} = \frac{\text{Total Talk Duration}}{\text{Connected Calls}}$$
* **Inbound Handling:**
  * Inbound Calls Received, Answered, Missed, Rejected
  * **Inbound Answer Rate (%)** = Answered ÷ Inbound Received × 100
  * Average Ringing Time (answered inbound calls)
* **Queue Discipline:**
  * Pending Backlog Calls Cleared
  * Missed / Callback Requests Completed
  * Missed Calls Still Open, and the oldest one's age
* **Sales & Business Impact:**
  * Total Customers Onboarded (Conversions)
  * **High-End / High-Value Clients Onboarded**
  * Total Converted Deal / Package Value (optional revenue tracking)
* **Time Utilization:**
  * Total Active Online Time vs. Total Idle Time

### Module 7: Inbound Call Tracking & Missed-Call Ownership
* **Complete inbound visibility on the agent's SIM:** every incoming call is logged with its outcome (Answered / Missed / Rejected / Blocked), ringing time, talk duration, caller number, lead and lead source.
* **Automatic missed-call callbacks:** each missed or rejected inbound call creates a callback item owned by that agent, entered into the Missed / Callback queue and dialled by the Auto-Call Scheduler.
* **Follow-up status & ageing:** each callback moves *Pending → Attempted → Connected → Closed*, shows how long ago the patient called, and counts attempts. If the patient calls back and connects first, the item closes automatically.
* **Reassignment:** the CRM can move an open callback to another agent (e.g., the owner is offline or on leave, or the callback is older than the agreed limit). The app picks up the change on its next queue sync.
* **Inbound "campaign":** a call is tagged with the caller's CRM `lead_source`. Calls from unknown numbers are tagged once the agent creates the lead.

### Module 8: Inbound, Lead-Source & Lead-Outcome Reports (Team Leader / Supervisor / Admin / QA)
* **Inbound report** grouped by agent, team or lead source: received, answered, missed, rejected, answer rate, average ringing time, average talk time.
* **Missed-call ageing report:** open callbacks with owner, age, attempts and status.
* **Lead outcome report:** calls → appointments → walk-ins → conversions → revenue, by lead source and by agent, built from the CRM's existing appointment and revenue records.
* All reports are built centrally in the CRM from synced call data, never on the phone.

### Module 9: QA Call Review & Evaluation
* **QA login** with its own role: search calls by date, agent, team, lead source, direction, outcome and recording availability; play recordings in-app (no download or sharing).
* **Evaluation scorecard:** QA scores a call against the standard parameters, adds comments and marks critical failures. The agent sees their evaluations and acknowledges them; Team Leaders see their team's.
* **AI transcription and automatic QA scoring** remain Phase 2 (parked).

### Module 10: CRM Synchronisation & Data Export
* All calls, call outcomes, dispositions, recordings and presence sync to the CRM automatically (offline-safe, no duplicates).
* **Data export** (CSV / Excel of call logs, inbound, ageing and lead-outcome reports) is done by authorised roles from the **CRM web panel**, not from the Android app, so patient data never leaves through agent phones.

---

## 5. End-to-End Business User Flows

### Flow A: Morning Shift Start & Clearing Yesterday's Backlog (Agent)
1. **9:30 AM — Login & Duty Start:** Agent opens the app and logs in. Their status immediately flips to **Online** on their Team Leader's live monitor.
2. **Backlog Detection:** The app loads yesterday's 10 pending leads and yesterday's missed incoming calls into the **Auto-Call Scheduler**.
3. **Notification #1:** Agent receives a notification: *"Pending Call #1 — Ananya Verma will be called in 5 minutes."*
4. **Auto-Dial & Talk:** After 5 minutes, the phone automatically dials Ananya Verma. The agent's status automatically flips to **On Call**.
5. **Wrap-Up & Sync:** The call lasts 3 minutes 15 seconds. When the call disconnects:
   * Status flips back to **Online**.
   * The app automatically logs **Connected (195 sec)** and queues the call recording for background upload.
   * Agent submits quick feedback (*"Interested in Hair Transplant consultation, scheduled callback Friday 4 PM"*), which updates the CRM instantly.
6. **Notification #2:** The scheduler automatically advances to Pending Call #2 and alerts the agent that the next call will fire in 5 minutes.
7. **Local Cleanup:** Once the recording uploads cleanly in the background, the phone deletes its local audio copy.

### Flow B: Regular Campaign Calling & Converting a High-Value Client (Agent)
1. Agent opens the **Today Calling** list and filters it (e.g., treatment *Skin Care*, not called today).
2. Agent reviews a patient card and taps **Call**.
3. Call connects; agent counsels the patient and secures a consultation booking/package commitment.
4. After the call ends, the agent marks the lead status as **Onboarded**, flags the customer as **High-Value**, adds notes, and saves.
5. Both the **in-house CRM** and the agent's **Performance Screen** immediately reflect +1 Connected Call, updated Talk Duration, +1 Customer Onboarded, and +1 High-Value Client.

### Flow C: Managing an Unexpected Interruption During Auto-Scheduling
1. A 5-minute countdown is running for Pending Call #4, and the agent needs a short bio-break or tea break.
2. Instead of letting the phone auto-dial a patient into dead silence, the agent taps **Pause / Snooze** directly on the upcoming call notification.
3. The auto-dial pauses cleanly, the agent's live status updates transparently, and the queue resumes when the agent returns.

### Flow D: Real-Time Floor Monitoring (Team Leader / Supervisor)
1. Team Leader opens their **Live Status View** and sees 10 assigned agents at a glance: 6 `On Call`, 2 `Online`, 1 `Idle` (for 12 minutes), and 1 `Offline`.
2. Team Leader taps into the idle agent's view to check progress and follows up proactively.
3. At the end of the day, the Team Leader opens the **Team Performance Screen** to compare total calls, talk duration, pending calls cleared, and high-value conversions across all 10 agents.

### Flow E: Call Quality Review (QA Team)
1. QA logs in and filters calls by date, agent, team, or lead source.
2. QA selects a connected call, listens to the uploaded recording, and cross-checks whether the agent's logged CRM notes accurately match what the patient actually requested.
3. QA fills the evaluation scorecard and saves it. The agent sees the score and comments and acknowledges them; the Team Leader uses it for coaching.

### Flow F: Missed Inbound Call to Callback (Agent / Team Leader)
1. A patient calls the agent's company SIM while the agent is on another call; the call rings for 25 seconds and is missed.
2. The app logs **Inbound – Missed (rang 25 s)** with the caller's lead and lead source, and creates a **Missed-Call Callback** owned by the agent.
3. The Auto-Call Scheduler alerts the agent and dials the patient back after the current wrap-up; the callback moves to *Attempted*, then *Connected* when the patient answers.
4. If the agent goes offline with callbacks still open, the CRM reassigns them and the Team Leader sees them on the missed-call ageing report.

### Flow G: New Patient Calls In (Agent)
1. An unknown number calls; the agent answers and talks for 4 minutes.
2. The post-call form opens with **Create Lead** (phone pre-filled). The agent enters name, treatment interest, lead source and notes.
3. The CRM creates the lead, applies its assignment rules, and links this call to the new lead.

---

## 6. Operational Business Rules & Guardrails

To ensure the app behaves responsibly in real clinic operations and leaves zero ambiguity, the following rules govern the system:

1. **No Duplicate Auto-Dialing (Collision Prevention):**
   * If an agent is already **On Call** (e.g., on a long consultation or inbound call) when a scheduled auto-call timer expires, the scheduler **must wait** until the current call finishes before starting the next notification/dial cycle.
   * If a customer calls the agent *before* their scheduled callback slot and completes a conversation, their pending queue item is marked completed/cancelled so they are not dialed unnecessarily again.

2. **Clinic Calling Hours Cutoff (Anti-Spam Compliance):**
   * The Auto-Call Scheduler must only operate within approved clinic business hours (e.g., **9:30 AM – 7:30 PM IST**). Any remaining scheduled calls at shift end automatically pause and roll over into the next morning's Pending Backlog queue—never dialing patients late at night.

3. **No Dead-Air Patient Calls (Mandatory Snooze/Pause Control):**
   * Every advance auto-call notification must give the agent a one-tap **Snooze / Pause Queue** option so an unattended phone never dials a patient with nobody speaking on the clinic's side.

4. **Company SIM Accountability:**
   * All business calling and recording sync rules apply strictly to the clinic-assigned SIM on the agent's company handset. Personal devices or personal SIMs are out of scope.

5. **Offline Resilience & Zero Data Loss:**
   * If an agent experiences poor mobile reception or temporary Wi-Fi outage, all call logs, dispositions, and recordings remain safely queued on the device and sync automatically once connectivity is restored—without creating duplicate CRM entries.

6. **Recording Privacy & Storage Governance:**
   * Recordings must never remain indefinitely on agent phones. Local files are purged immediately *only after* the central system confirms the upload is intact.
   * Access to playback central recordings is strictly restricted by role hierarchy (Agents cannot download or share patient audio outside the clinic).

7. **Accurate Conversion Attribution:**
   * A lead is only counted toward **Customers Onboarded** or **High-Value Clients** when explicitly updated with the onboarding/conversion status (either by the agent via post-call disposition or verified by the CRM backend). Talk duration alone never counts as a conversion.

8. **Honest Availability Tracking:**
   * Minimizing the app without activity transitions the agent to `Idle` after the configured threshold.
   * Closing the app, disabling internet, or turning off the phone automatically marks the agent `Offline` after a short grace period.

9. **No Lost Inbound Calls:**
   * Every missed or rejected inbound call on a company SIM becomes a callback item with an owner. It is closed only when the patient is reached, the patient calls back and connects, or a Team Leader closes it with a reason.

10. **Progressive Dialling Safety:**
    * A Progressive Session never dials while the agent is on a call, before wrap-up is done, outside calling hours, or while paused. Every preview offers **Skip** and **End Session**.

---

## 7. Delivery Phases & Scope Boundaries

To deliver business value fast without overcomplicating initial rollout, implementation is organized into clear phases:

### Phase 0 (Week 1 — Core Must-Haves)
* Email & password login with role-based hierarchy.
* Campaign-wise customer lists synced from the in-house CRM.
* One-tap SIM auto-dialing.
* Sequential Auto-Call Scheduler with advance notifications (5/10 min intervals) for Pending Backlog and Missed/Callback queues.
* Automated **Connected / Not Connected** detection & exact **Talk Duration** logging.
* Automatic call recording capture, background upload, and local storage cleanup *(on supported company phone models)*.
* Post-call CRM feedback & status synchronization.
* Inbound call outcome (Answered / Missed / Rejected / Blocked) and ringing time on every incoming call *(added 2026-12-16)*.
* Create Lead for new inbound callers *(added 2026-12-16; needs the CRM create-lead endpoint)*.

### Phase 1 (Weeks 2–3 — Visibility, Performance & CRM Optimization)
* Real-time **Agent Live Status** (`Online`, `Idle`, `On Call`, `Offline`) with hierarchical Team Leader / Supervisor / Admin visibility.
* **Agent & Team Performance KPI Dashboard** (call volume, total & average talk duration, backlog cleared, customers onboarded, high-value conversions).
* CRM data cleanup (phone normalization, deduplication, standardized dispositions).
* Rule-based Lead Scoring per caller.
* Website conversion & lead-funnel audit with actionable recommendations.
* *Added 2026-12-16 (inbound requirements review):*
  * Missed-call callback ownership, follow-up status, ageing and CRM reassignment.
  * Progressive Dialling Session on the Today Calling list.
  * Inbound KPIs on agent and team performance screens.
  * Inbound, missed-call ageing and lead-outcome (call → appointment → walk-in → conversion → revenue) reports.
  * QA call search, in-app playback and evaluation scorecard.
  * Data export from the CRM web panel (backend scope).

### Phase 2 (Future / Parked Scope)
* **WhatsApp & Omnichannel Chat/Call Logs:** Currently handled via AK Clinics' existing omnichannel inbox; deeper integration or WhatsApp call tracking is deferred until Phases 0–1 are stable in daily operation.
* **Social Media Platform Inbound Attribution:** Dedicated virtual number tagging for Instagram, Facebook, Reddit, and WhatsApp inbound enquiries.
* **AI Enhancements:** Automated call transcription, AI call summaries, and automated QA scoring.

### Explicit Out-of-Scope Boundaries (For Clarity)
* **No Carrier-Level Disconnect Codes:** System tracks *Connected* vs. *Not Connected* only (not carrier-level busy/switched-off/not-reachable sub-codes).
* **No Live Call Whisper / Barge-In / Predictive Dialing:** Because calls run directly over standard company mobile SIMs rather than an enterprise PBX/GSM gateway, live supervisor audio barge-in and multi-line predictive dialing are intentionally excluded in favor of zero per-minute telecom API costs.
* **No Contact-Centre Telephony Features (decision 2026-12-16):** AK Clinics uses no cloud telephony or PBX. These need one and are **out of scope** for all current phases: dedicated numbers for the 21 inbound campaigns, IVR, inbound queues, routing to available agents, priority routing to the top 10 advisors, abandoned-call and waiting-time tracking, recording of every call on any handset, supervisor Listen / Whisper / Barge, predictive dialling, tracked transfer and hold, live queue wallboard, and 30 simultaneous calls on 19 phones (one SIM = one active call). What is needed to deliver them later is in `.claude/roadmap/FUTURE_CONTACT_CENTRE.md`.
* **Hardware Dependency for Call Recording:** Seamless automatic call recording relies on company phones supporting native manufacturer auto-recording (such as Samsung, Vivo, Oppo/Realme/OnePlus with ODialer, or MIUI Dialer). Standard stock Google Dialer devices restrict third-party recording access.

---

## 8. Open Business Questions (To Finalize Rules)

Before locking version 1.0 of these operational rules, the following business parameters should be confirmed with management:

1. **Clinic Auto-Calling Window:** What exact start and end hours should the Auto-Call Scheduler operate within (e.g., *9:30 AM – 7:30 PM IST*, Monday–Saturday)?
2. **Idle Time Threshold:** After how many minutes of inactivity (with the app open and not on a call) should an agent's status automatically flip from `Online` to `Idle` (e.g., *5 minutes* or *10 minutes*)?
3. **Default Scheduler Intervals:** Should Pending Backlog always use a **5-minute** interval and Missed/Callbacks use **10 minutes**, or should Team Leaders/Agents be able to configure this?
4. **Max Auto-Retry Limit:** If a pending backlog lead remains *Not Connected* across multiple days, after how many total attempts (e.g., *5 attempts* or *3 days*) should it automatically stop entering the daily backlog queue?
5. **High-Value Client Definition:** What exact business rule defines a **High-Value Client** on the Performance KPI screen (e.g., treatment package above ₹50,000, specific procedures like Hair Transplant, or manually tagged by the agent/CRM)?
6. **Recording Retention Policy:** How long should uploaded call recordings be retained on central storage before automatic archival/deletion (e.g., *6 months* as mentioned originally)?
7. **Post-Call Wrap-Up Requirement:** Should the next scheduled 5-minute countdown start immediately when a call disconnects, or only *after* the agent submits the post-call CRM feedback form?
8. **Inbound Campaigns ↔ Lead Sources:** Which CRM `lead_source` values make up the 21 inbound campaigns, so inbound reports group calls correctly?
9. **Missed-Call Reassignment:** After how many hours (or on which events, e.g. owner offline / on leave) should an open missed-call callback move to another agent, and to whom (Team Leader picks, round robin)?
10. **Progressive Preview Time:** How many seconds should each patient be previewed before a Progressive Session dials (default **15 s**)?
11. **QA Scorecard:** Which parameters, weights, pass mark and critical-failure items make up the evaluation form, and how many calls per agent per week does QA review?
12. **Handset Models:** Which company phone models will agents use? Recording coverage depends on the OEM recorder.
13. **Data Export:** Which reports may be exported, in which format (CSV / Excel), and by which roles?