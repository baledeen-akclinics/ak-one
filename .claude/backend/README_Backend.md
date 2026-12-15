# AK Clinics Android Dialer: Backend API, WebSocket DTOs & Database Schema

> **STATUS — TARGET / PROPOSED CONTRACT (not live).** The consumable, authoritative contract is
> `.claude/backend/CRM_API_v1.md` (generated from the staging Swagger). Anything below that is **not** in
> `CRM_API_v1.md` is `PENDING` — do not call it or invent substitutes; track it in the Gap Register
> (`CRM_API_v1.md` §4). Known divergences in the live API: integer IDs (not UUIDs), `{status, code, message, data}`
> response envelope, `GET /auth/me` instead of `GET /users/me`, login body is `{email, password}` only,
> permission-based access (`roles[]` + `permissions[]` + `is_super_admin`), and Passport refresh-token rotation via
> `POST /auth/refresh`.

## 1. Database Schema (PostgreSQL 16)

All primary keys use `UUID` (`gen_random_uuid()`) and all timestamps are stored in UTC (`TIMESTAMPTZ`).

### 1.1 `teams`
Stores team groupings managed by Team Leaders.

| Column | Data Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PRIMARY KEY` | Unique team identifier |
| `name` | `VARCHAR(100)` | `NOT NULL` | Team name (e.g., "Hair Transplant - Team A") |
| `team_leader_id` | `UUID` | `NULLABLE` | References `users(id)` |
| `is_active` | `BOOLEAN` | `DEFAULT TRUE` | Soft-active flag |
| `created_at` | `TIMESTAMPTZ` | `DEFAULT NOW()` | Creation timestamp |

### 1.2 `users`
Stores Agents, Team Leaders, Supervisors, and Admins with hierarchical reporting.

| Column | Data Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PRIMARY KEY` | Unique user identifier |
| `crm_user_id` | `VARCHAR(64)` | `UNIQUE, NULLABLE` | Mapped user ID in existing CRM |
| `full_name` | `VARCHAR(120)` | `NOT NULL` | Full display name |
| `email` | `VARCHAR(150)` | `UNIQUE, NOT NULL` | Login email |
| `password_hash` | `TEXT` | `NOT NULL` | Bcrypt/Argon2 password hash |
| `role` | `VARCHAR(20)` | `NOT NULL` | `AGENT`, `TEAM_LEADER`, `SUPERVISOR`, `ADMIN` |
| `team_id` | `UUID` | `FK -> teams(id)` | Assigned team |
| `reports_to_id` | `UUID` | `FK -> users(id)` | Direct superior (TL $\rightarrow$ Supervisor $\rightarrow$ Admin) |
| `assigned_sim_number` | `VARCHAR(20)` | `NULLABLE` | Company SIM phone number |
| `is_active` | `BOOLEAN` | `DEFAULT TRUE` | Account enabled/disabled flag |
| `created_at` | `TIMESTAMPTZ` | `DEFAULT NOW()` | Creation timestamp |
| `updated_at` | `TIMESTAMPTZ` | `DEFAULT NOW()` | Last update timestamp |

### 1.3 `campaigns`
Represents calling campaigns fetched from the CRM.

