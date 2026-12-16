package com.akclinics.dialer.data.local.dao

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import androidx.room.Update
import com.akclinics.dialer.data.local.entity.PendingRecordingEntity
import com.akclinics.dialer.domain.model.RecordingUploadStatus
import kotlinx.coroutines.flow.Flow

@Dao
interface RecordingDao {

    @Insert(onConflict = OnConflictStrategy.ABORT)
    suspend fun insert(recording: PendingRecordingEntity): Long

    @Update
    suspend fun update(recording: PendingRecordingEntity)

    @Query("SELECT * FROM pending_recordings WHERE id = :id")
    suspend fun findById(id: Long): PendingRecordingEntity?

    /** Recordings still on the device that the server has not confirmed. */
    @Query("SELECT COUNT(*) FROM pending_recordings WHERE upload_status != 'UPLOADED' AND local_file_deleted = 0")
    suspend fun countNotUploaded(): Int

    @Query("SELECT COUNT(*) FROM pending_recordings WHERE upload_status = :status")
    fun observeCountByStatus(status: RecordingUploadStatus): Flow<Int>
}
