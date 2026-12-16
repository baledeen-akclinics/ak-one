---
name: room-offline-first
description: Implements Room 2.6+ databases with KSP, indices, unique constraints, reactive Flow DAOs, @Transaction atomic sync, offline-first repositories, WorkManager background sync (@HiltWorker), and Room instrumented testing. Use when implementing DialerDatabase, entities, DAOs, offline repositories, CallLogSyncWorker, or RecordingUploadWorker.
---

# Room Database & Offline-First Sync Guidelines

Grounded in official Android Room & Offline-First docs (`developer.android.com/topic/architecture/data-layer/offline-first`, `developer.android.com/training/data-storage/room`) and `.claude/harness/harness.md`.

## 1. Room Setup & Schema Discipline (`DialerDatabase`)

- **KSP Codegen:** Use `ksp(libs.androidx.room.compiler)` (never `kapt`). Set `exportSchema = true` and configure `ksp { arg("room.schemaLocation", "$projectDir/schemas") }` so schema JSONs are versioned and testable.
- **Required Entities & Indices (`harness.md`):**
  - Tables (see `harness.md` Pass 0.1.3): `leads`, `lead_statuses`, `procedure_categories`, `countries`, `pending_call_logs`, plus shells `scheduled_calls` and `pending_recordings`. No `campaigns` table (Dump 1 replaces campaigns).
  - `leads`: add composite index on `(lead_owner_id, lead_status_id)` and indices on `(phone_last10)` and `(followup_date)`.
  - `pending_call_logs`: enforce a **unique index** on `client_call_uuid` so retries and batch syncs never duplicate records.
- **Key Types (live CRM contract):** server primary keys are `Long` (CRM integer IDs: `lead.id`, `call_log_id`, `lead_status.id`). Only `client_call_uuid` is a client-generated `String` UUID. Store `lead_status_id` + cached `lead_status_name` rather than a hardcoded enum (statuses are a server master list from `GET /leads/lead-statuses`).
- **Masked PII:** never persist a masked `mobile` as a dialable `phone_number`; store a `isPhoneMasked` flag (gap G-03).
- **Migrations:** Never use `fallbackToDestructiveMigration()` in production builds after schema v1 stabilizes. Write explicit `Migration(from, to)` or `@AutoMigration` and verify with `MigrationTestHelper`.

## 2. Asynchronous DAOs & Atomic Transactions

- **Reactive Reads (`Flow`):** Return `Flow<List<...>>` or `Flow<Entity?>` from `@Query` methods so Compose UI automatically reflects local updates even offline.
- **One-Shot Writes (`suspend`):** Mark `@Insert`, `@Upsert`, `@Update`, `@Delete`, and one-shot `@Query` methods as `suspend` (Room runs them off the main thread automatically).
- **Atomic Sync (`@Transaction`):** Wrap multi-step refresh/upsert operations (e.g., `refreshCampaigns()`, `replaceCampaignLeads()`) in `@Transaction` so UI never observes a half-deleted/half-inserted table.
- **Fast Phone Lookup:** Persist normalized phone digits or query with `PhoneNormalizer.last10Digits(rawPhone)` for `findLeadByPhone()` inbound caller resolution.

## 3. Offline-First Repository & Idempotency Rules

- **Local Source of Truth:** Screens read strictly from Room `Flow`s, never directly from Retrofit responses. Network sync writes into Room inside `@Transaction`.
- **Write-Before-Network (CRITICAL for Call Logs & Recordings):**
  1. Generate `client_call_uuid = UUID.randomUUID().toString()` **before** any API request.
  2. Insert `PendingCallLogEntity` (`syncStatus = PENDING`) into Room **first**.
  3. Enqueue `CallLogSyncWorker` via `WorkManager` (`NetworkType.CONNECTED`, exponential backoff). Live endpoint today: `POST /leads/{lead}/call-logs` (`CRM_API_v1.md` §3.2); target `POST /calls/log` + `/batch` are PENDING (gap G-09).
  4. Mark `SYNCED` and store server `call_log_id` (`Long`) only after a `2xx` with envelope `status == true`.
  5. Until the server accepts `client_call_uuid`, the worker must record an `IN_FLIGHT` state before sending and must not blindly resend a request whose outcome is unknown (timeout after body sent) — mark it `NEEDS_RECONCILIATION` instead to avoid duplicate CRM call logs.
- **Optimistic UI Updates:** For lead updates when offline, update the Room row immediately with a pending/dirty flag and reconcile on server response (live lead updates happen through the call-log POST; standalone `PUT /leads/{id}` is PENDING, gap G-07).
- **Logout Cleanup:** On `POST /auth/logout`, invoke `database.clearAllTables()` inside a `withContext(ioDispatcher)` coroutine so agent data never leaks across shift logins.

## 4. `WorkManager` Integration (`@HiltWorker`)

- Implement `Configuration.Provider` on `DialerApplication` using `HiltWorkerFactory`, and disable the default `WorkManagerInitializer` in `AndroidManifest.xml` (`tools:node="remove"`).
- Use `ExistingWorkPolicy.KEEP` or `APPEND_OR_REPLACE` with unique work names for `CallLogSyncWorker` and `RecordingUploadWorker`.
- **`RecordingUploadWorker` Safety Rule (endpoint PENDING, gap G-11):** Verify file write stability (`FileStabilityChecker`), upload via multipart `POST /calls/{id}/recording`, and **ONLY** delete the local audio file if HTTP `200 OK` explicitly returns `"safe_to_delete_local": true`. Return `Result.retry()` on transient `IOException` / `5xx`, and `Result.failure()` on permanent `4xx` validation errors.

## 5. Testing Room (`DialerDatabaseTest`)

- Test DAOs and unique constraints (`client_call_uuid` deduplication, indices, sync-state transitions) using `Room.inMemoryDatabaseBuilder(context, DialerDatabase::class.java).allowMainThreadQueries().build()` in `androidTest/`.
- Close the DB in `@After` tearDown.
