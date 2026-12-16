package com.akclinics.dialer.di

import com.akclinics.dialer.core.permissions.AndroidPermissionStatusRepository
import com.akclinics.dialer.data.local.LocalDataCleaner
import com.akclinics.dialer.data.local.RoomLocalDataCleaner
import com.akclinics.dialer.data.repository.AuthRepositoryImpl
import com.akclinics.dialer.data.repository.DeviceSetupRepositoryImpl
import com.akclinics.dialer.data.repository.SyncStatusRepositoryImpl
import com.akclinics.dialer.domain.repository.AuthRepository
import com.akclinics.dialer.domain.repository.DeviceSetupRepository
import com.akclinics.dialer.domain.repository.PermissionStatusRepository
import com.akclinics.dialer.domain.repository.SyncStatusRepository
import dagger.Binds
import dagger.Module
import dagger.hilt.InstallIn
import dagger.hilt.components.SingletonComponent

@Module
@InstallIn(SingletonComponent::class)
abstract class RepositoryModule {

    @Binds
    abstract fun bindAuthRepository(impl: AuthRepositoryImpl): AuthRepository

    @Binds
    abstract fun bindDeviceSetupRepository(impl: DeviceSetupRepositoryImpl): DeviceSetupRepository

    @Binds
    abstract fun bindSyncStatusRepository(impl: SyncStatusRepositoryImpl): SyncStatusRepository

    @Binds
    abstract fun bindPermissionStatusRepository(impl: AndroidPermissionStatusRepository): PermissionStatusRepository

    @Binds
    abstract fun bindLocalDataCleaner(impl: RoomLocalDataCleaner): LocalDataCleaner
}
