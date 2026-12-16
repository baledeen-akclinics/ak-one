package com.akclinics.dialer.data.local

import androidx.room.Database
import androidx.room.RoomDatabase
import androidx.room.TypeConverters
import com.akclinics.dialer.data.local.dao.CallLogDao
import com.akclinics.dialer.data.local.dao.LeadDao
import com.akclinics.dialer.data.local.dao.MasterDataDao
import com.akclinics.dialer.data.local.dao.RecordingDao
import com.akclinics.dialer.data.local.dao.SchedulerDao
import com.akclinics.dialer.data.local.entity.CountryEntity
import com.akclinics.dialer.data.local.entity.LeadEntity
import com.akclinics.dialer.data.local.entity.LeadStatusEntity
import com.akclinics.dialer.data.local.entity.PendingCallLogEntity
import com.akclinics.dialer.data.local.entity.PendingRecordingEntity
import com.akclinics.dialer.data.local.entity.ProcedureCategoryEntity
import com.akclinics.dialer.data.local.entity.ScheduledCallEntity

/**
 * Offline cache and durable sync queues (harness Pass 0.1.3). Every future version bump needs an explicit
 * `Migration`; destructive fallback is never enabled (it would wipe unsynced call logs and recordings).
 */
@Database(
    entities = [
        LeadEntity::class,
        LeadStatusEntity::class,
        ProcedureCategoryEntity::class,
        CountryEntity::class,
        PendingCallLogEntity::class,
        PendingRecordingEntity::class,
        ScheduledCallEntity::class,
    ],
    version = 1,
    exportSchema = true,
)
@TypeConverters(DialerTypeConverters::class)
abstract class DialerDatabase : RoomDatabase() {
    abstract fun leadDao(): LeadDao
    abstract fun masterDataDao(): MasterDataDao
    abstract fun callLogDao(): CallLogDao
    abstract fun recordingDao(): RecordingDao
    abstract fun schedulerDao(): SchedulerDao

    companion object {
        const val NAME = "ak_dialer.db"
    }
}
