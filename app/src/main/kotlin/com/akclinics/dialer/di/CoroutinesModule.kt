package com.akclinics.dialer.di

import com.akclinics.dialer.core.common.ApplicationScope
import com.akclinics.dialer.core.common.DefaultDispatcherProvider
import com.akclinics.dialer.core.common.DispatcherProvider
import dagger.Binds
import dagger.Module
import dagger.Provides
import dagger.hilt.InstallIn
import dagger.hilt.components.SingletonComponent
import java.time.Clock
import javax.inject.Singleton
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.SupervisorJob

@Module
@InstallIn(SingletonComponent::class)
abstract class CoroutinesModule {

    @Binds
    abstract fun bindDispatcherProvider(impl: DefaultDispatcherProvider): DispatcherProvider

    companion object {
        /** App-wide scope; lives as long as the process. A failing child never cancels its siblings. */
        @Provides
        @Singleton
        @ApplicationScope
        fun provideApplicationScope(dispatchers: DispatcherProvider): CoroutineScope =
            CoroutineScope(SupervisorJob() + dispatchers.default)

        @Provides
        @Singleton
        fun provideClock(): Clock = Clock.systemUTC()
    }
}
