package com.akclinics.dialer.data.local.entity

import androidx.room.ColumnInfo
import androidx.room.Entity
import androidx.room.Index
import androidx.room.PrimaryKey
import com.akclinics.dialer.domain.model.FollowUpStatus
import com.akclinics.dialer.domain.model.QueueItemStatus
import com.akclinics.dialer.domain.model.QueueType
import java.time.Instant

/**
 * Auto-Call Scheduler queue item (table shell — `/scheduler/queue` is PENDING, G-12), including the
 * missed-call ownership fields (G-19).
 */
@Entity(
    tableName = "scheduled_calls",
    indices = [
        Index(value = ["status", "sequence_order"]),
        Index(value = ["owner_user_id"]),
        Index(value = ["phone"]),
    ],
)
data class ScheduledCallEntity(
    /** Server queue item id. */
    @PrimaryKey @ColumnInfo(name = "id") val id: Long,
    /** `null` for an unknown caller (queued by phone number). */
    @ColumnInfo(name = "lead_id") val leadId: Long?,
    @ColumnInfo(name = "lead_name") val leadName: String?,
    @ColumnInfo(name = "phone") val phone: String?,
    @ColumnInfo(name = "queue_type") val queueType: QueueType,
    @ColumnInfo(name = "sequence_order") val sequenceOrder: Int,
    @ColumnInfo(name = "delay_minutes") val delayMinutes: Int,
    @ColumnInfo(name = "scheduled_for") val scheduledFor: Instant?,
    @ColumnInfo(name = "status") val status: QueueItemStatus,

    // Missed-call ownership & follow-up (G-19)
    @ColumnInfo(name = "owner_user_id") val ownerUserId: Long?,
    @ColumnInfo(name = "followup_status") val followupStatus: FollowUpStatus?,
    @ColumnInfo(name = "attempt_count") val attemptCount: Int = 0,
    @ColumnInfo(name = "missed_count") val missedCount: Int = 0,
    @ColumnInfo(name = "missed_at") val missedAt: Instant? = null,
    @ColumnInfo(name = "source_client_call_uuid") val sourceClientCallUuid: String? = null,
)
