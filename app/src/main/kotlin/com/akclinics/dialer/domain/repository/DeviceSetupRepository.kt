package com.akclinics.dialer.domain.repository

import com.akclinics.dialer.domain.model.DeviceSetup
import com.akclinics.dialer.domain.model.OnboardingRequirement
import com.akclinics.dialer.domain.model.PendingSyncCounts
import com.akclinics.dialer.domain.model.SimCard

interface DeviceSetupRepository {
    suspend fun current(): DeviceSetup
    suspend fun selectCompanySim(subscriptionId: Int)
    suspend fun setAllFilesAccessSkipped(skipped: Boolean)
}

/** Grant state of each checklist item, read from the OS. */
interface PermissionStatusRepository {
    suspend fun isGranted(requirement: OnboardingRequirement): Boolean
}

/** Active SIMs on the handset. Empty when phone permissions are missing. */
interface SimCardRepository {
    suspend fun activeSimCards(): List<SimCard>
}

/** Local call logs and recordings not yet confirmed by the CRM. */
interface SyncStatusRepository {
    suspend fun pendingSyncCounts(): PendingSyncCounts
}
