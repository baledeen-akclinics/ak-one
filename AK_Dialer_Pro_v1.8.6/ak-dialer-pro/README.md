# AK Dialer Pro 1.8.6

A self-hosted predictive dialer for the AK Clinics calling floor. It covers agent productivity tracking, a live wallboard, campaigns, QA scorecards and New-CRM write-back.
The only thing it needs is **Node.js 22**. There is no separate database server to install: the data lives in a single built-in SQLite file.

## Install (pick one)

| Server | Command |
|---|---|
| **Ubuntu Server 24.04** (recommended) | `sudo bash install/install-ubuntu.sh` (add `--with-asterisk` for live calls) |
| **Windows 10/11 / Server 2022** | Right-click `install/windows/install.ps1` → *Run with PowerShell* (as Administrator) |
| **Docker** | `docker compose up -d` |
| **Try it now** | Install Node.js 22, then run `node server/index.js` in this folder |

### Your Dell PowerEdge T40 (Xeon E-2224G, 16 GB, SATA disks)
```
bash install/t40/check-server.sh
sudo bash install/install-ubuntu.sh --profile t40 --with-asterisk
```
The T40 profile caps simultaneous phone lines at 80 (90 with 32 GB RAM), forces A-law (no transcoding), tunes the database for hard disks, caches reports, compresses recordings to MP3 nightly and stores recordings and backups on the third disk (`/srv/akd-storage`). See `docs/AK_Dialer_Pro_Dell_T40_Deployment_Guide.pdf`.

### GSM gateways (2 × 32 ports = 64 SIMs)
GSM Gateways page: live status of every SIM port, per-SIM daily/hourly limits, automatic blocking of failing SIMs. Each campaign chooses its route: operator trunk, GSM, or GSM with trunk overflow. Predictive campaigns use GSM only after the admin records operator approval. Setup: `docs/AK_Dialer_Pro_GSM_Gateway_Integration_Guide.pdf`.

Then open `http://<server-ip>:8080` from any PC on the network (use Chrome or Edge).

## Default sign-ins (change all of them before go-live)

| Role | Usernames | Password |
|---|---|---|
| Admin (1) | `admin` | `Admin@2026` |
| Supervisors (2) | `sup1`, `sup2` | `Super@2026` |
| Quality team (2) | `qa1`, `qa2` | `Quality@2026` |
| Agents (30) | `agent01` … `agent30` | `Agent@2026` |

## What is included
- **Predictive dialing** with adaptive pacing and an abandon-rate cap (default 3%), plus progressive, preview and inbound (ACD) campaigns.
- **Leads:** assigned data per agent, personal callbacks, retry rules, DNC list, calling-hour windows, answering-machine detection and a safe-harbour delay before a call is abandoned.
- **Agent panel:** screen pop, CRM form (grade, comment, follow-up), hold, transfer, break reasons, My Data, manual dial and QA feedback.
- **Supervisor tools:** live wallboard (incoming, outgoing, queue), pacing control, listen / whisper / barge, forced Ready or break, and messages to agents.
- **Quality team:** a call queue, random sampling, a weighted scorecard with fatal parameters, and agent acknowledgement.
- **Reports:** productivity (login, idle, ACW, talk, ringing, hold, approved and unapproved breaks, occupancy), hourly, call-to-call gaps, campaigns, grades and CRM write-back, and QA. Every report exports to CSV.
- **New-CRM:** importing a day's follow-ups, and a write-back to `lead_call_logs`, `leads` and `lead_status_logs` after every call. It can run in dry-run or live mode.
- **Admin:** users, campaigns, lead upload, data reassignment, settings, audit log, and automatic backups every 6 hours.

## New in 1.8.6
- Inbound sources: one inbound campaign per advertising source, several numbers each; GSM SIMs mapped to a source (GSM page → Inbound source).
- Top-10 priority agents per inbound source, in order, with instant fallback to the next free agent.
- IVR menu ("press 1 for …") with a greeting uploaded as WAV/MP3 in the campaign.
- SIMs dedicated to one agent; gateway and SIM registration monitoring with alerts; SIM-wise report for any dates.
- Own-WhatsApp activity per agent (messages sent/received, chats, WhatsApp calls, call time) via the free AK WhatsApp Counter (install/windows/wa-counter) and ActivityWatch.
- Walk-ins & revenue report per campaign (New-CRM appointments + Old-CRM bills, read-only).
- New guides: Team Leader Manual, Maintenance & Support Procedure. Sized for 60 agents.

