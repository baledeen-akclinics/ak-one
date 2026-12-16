package com.akclinics.dialer.data.local.dao

import androidx.room.Dao
import androidx.room.Query
import androidx.room.Upsert
import com.akclinics.dialer.data.local.entity.ScheduledCallEntity
import com.akclinics.dialer.domain.model.QueueItemStatus
import kotlinx.coroutines.flow.Flow

@Dao
interface SchedulerDao {

    @Query("SELECT * FROM scheduled_calls WHERE status = :status ORDER BY sequence_order ASC")
    fun observeByStatus(status: QueueItemStatus): Flow<List<ScheduledCallEntity>>

    @Upsert
    suspend fun upsertAll(items: List<ScheduledCallEntity>)

    @Query("DELETE FROM scheduled_calls WHERE id = :id")
    suspend fun deleteById(id: Long)
}
