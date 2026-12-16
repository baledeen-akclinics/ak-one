package com.akclinics.dialer.data.local

import com.akclinics.dialer.core.common.DispatcherProvider
import javax.inject.Inject
import kotlinx.coroutines.withContext

/** Wipes the local patient data cache on logout (harness Pass 0.2.3). */
interface LocalDataCleaner {
    suspend fun clearAll()
}

class RoomLocalDataCleaner @Inject constructor(
    private val database: DialerDatabase,
    private val dispatchers: DispatcherProvider,
) : LocalDataCleaner {
    override suspend fun clearAll() {
        withContext(dispatchers.io) { database.clearAllTables() }
    }
}