| Column | Data Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PRIMARY KEY` | Unique campaign ID |
| `crm_campaign_id` | `VARCHAR(64)` | `UNIQUE, NULLABLE` | Mapped campaign ID in CRM |
| `name` | `VARCHAR(150)` | `NOT NULL` | Campaign title |
| `description` | `TEXT` | `NULLABLE` | Campaign instructions/script summary |
| `status` | `VARCHAR(20)` | `DEFAULT 'ACTIVE'` | `ACTIVE`, `PAUSED`, `ARCHIVED` |
| `created_at` | `TIMESTAMPTZ` | `DEFAULT NOW()` | Creation timestamp |

### 1.4 `leads` (Customers)
Stores customer contact records assigned to agents per campaign.

| Column | Data Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PRIMARY KEY` | Unique lead ID |
| `crm_lead_id` | `VARCHAR(64)` | `UNIQUE, NULLABLE` | External CRM lead ID |
| `campaign_id` | `UUID` | `FK -> campaigns(id)` | Associated campaign |
| `assigned_agent_id` | `UUID` | `FK -> users(id)` | Agent responsible for calling |
| `full_name` | `VARCHAR(120)` | `NOT NULL` | Customer name |
| `phone_number` | `VARCHAR(20)` | `NOT NULL` | Normalized E.164 number (e.g., `+919876543210`) |
| `alternate_phone` | `VARCHAR(20)` | `NULLABLE` | Secondary contact number |
| `lead_status` | `VARCHAR(30)` | `DEFAULT 'NEW'` | `NEW`, `PENDING_BACKLOG`, `CALLBACK`, `CONTACTED`, `ONBOARDED`, `NOT_INTERESTED` |
| `lead_tier` | `VARCHAR(20)` | `DEFAULT 'STANDARD'` | `STANDARD`, `HIGH_VALUE` (for high-end client KPI tracking) |
| `is_onboarded` | `BOOLEAN` | `DEFAULT FALSE` | True when customer converts/onboards |
| `deal_value` | `NUMERIC(12,2)` | `DEFAULT 0.00` | Optional revenue/package value for KPI screen |
| `attempt_count` | `INTEGER` | `DEFAULT 0` | Total outbound call attempts made |
| `last_called_at` | `TIMESTAMPTZ` | `NULLABLE` | Timestamp of most recent call |
| `next_followup_at` | `TIMESTAMPTZ` | `NULLABLE` | Scheduled callback time |
| `notes` | `TEXT` | `NULLABLE` | Latest agent/CRM remarks |
| `is_deleted` | `BOOLEAN` | `DEFAULT FALSE` | Soft-delete flag |
| `created_at` | `TIMESTAMPTZ` | `DEFAULT NOW()` | Creation timestamp |
| `updated_at` | `TIMESTAMPTZ` | `DEFAULT NOW()` | Last update timestamp |

*Indexes:* `idx_leads_agent_campaign (assigned_agent_id, campaign_id, lead_status)`, `idx_leads_phone (phone_number)`.

### 1.5 `scheduled_call_queue`
Powers the sequential 5-minute / 10-minute notification + auto-dial backlog and missed callback queue.

| Column | Data Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PRIMARY KEY` | Unique queue item ID |
| `agent_id` | `UUID` | `FK -> users(id)` | Target agent |
| `lead_id` | `UUID` | `FK -> leads(id)` | Customer to be auto-called |
| `queue_type` | `VARCHAR(30)` | `NOT NULL` | `YESTERDAY_BACKLOG`, `MISSED_INCOMING`, `REQUESTED_CALLBACK` |
| `sequence_order` | `INTEGER` | `NOT NULL` | Order of execution (`1, 2, 3...`) |
| `delay_minutes` | `INTEGER` | `DEFAULT 5` | Wait interval before dialing (`5`, `10`, etc.) |
| `scheduled_for` | `TIMESTAMPTZ` | `NOT NULL` | Target auto-dial timestamp |
| `status` | `VARCHAR(20)` | `DEFAULT 'PENDING'` | `PENDING`, `NOTIFIED`, `SNOOZED`, `COMPLETED`, `CANCELLED` |
| `created_at` | `TIMESTAMPTZ` | `DEFAULT NOW()` | Creation timestamp |

### 1.6 `call_logs`
Stores every incoming and outgoing call event synced from the Android app.

| Column | Data Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PRIMARY KEY` | Unique call log ID |
| `client_call_uuid` | `UUID` | `UNIQUE, NOT NULL` | Idempotency key generated on Android to prevent duplicate syncs |
| `lead_id` | `UUID` | `FK -> leads(id), NULLABLE` | Linked customer (`NULL` if unrecognized number) |
| `agent_id` | `UUID` | `FK -> users(id)` | Agent who handled the call |
| `campaign_id` | `UUID` | `FK -> campaigns(id), NULLABLE` | Associated campaign |
| `phone_number` | `VARCHAR(20)` | `NOT NULL` | Dialed or caller phone number |
| `direction` | `VARCHAR(15)` | `NOT NULL` | `OUTBOUND`, `INBOUND` |
| `dial_trigger` | `VARCHAR(20)` | `DEFAULT 'MANUAL'` | `MANUAL_TAP`, `AUTO_SCHEDULER`, `INCOMING` |
| `is_connected` | `BOOLEAN` | `NOT NULL` | `TRUE` if `duration_seconds > 0`, else `FALSE` |
| `duration_seconds` | `INTEGER` | `DEFAULT 0` | Exact connected talk duration from `CallLog.Calls` |
| `disposition` | `VARCHAR(50)` | `NULLABLE` | e.g., `INTERESTED`, `CALLBACK_LATER`, `ONBOARDED`, `NO_RESPONSE` |
| `notes` | `TEXT` | `NULLABLE` | Call summary notes |
| `started_at` | `TIMESTAMPTZ` | `NOT NULL` | Call initiation timestamp |
| `ended_at` | `TIMESTAMPTZ` | `NOT NULL` | Call disconnection timestamp |
| `created_at` | `TIMESTAMPTZ` | `DEFAULT NOW()` | Sync timestamp |

