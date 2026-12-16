package com.akclinics.dialer.data.local.entity

import androidx.room.ColumnInfo
import androidx.room.Entity
import androidx.room.Index
import androidx.room.PrimaryKey
import com.akclinics.dialer.domain.model.RecordingUploadStatus
import java.time.Instant

/**
 * OEM recording waiting for upload (table shell — the upload endpoint is PENDING, G-11). The local file is
 * deleted only after the server confirms `safe_to_delete_local = true`.
 */
@Entity(
    tableName = "pending_recordings",
    indices = [
        Index(value = ["client_call_uuid"], unique = true),
        Index(value = ["upload_status"]),
    ],
)
data class PendingRecordingEntity(
    @PrimaryKey(autoGenerate = true) @ColumnInfo(name = "id") val id: Long = 0,
    /** Links to `pending_call_logs.client_call_uuid`. */
    @ColumnInfo(name = "client_call_uuid") val clientCallUuid: String,
    @ColumnInfo(name = "local_file_path") val localFilePath: String,
    @ColumnInfo(name = "file_size_bytes") val fileSizeBytes: Long,
    @ColumnInfo(name = "upload_status") val uploadStatus: RecordingUploadStatus,
    @ColumnInfo(name = "server_recording_id") val serverRecordingId: Long? = null,
    @ColumnInfo(name = "local_file_deleted") val localFileDeleted: Boolean = false,
    @ColumnInfo(name = "attempt_count") val attemptCount: Int = 0,
    @ColumnInfo(name = "created_at") val createdAt: Instant,
)