## New in 1.8
- **Preview mode** for Fresh Leads (15 s countdown) and a **Daily Dump – My Own Leads** campaign per agent: owner-only, not connected → back to the same agent every 2 hours (5 tries), fresh attempts every morning, optional morning auto-import from New-CRM.
- **International calling for Team Leaders only** through SIMs marked 🌍 on the GSM page (daily limit per TL). Seven TL accounts (tl.<name> / Leader@2026) are created on first start.
- **Fixes:** predictive over-dialling (abandons now held under the 3% cap with an automatic brake), no calls routed to agents whose browser is closed, auto-close of an abandoned wrap-up after 2 minutes offline, crash/restart recovery, stuck-lead sweeper, auto-answer toggle for inbound.
- **Free by default:** WhatsApp Business API (WATI) and DLT SMS are optional and switched off; everything else is open source on your own server.
- New guides: Troubleshooting Guide, Benefits & Productivity Playbook.

## PC activity tracking (1.7)
Optional. ActivityWatch (free, open source) on each agent PC; the dialer page reads today's app/window time from it on that PC, categorises it there (WhatsApp, dialer, CRM, other work, non-work, away) and sends only totals. Shown on the User-wise View with alerts. Install: `install/windows/install-activitywatch.ps1 -DialerUrl http://<server>:8080`, then Settings → PC activity tracking → On. No screenshots or keystrokes.

## User-wise View (1.6.1)
Admin and supervisors: one card per agent with live state, time bar, calls by route (SIM / line / WhatsApp), WhatsApp, SMS, CRM % and attention flags; table view with CSV.

## SMS & WhatsApp (new in 1.5)
- Every agent can send approved **WhatsApp** (WATI Business API, or click-to-chat) and **SMS** (GSM gateway SIMs or a DLT provider) templates from the calling panel and My Data.
- Full tracking: queued → sent → delivered → read → replied / failed, per agent, template, SIM and hour; customer replies go to the agent's inbox; STOP replies are blocked automatically.
- Limits: per agent per day, per customer per day, per SIM per day/hour, sending hours, own leads only.
- Supervisor page **SMS & WhatsApp**, wallboard tile, Reports → SMS & WhatsApp, CSV export.
- Setup: Settings → SMS & WhatsApp. Webhooks: `/api/hooks/wati?token=…` and `/api/hooks/sms?token=…`. Ships in Simulate mode.
- **Agents' own WhatsApp (1.6):** each agent's company WhatsApp Business number (Users → Agent's WhatsApp number) opens in WhatsApp Desktop from the dialer for chats and WhatsApp calls. WhatsApp calls are timed as calls (Customer answered / No answer / End), go through the CRM form and are written to New-CRM; no dialer caps on own-WhatsApp. Not recorded (WhatsApp is encrypted).
- See docs/AK_Dialer_Pro_SMS_WhatsApp_Guide.pdf.

## Simulator vs live calls
Out of the box the dialer runs in **Simulator** mode. Simulated agents and customers keep every screen alive for training and demos, and no real call is placed.
For live calls, follow `install/asterisk/README.md`. You need a SIP trunk from your telecom operator and a telecom engineer to commission Asterisk.

## Go-live checklist
1. Change every default password. Rename the users and set each agent's extension and New-CRM user ID.
2. **Settings → Simulation:** turn simulated agents **Off**.
3. **Settings → Telephony:** switch to Asterisk once the engineer's tests pass.
4. **Settings → New-CRM:** run in Dry run for a week and compare the logs with the CRM, then switch to Live. The MySQL user only needs INSERT/UPDATE on `lead_call_logs`, `leads` and `lead_status_logs`.
5. Set each campaign's caller ID: 140-series for promotional calls, 1600-series for service and transactional calls. Also set its calling hours and its abandon cap.
6. Train each role using the PDF manuals in `docs/`.


## Repair tool

`sudo -u akdialer AKD_DATA=/var/lib/akdialer node /opt/akdialer/install/akd-repair.js help` — status, database check, backup / restore, password reset, emergency switch to simulator, SIM unblock and more. Windows: `cd C:\AKDialer` then `node install\akd-repair.js help`. Every command is explained in the Troubleshooting Guide.