### 1.7 `call_recordings`
Stores metadata and cloud URLs for uploaded call recordings (once uploaded, local phone copies are deleted).

| Column | Data Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PRIMARY KEY` | Unique recording ID |
| `call_log_id` | `UUID` | `UNIQUE, FK -> call_logs(id)` | Parent call log |
| `agent_id` | `UUID` | `FK -> users(id)` | Agent ID |
| `file_url` | `TEXT` | `NOT NULL` | S3 / Cloud storage URL |
| `storage_key` | `TEXT` | `NOT NULL` | Object storage path/key |
| `file_size_bytes` | `BIGINT` | `NOT NULL` | Uploaded audio file size |
| `mime_type` | `VARCHAR(30)` | `NOT NULL` | e.g., `audio/mp4`, `audio/mpeg`, `audio/amr` |
| `uploaded_at` | `TIMESTAMPTZ` | `DEFAULT NOW()` | Upload completion timestamp |

### 1.8 `agent_live_status` & `agent_status_history`
Tracks current real-time state and historical transitions for availability reporting.

**Table: `agent_live_status`**

| Column | Data Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `agent_id` | `UUID` | `PRIMARY KEY, FK -> users(id)` | Agent ID |
| `current_status` | `VARCHAR(20)` | `NOT NULL` | `ONLINE`, `IDLE`, `ON_CALL`, `OFFLINE` |
| `active_lead_id` | `UUID` | `NULLABLE` | Current customer being called (when `ON_CALL`) |
| `battery_percent` | `INTEGER` | `NULLABLE` | Agent phone battery level (`0–100`) |
| `last_heartbeat_at` | `TIMESTAMPTZ` | `NOT NULL` | Updated on every WebSocket ping |
| `status_since` | `TIMESTAMPTZ` | `NOT NULL` | When the agent entered `current_status` |

**Table: `agent_status_history`**

| Column | Data Type | Constraints | Description |
| :--- | :--- | :--- | :--- |
| `id` | `UUID` | `PRIMARY KEY` | History entry ID |
| `agent_id` | `UUID` | `FK -> users(id)` | Agent ID |
| `status` | `VARCHAR(20)` | `NOT NULL` | `ONLINE`, `IDLE`, `ON_CALL`, `OFFLINE` |
| `started_at` | `TIMESTAMPTZ` | `NOT NULL` | State start time |
| `ended_at` | `TIMESTAMPTZ` | `NULLABLE` | State end time (`NULL` if active) |
| `duration_seconds` | `INTEGER` | `DEFAULT 0` | Calculated duration upon state exit |

---

## 2. REST API Endpoints (`GET`, `POST`, `PUT`, `DELETE`)

**Base URL:** `https://api.akclinics-dialer.com/api/v1`  
**Standard Headers (all authenticated endpoints):**
* `Authorization: Bearer <access_token>`
* `Content-Type: application/json`
* `X-Device-Id: <android_device_uuid>`

### 2.1 Authentication & Profile

#### 1. `POST /auth/login`
Authenticates an agent or supervisor using email and password.
* **Request Body:**
```json
{
  "email": "rohit.sharma@akclinics.com",
  "password": "StrongPassword@123",
  "device_id": "android-9f8e7d6c",
  "fcm_token": "eXaMpLeFcMtOkEn..."
}
```
* **Response (`200 OK`):**
```json
{
  "access_token": "eyJhbGciOiJIUzI1NiIs...",
  "refresh_token": "dGhpcyBpcyBhIHJlZnJlc2g...",
  "expires_in": 86400,
  "user": {
    "id": "550e8400-e29b-41d4-a716-446655440000",
    "full_name": "Rohit Sharma",
    "email": "rohit.sharma@akclinics.com",
    "role": "AGENT",
    "team_id": "770e8400-e29b-41d4-a716-446655440111",
    "assigned_sim_number": "+919876543210"
  }
}
```

