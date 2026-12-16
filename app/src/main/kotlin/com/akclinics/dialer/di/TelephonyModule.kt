package com.akclinics.dialer.di

import com.akclinics.dialer.domain.repository.SimCardRepository
import com.akclinics.dialer.telephony.SimCardReader
import dagger.Binds
import dagger.Module
import dagger.hilt.InstallIn
import dagger.hilt.components.SingletonComponent

@Module
@InstallIn(SingletonComponent::class)
abstract class TelephonyModule {

    @Binds
    abstract fun bindSimCardRepository(impl: SimCardReader): SimCardRepository
}
