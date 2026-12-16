package com.akclinics.dialer.data.local.entity

import androidx.room.ColumnInfo
import androidx.room.Entity
import androidx.room.Index
import androidx.room.PrimaryKey
import com.akclinics.dialer.domain.model.CallDirection
import com.akclinics.dialer.domain.model.CallType
import com.akclinics.dialer.domain.model.ConnectionStatus
import com.akclinics.dialer.domain.model.DialTrigger
import com.akclinics.dialer.domain.model.SyncStatus
import com.akclinics.dialer.domain.model.WrapUpState
import java.time.Instant

/**
 * One call seen on the company SIM, written to Room before any network call (guardrail §0.2.4). It carries the
 * telephony facts, the agent's CRM form (sent once via `POST leads/{lead}/call-logs`) and the telephony
 * call-event sync state (G-18). [clientCallUuid] is unique and makes every sync retry idempotent.
 */
@Entity(
    tableName = "pending_call_logs",
    indices = [
        Index(value = ["client_call_uuid"], unique = true),
        Index(value = ["sync_status"]),
        Index(value = ["event_sync_status"]),
        Index(value = ["lead_id"]),
    ],
)
data class PendingCallLogEntity(
    @PrimaryKey(autoGenerate = true) @ColumnInfo(name = "local_id") val localId: Long = 0,
    @ColumnInfo(name = "client_call_uuid") val clientCallUuid: String,
    /** `null` for unknown-number calls. */
    @ColumnInfo(name = "lead_id") val leadId: Long?,
    @ColumnInfo(name = "phone_number") val phoneNumber: String,
    @ColumnInfo(name = "direction") val direction: CallDirection,
    @ColumnInfo(name = "dial_trigger") val dialTrigger: DialTrigger,
    @ColumnInfo(name = "connection_status") val connectionStatus: ConnectionStatus,
    /** Exact talk time from `CallLog.Calls.DURATION`. Never includes ringing time. */
    @ColumnInfo(name = "duration_seconds") val durationSeconds: Long,
    @ColumnInfo(name = "started_at") val startedAt: Instant,
    @ColumnInfo(name = "ended_at") val endedAt: Instant,

    // CRM form fields (LeadCallLogStoreRequest)
    @ColumnInfo(name = "call_summary") val callSummary: String? = null,
    @ColumnInfo(name = "lead_status_id") val leadStatusId: Long? = null,
    @ColumnInfo(name = "followup_date") val followupDate: Instant? = null,
    @ColumnInfo(name = "procedure_category_id") val procedureCategoryId: Long? = null,
    /** Grade 6C / questionnaire fields as JSON until their enums are documented (G-10). */
    @ColumnInfo(name = "extra_fields_json") val extraFieldsJson: String? = null,

    @ColumnInfo(name = "wrap_up_state") val wrapUpState: WrapUpState,
    @ColumnInfo(name = "sync_status") val syncStatus: SyncStatus,
    @ColumnInfo(name = "server_call_log_id") val serverCallLogId: Long? = null,

    // Inbound tracking (decision 2026-12-16)
    @ColumnInfo(name = "call_type") val callType: CallType,
    @ColumnInfo(name = "ring_started_at") val ringStartedAt: Instant? = null,
    @ColumnInfo(name = "answered_at") val answeredAt: Instant? = null,
    /** Inbound only; `null` when the ring start was not observed. */
    @ColumnInfo(name = "ring_duration_seconds") val ringDurationSeconds: Long? = null,
    /** Lead source snapshot at call time (inbound "campaign"). */
    @ColumnInfo(name = "lead_source") val leadSource: String? = null,
    /** Company SIM used for the call (part of the call-event payload, G-18). */
    @ColumnInfo(name = "sim_subscription_id") val simSubscriptionId: Int? = null,
    @ColumnInfo(name = "event_sync_status") val eventSyncStatus: SyncStatus,
)
