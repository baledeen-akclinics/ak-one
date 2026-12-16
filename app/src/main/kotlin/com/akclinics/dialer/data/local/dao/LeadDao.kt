package com.akclinics.dialer.data.local.dao

import androidx.room.Dao
import androidx.room.Query
import androidx.room.Transaction
import androidx.room.Upsert
import com.akclinics.dialer.data.local.entity.LeadEntity
import kotlinx.coroutines.flow.Flow

@Dao
interface LeadDao {

    @Query("SELECT * FROM leads WHERE in_dump1 = 1 ORDER BY followup_date ASC, id ASC")
    fun observeDump1(): Flow<List<LeadEntity>>

    @Query("SELECT * FROM leads WHERE id = :id")
    fun observeById(id: Long): Flow<LeadEntity?>

    @Query("SELECT * FROM leads WHERE phone_last10 = :phoneLast10 ORDER BY cached_at DESC LIMIT 1")
    suspend fun findByPhoneLast10(phoneLast10: String): LeadEntity?

    @Upsert
    suspend fun upsertAll(leads: List<LeadEntity>)

    @Query("UPDATE leads SET in_dump1 = 0 WHERE in_dump1 = 1")
    suspend fun clearDump1Membership()

    /** Replaces the Dump 1 set atomically; leads cached only from lookup are kept. */
    @Transaction
    suspend fun replaceDump1(leads: List<LeadEntity>) {
        clearDump1Membership()
        upsertAll(leads)
    }
}