#### 2. `POST /auth/logout`
Logs the user out and immediately sets their live status to `OFFLINE`.
* **Request Body:** `{ "device_id": "android-9f8e7d6c" }`
* **Response (`200 OK`):** `{ "status": "OFFLINE", "message": "Logged out successfully" }`

#### 3. `GET /users/me`
Fetches current user profile, role permissions, and active duty configuration.
* **Response (`200 OK`):**
```json
{
  "id": "550e8400-e29b-41d4-a716-446655440000",
  "full_name": "Rohit Sharma",
  "role": "AGENT",
  "team_name": "Hair Transplant - Team A",
  "config": {
    "idle_timeout_seconds": 300,
    "heartbeat_interval_seconds": 25,
    "default_scheduler_delay_minutes": 5
  }
}
```

---

### 2.2 Campaigns & Customer Lists

#### 4. `GET /campaigns`
Fetches all campaigns assigned to the logged-in agent with lead counts.
* **Query Params:** `?status=ACTIVE`
* **Response (`200 OK`):**
```json
{
  "campaigns": [
    {
      "id": "111e8400-e29b-41d4-a716-446655440001",
      "name": "Delhi Hair Transplant Leads - Dec",
      "status": "ACTIVE",
      "total_leads": 45,
      "pending_leads": 18,
      "completed_leads": 27
    }
  ]
}
```

#### 5. `GET /campaigns/{campaignId}/leads`
Fetches the customer list for a specific campaign.
* **Query Params:** `?status=NEW&tier=HIGH_VALUE&search=98765&page=1&limit=25`
* **Response (`200 OK`):**
```json
{
  "page": 1,
  "limit": 25,
  "total_records": 18,
  "leads": [
    {
      "id": "222e8400-e29b-41d4-a716-446655440002",
      "crm_lead_id": "CRM-90412",
      "full_name": "Ananya Verma",
      "phone_number": "+919811223344",
      "alternate_phone": null,
      "lead_status": "NEW",
      "lead_tier": "HIGH_VALUE",
      "is_onboarded": false,
      "attempt_count": 0,
      "last_called_at": null,
      "next_followup_at": null,
      "notes": "Enquired via Instagram ad for PRP session"
    }
  ]
}
```

#### 6. `GET /leads/{leadId}`
Fetches complete customer profile along with previous call history.
* **Response (`200 OK`):**
```json
{
  "lead": {
    "id": "222e8400-e29b-41d4-a716-446655440002",
    "full_name": "Ananya Verma",
    "phone_number": "+919811223344",
    "lead_status": "CALLBACK",
    "lead_tier": "HIGH_VALUE",
    "is_onboarded": false,
    "deal_value": 45000.0,
    "notes": "Asked to call back after 4 PM"
  },
  "call_history": [
    {
      "id": "333e8400-e29b-41d4-a716-446655440003",
      "direction": "OUTBOUND",
      "is_connected": true,
      "duration_seconds": 142,
      "disposition": "CALLBACK_LATER",
      "started_at": "2026-12-14T10:30:00Z"
    }
  ]
}
```

