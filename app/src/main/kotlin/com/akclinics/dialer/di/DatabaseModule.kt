package com.akclinics.dialer.di

import android.content.Context
import androidx.room.Room
import com.akclinics.dialer.data.local.DialerDatabase
import com.akclinics.dialer.data.local.dao.CallLogDao
import com.akclinics.dialer.data.local.dao.LeadDao
import com.akclinics.dialer.data.local.dao.MasterDataDao
import com.akclinics.dialer.data.local.dao.RecordingDao
import com.akclinics.dialer.data.local.dao.SchedulerDao
import dagger.Module
import dagger.Provides
import dagger.hilt.InstallIn
import dagger.hilt.android.qualifiers.ApplicationContext
import dagger.hilt.components.SingletonComponent
import javax.inject.Singleton

@Module
@InstallIn(SingletonComponent::class)
object DatabaseModule {

    /** No `fallbackToDestructiveMigration()`: it would wipe unsynced call logs (guardrails §12). */
    @Provides
    @Singleton
    fun provideDatabase(@ApplicationContext context: Context): DialerDatabase =
        Room.databaseBuilder(context, DialerDatabase::class.java, DialerDatabase.NAME).build()

    @Provides
    fun provideLeadDao(database: DialerDatabase): LeadDao = database.leadDao()

    @Provides
    fun provideMasterDataDao(database: DialerDatabase): MasterDataDao = database.masterDataDao()

    @Provides
    fun provideCallLogDao(database: DialerDatabase): CallLogDao = database.callLogDao()

    @Provides
    fun provideRecordingDao(database: DialerDatabase): RecordingDao = database.recordingDao()

    @Provides
    fun provideSchedulerDao(database: DialerDatabase): SchedulerDao = database.schedulerDao()
}
