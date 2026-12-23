# PC_DIALER_BUILD_BRIEF (part 3 of 3)

> Continued from: [PC_DIALER_BUILD_BRIEF-part-2.md](./PC_DIALER_BUILD_BRIEF-part-2.md)

## 13. Rules of work for the AI
1. Read a module fully before changing it; keep the existing style (plain Node, no framework, single SQLite file)
   unless the product owner agrees to change it.
2. Never invent a CRM endpoint, field or enum; build behind an interface marked PENDING.
3. Every feature must work in **Simulator** mode (for tests and training) and on **Asterisk**.
4. Write tests for rules (dialling safety, routing, assignment, KPI formulas, cause mapping) before wiring the UI.
5. Schema changes go through `server/upgrade.js` migrations; never edit a production DB by hand.
6. No secrets or patient data in code, logs, commits or screenshots.
7. Use design tokens: font Inter; primary `#009EF7`, success `#50CD89`, info `#7239EA`, warning `#FFC700`,
   danger `#F1416C`; radius control 8, card 10, large 16 (full set in `.claude/design/design-tokens.json`).
8. Keep out of scope unless asked: SMS/WhatsApp, ActivityWatch tracking, Old-CRM billing, AI transcription.
9. At the end of each phase, update this brief's "Decision log" (section 16) and list what changed.

## 14. Risks
- **SIM blocking** by operators for high-volume automated calls → progressive only, per-SIM limits, approval first.
- **Unknown gateway model** may not support per-port SIP registration → confirm in Phase 1 before coding further.
- **CRM gaps** (create lead, owner update, webhooks) may delay use case C → pending-sync design, chase early.
- **Single server** (T40) is a single point of failure → backups, a spare config, documented restore.
- **Beta Asterisk driver** → Phase 1 proof before any feature work.
- **Code ownership** unclear (UNLICENSED) → written permission.

## 15. Open questions (answer before or during Phase 1)
1. Gateway make, model, firmware and port count — 19 + 2 SIMs, or 64 ports?
2. Is the floor already on AK Dialer Pro with real calls, or still Simulator?
3. Calling window (09:30–19:30?) and days; idle threshold (5 min?); wrap-up limit.
4. Which grade changes count as "lead cleared" and "advanced"; definition of "onboarded" and "high-value".
5. Hierarchy: who reports to whom; is it stored in the CRM?
6. Does the CRM already auto-assign new leads? Should the dialer assign, or only follow CRM owners?
7. Inbound routing order: owner first, then top-10, then anyone? Ring time per agent? Max queue wait?
8. Missed-call reassignment: after how many hours / which events, and to whom?
9. Can QA listen live? Are agents told when they are monitored?
10. AWS account and bucket; recording retention period.
11. Will the CRM team build: create lead, lead sources, owner update, new-lead webhook, prod URL?
12. Login: CRM credentials per agent (recommended) or one service account?
13. Company permission to modify and own the AK Dialer Pro code.

## 16. Decision log
- 2026-12-18 — PC dialer built on a fork of AK Dialer Pro 1.8.6; CRM stays master; Android app is a separate track.
- 2026-12-18 — Progressive is the default automatic mode; predictive only with operator approval.
- 2026-12-18 — Recordings go to AWS S3 (ap-south-1) and are deleted locally after a verified upload.

