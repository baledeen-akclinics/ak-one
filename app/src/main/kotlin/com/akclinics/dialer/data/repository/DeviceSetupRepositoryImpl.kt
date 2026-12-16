package com.akclinics.dialer.data.repository

import com.akclinics.dialer.core.common.DispatcherProvider
import com.akclinics.dialer.core.security.SecureSessionManager
import com.akclinics.dialer.data.local.dao.CallLogDao
import com.akclinics.dialer.data.local.dao.RecordingDao
import com.akclinics.dialer.domain.model.DeviceSetup
import com.akclinics.dialer.domain.model.PendingSyncCounts
import com.akclinics.dialer.domain.repository.DeviceSetupRepository
import com.akclinics.dialer.domain.repository.SyncStatusRepository
import javax.inject.Inject
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.withContext

class DeviceSetupRepositoryImpl @Inject constructor(
    private val sessionManager: SecureSessionManager,
) : DeviceSetupRepository {

    override suspend fun current(): DeviceSetup {
        val settings = sessionManager.deviceSettings.first()
        return DeviceSetup(
            selectedSimSubscriptionId = settings.selectedSimSubscriptionId,
            allFilesAccessSkipped = settings.allFilesAccessSkipped,
        )
    }

    override suspend fun selectCompanySim(subscriptionId: Int) {
        sessionManager.setSelectedSimSubscriptionId(subscriptionId)
    }

    override suspend fun setAllFilesAccessSkipped(skipped: Boolean) {
        sessionManager.setAllFilesAccessSkipped(skipped)
    }
}

class SyncStatusRepositoryImpl @Inject constructor(
    private val callLogDao: CallLogDao,
    private val recordingDao: RecordingDao,
    private val dispatchers: DispatcherProvider,
) : SyncStatusRepository {

    override suspend fun pendingSyncCounts(): PendingSyncCounts = withContext(dispatchers.io) {
        PendingSyncCounts(
            callLogs = callLogDao.countUnsyncedForms(),
            recordings = recordingDao.countNotUploaded(),
        )
    }
}