#### 7. `POST /leads`
Creates a new customer record (used when an unknown incoming caller calls the agent's SIM).
* **Request Body:**
```json
{
  "campaign_id": "111e8400-e29b-41d4-a716-446655440001",
  "full_name": "Vikram Mehta",
  "phone_number": "+919988776655",
  "lead_tier": "STANDARD",
  "notes": "Direct inbound enquiry on company SIM"
}
```
* **Response (`201 Created`):** Returns created lead object with generated `id`.

#### 8. `PUT /leads/{leadId}`
Updates lead status, onboarding/conversion flag, tier, or next follow-up date after a call.
* **Request Body:**
```json
{
  "lead_status": "ONBOARDED",
  "lead_tier": "HIGH_VALUE",
  "is_onboarded": true,
  "deal_value": 65000.0,
  "next_followup_at": null,
  "notes": "Booked consultation & paid advance"
}
```
* **Response (`200 OK`):** `{ "id": "222e8400...", "updated": true }`

#### 9. `DELETE /leads/{leadId}`
Soft-deletes a duplicate or invalid phone number from the agent's active list.
* **Response (`200 OK`):** `{ "id": "222e8400...", "deleted": true }`

---

### 2.3 Auto-Call Scheduler (Pending Backlog & Missed Callbacks)

#### 10. `GET /scheduler/queue`
Fetches the sequential auto-dial list (yesterday's pending backlog + missed/callback calls) with countdown intervals.
* **Query Params:** `?status=PENDING`
* **Response (`200 OK`):**
```json
{
  "queue": [
    {
      "queue_item_id": "444e8400-e29b-41d4-a716-446655440004",
      "sequence_order": 1,
      "queue_type": "YESTERDAY_BACKLOG",
      "delay_minutes": 5,
      "scheduled_for": "2026-12-15T04:35:00Z",
      "status": "PENDING",
      "lead": {
        "id": "222e8400-e29b-41d4-a716-446655440002",
        "full_name": "Ananya Verma",
        "phone_number": "+919811223344"
      }
    },
    {
      "queue_item_id": "444e8400-e29b-41d4-a716-446655440005",
      "sequence_order": 2,
      "queue_type": "MISSED_INCOMING",
      "delay_minutes": 5,
      "scheduled_for": "2026-12-15T04:40:00Z",
      "status": "PENDING",
      "lead": {
        "id": "222e8400-e29b-41d4-a716-446655440009",
        "full_name": "Karan Kapoor",
        "phone_number": "+919822334455"
      }
    }
  ]
}
```

#### 11. `POST /scheduler/queue`
Adds a missed incoming call or requested callback into the sequential auto-call queue.
* **Request Body:**
```json
{
  "lead_id": "222e8400-e29b-41d4-a716-446655440009",
  "queue_type": "MISSED_INCOMING",
  "delay_minutes": 10
}
```
* **Response (`201 Created`):** Returns the newly queued item with `sequence_order` and `scheduled_for`.

#### 12. `PUT /scheduler/queue/{queueItemId}`
Updates a scheduled call state when the notification fires (`NOTIFIED`), when the agent snoozes (`SNOOZED`), or after the call completes (`COMPLETED`).
* **Request Body:**
```json
{
  "status": "SNOOZED",
  "delay_minutes": 10
}
```
* **Response (`200 OK`):** `{ "queue_item_id": "444e8400...", "status": "SNOOZED", "new_scheduled_for": "2026-12-15T04:50:00Z" }`

#### 13. `DELETE /scheduler/queue/{queueItemId}`
Cancels/removes an item from the auto-dial queue if the customer already called back or no longer needs auto-dialing.
* **Response (`200 OK`):** `{ "queue_item_id": "444e8400...", "status": "CANCELLED" }`

---

### 2.4 Call Logging & Call Recording Upload

#### 14. `POST /calls/log`
Submits call result (connected vs. not connected + exact talk duration) immediately after a call ends.
* **Request Body:**
```json
{
  "client_call_uuid": "999e8400-e29b-41d4-a716-446655440099",
  "lead_id": "222e8400-e29b-41d4-a716-446655440002",
  "campaign_id": "111e8400-e29b-41d4-a716-446655440001",
  "phone_number": "+919811223344",
  "direction": "OUTBOUND",
  "dial_trigger": "AUTO_SCHEDULER",
  "is_connected": true,
  "duration_seconds": 185,
  "disposition": "INTERESTED",
  "notes": "Patient wants Saturday appointment",
  "started_at": "2026-12-15T04:35:02Z",
  "ended_at": "2026-12-15T04:38:15Z"
}
```
* **Response (`201 Created`):**
```json
{
  "call_log_id": "333e8400-e29b-41d4-a716-446655440010",
  "recording_upload_required": true
}
```

#### 15. `POST /calls/log/batch`
Bulk uploads locally cached call logs when network connectivity returns.
* **Request Body:** `{ "calls": [ { /* same schema as POST /calls/log */ } ] }`
* **Response (`200 OK`):** `{ "synced_count": 4, "failed_uuids": [] }`

#### 16. `PUT /calls/{callLogId}`
Updates disposition or notes on an already synced call log (when the agent submits feedback 30 seconds after the call auto-logged).
* **Request Body:**
```json
{
  "disposition": "ONBOARDED",
  "notes": "Confirmed package booking"
}
```
* **Response (`200 OK`):** `{ "call_log_id": "333e8400...", "updated": true }`

#### 17. `POST /calls/{callLogId}/recording`
Uploads the local call recording file (`multipart/form-data`). Once `200 OK` is returned, the Android app safely deletes the local file.
* **Headers:** `Content-Type: multipart/form-data`
* **Form Fields:**
  * `audio_file`: Binary file (`.m4a`, `.mp3`, `.amr`)
  * `duration_seconds`: `185` (Integer)
* **Response (`200 OK`):**
```json
{
  "recording_id": "888e8400-e29b-41d4-a716-446655440088",
  "call_log_id": "333e8400-e29b-41d4-a716-446655440010",
  "file_url": "https://cdn.akclinics-dialer.com/recordings/2026/12/15/333e8400.m4a",
  "safe_to_delete_local": true
}
```

#### 18. `DELETE /calls/{callLogId}/recording`
Allows Admins/QA to delete corrupted or test audio files from cloud storage.
* **Response (`200 OK`):** `{ "recording_id": "888e8400...", "deleted": true }`

---

### 2.5 Live Agent Status & Performance KPIs

#### 19. `PUT /agents/status`
REST endpoint to update agent live status (used alongside WebSocket events for guaranteed delivery).
* **Request Body:**
```json
{
  "status": "IDLE",
  "active_lead_id": null,
  "battery_percent": 78
}
```
* **Response (`200 OK`):** `{ "status": "IDLE", "updated_at": "2026-12-15T05:00:00Z" }`

#### 20. `GET /agents/live-status`
For **Team Leaders, Supervisors, and Admins**: returns live availability of all agents within their hierarchy scope.
* **Query Params:** `?team_id=770e8400...&status=ON_CALL`
* **Response (`200 OK`):**
```json
{
  "summary": {
    "total_agents": 20,
    "online": 11,
    "on_call": 6,
    "idle": 2,
    "offline": 1
  },
  "agents": [
    {
      "agent_id": "550e8400-e29b-41d4-a716-446655440000",
      "full_name": "Rohit Sharma",
      "team_name": "Hair Transplant - Team A",
      "current_status": "ON_CALL",
      "active_customer_name": "Ananya Verma",
      "status_since": "2026-12-15T04:35:02Z",
      "seconds_in_current_status": 112,
      "battery_percent": 78
    }
  ]
}
```

#### 21. `GET /performance/me`
Powers the Agent Performance & KPI screen.
* **Query Params:** `?period=TODAY` (`TODAY`, `WEEK`, `MONTH`, or `?from=2026-12-01&to=2026-12-15`)
* **Response (`200 OK`):**
```json
{
  "period": "TODAY",
  "kpis": {
    "total_calls_made": 42,
    "connected_calls": 29,
    "not_connected_calls": 13,
    "connect_rate_percent": 69.05,
    "total_talk_duration_seconds": 5420,
    "average_talk_duration_seconds": 186,
    "pending_calls_cleared": 14,
    "customers_onboarded": 4,
    "high_value_clients_onboarded": 2,
    "total_revenue_onboarded": 135000.00,
    "active_online_seconds": 18400,
    "idle_seconds": 1200
  }
}
```

#### 22. `GET /performance/team`
For **Team Leaders, Supervisors, and Admins**: returns comparative KPI breakdown per agent under their hierarchy.
* **Query Params:** `?period=TODAY&team_id=770e8400...`
* **Response (`200 OK`):**
```json
{
  "period": "TODAY",
  "team_totals": {
    "total_calls_made": 380,
    "connected_calls": 255,
    "customers_onboarded": 22,
    "high_value_clients_onboarded": 9
  },
  "agent_breakdown": [
    {
      "agent_id": "550e8400-e29b-41d4-a716-446655440000",
      "full_name": "Rohit Sharma",
      "total_calls_made": 42,
      "connected_calls": 29,
      "total_talk_duration_seconds": 5420,
      "average_talk_duration_seconds": 186,
      "customers_onboarded": 4,
      "high_value_clients_onboarded": 2
    }
  ]
}
```

---

## 3. WebSocket Connection & DTO Schemas

**Endpoint:** `wss://api.akclinics-dialer.com/ws/dialer?token=<access_token>`

### 3.1 Why WebSocket Is Used Here
1. **Connection Pulse (Heartbeat):** Every **25 seconds**, the Android app sends a lightweight `PING` packet. If the server misses **2 consecutive pings (~55 seconds)** due to internet loss, phone shutdown, or force-stop, the server automatically marks the agent `OFFLINE` and notifies their supervisor.
2. **Instant Status Transitions:** Flips agent status between `ONLINE`, `IDLE`, `ON_CALL`, and `OFFLINE` in under 100 ms.
3. **Live Supervisor Feed:** Pushes real-time state changes to Team Leaders, Supervisors, and Admins without polling.

### 3.2 Base WebSocket Envelope DTO (`WsEnvelope<T>`)
Every message sent in either direction follows this JSON wrapper:

```json
{
  "event": "EVENT_NAME",
  "message_id": "msg-uuid-1234",
  "timestamp": "2026-12-15T04:35:00Z",
  "payload": {}
}
```

### 3.3 Client $\rightarrow$ Server DTOs (Android App to Backend)

#### A. `PING` (Connection Pulse — Sent every 25s)
```json
{
  "event": "PING",
  "message_id": "a1b2c3d4-0001",
  "timestamp": "2026-12-15T04:35:25Z",
  "payload": {
    "current_status": "ONLINE",
    "battery_percent": 82,
    "network_type": "WIFI"
  }
}
```

#### B. `AGENT_STATUS_CHANGE` (Sent immediately on app open, idle timer trigger, call start/end, or app close)
```json
{
  "event": "AGENT_STATUS_CHANGE",
  "message_id": "a1b2c3d4-0002",
  "timestamp": "2026-12-15T04:36:00Z",
  "payload": {
    "status": "ON_CALL",
    "active_lead_id": "222e8400-e29b-41d4-a716-446655440002",
    "active_phone_number": "+919811223344",
    "direction": "OUTBOUND"
  }
}
```
*Allowed `status` values:* `"ONLINE"`, `"IDLE"`, `"ON_CALL"`, `"OFFLINE"`.

#### C. `SUBSCRIBE_HIERARCHY_FEED` (Sent by Team Leader / Supervisor / Admin on opening Live Monitor)
```json
{
  "event": "SUBSCRIBE_HIERARCHY_FEED",
  "message_id": "a1b2c3d4-0003",
  "timestamp": "2026-12-15T04:36:05Z",
  "payload": {
    "team_id": null
  }
}
```
*(Backend automatically restricts results to agents reporting under the authenticated user's hierarchy.)*

---

### 3.4 Server $\rightarrow$ Client DTOs (Backend to Android App / Dashboard)

#### A. `PONG` (Heartbeat Acknowledgment)
```json
{
  "event": "PONG",
  "message_id": "srv-9901",
  "timestamp": "2026-12-15T04:35:25Z",
  "payload": {
    "server_time": "2026-12-15T04:35:25Z"
  }
}
```

#### B. `AGENT_STATUS_BROADCAST` (Pushed to Team Leaders, Supervisors & Admins)
```json
{
  "event": "AGENT_STATUS_BROADCAST",
  "message_id": "srv-9902",
  "timestamp": "2026-12-15T04:36:00Z",
  "payload": {
    "agent_id": "550e8400-e29b-41d4-a716-446655440000",
    "full_name": "Rohit Sharma",
    "previous_status": "ONLINE",
    "current_status": "ON_CALL",
    "active_customer_name": "Ananya Verma",
    "status_since": "2026-12-15T04:36:00Z"
  }
}
```

#### C. `QUEUE_SYNC_REQUIRED` (Pushed if CRM assigns urgent callback leads while app is open)
```json
{
  "event": "QUEUE_SYNC_REQUIRED",
  "message_id": "srv-9903",
  "timestamp": "2026-12-15T04:40:00Z",
  "payload": {
    "reason": "NEW_CALLBACK_ASSIGNED",
    "campaign_id": "111e8400-e29b-41d4-a716-446655440001"
  }
}
```

#### D. `ERROR` (Token expiry or invalid payload notification)
```json
{
  "event": "ERROR",
  "message_id": "srv-9904",
  "timestamp": "2026-12-15T04:41:00Z",
  "payload": {
    "code": "TOKEN_EXPIRED",
    "message": "Access token expired. Please refresh token and reconnect."
  }
}
```