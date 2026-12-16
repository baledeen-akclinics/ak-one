package com.akclinics.dialer.data.local.dao

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import androidx.room.Update
import com.akclinics.dialer.data.local.entity.PendingCallLogEntity
import com.akclinics.dialer.domain.model.SyncStatus
import kotlinx.coroutines.flow.Flow

@Dao
interface CallLogDao {

    /** Fails on a duplicate `client_call_uuid`, so a call can never be recorded twice. */
    @Insert(onConflict = OnConflictStrategy.ABORT)
    suspend fun insert(callLog: PendingCallLogEntity): Long

    @Update
    suspend fun update(callLog: PendingCallLogEntity)

    @Query("SELECT * FROM pending_call_logs WHERE client_call_uuid = :clientCallUuid")
    suspend fun findByClientCallUuid(clientCallUuid: String): PendingCallLogEntity?

    @Query("UPDATE pending_call_logs SET sync_status = :status WHERE client_call_uuid = :clientCallUuid")
    suspend fun updateSyncStatus(clientCallUuid: String, status: SyncStatus)

    /**
     * Calls whose CRM form is still owed or unsent. Telephony call events (`event_sync_status`) are not counted
     * while their endpoint is PENDING (G-18), otherwise logout could never succeed.
     */
    @Query(
        "SELECT COUNT(*) FROM pending_call_logs " +
            "WHERE sync_status != 'SYNCED' AND wrap_up_state IN ('AWAITING_FORM', 'SUBMITTED')",
    )
    suspend fun countUnsyncedForms(): Int

    @Query("SELECT COUNT(*) FROM pending_call_logs WHERE sync_status = :status")
    fun observeCountBySyncStatus(status: SyncStatus): Flow<Int>
}
