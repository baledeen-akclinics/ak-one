package com.akclinics.dialer.domain.usecase

import com.akclinics.dialer.domain.model.OnboardingRequirement
import com.akclinics.dialer.domain.model.OnboardingStatus
import com.akclinics.dialer.domain.model.RequirementStatus
import com.akclinics.dialer.domain.repository.DeviceSetupRepository
import com.akclinics.dialer.domain.repository.PermissionStatusRepository
import com.akclinics.dialer.domain.repository.SimCardRepository
import javax.inject.Inject

/**
 * Builds the permission checklist and Company SIM state (harness Pass 0.2.2). The app shell opens only when
 * [OnboardingStatus.isComplete]; it is re-evaluated on every resume because special permissions can be revoked
 * from system settings without restarting the app.
 */
class EvaluateOnboardingUseCase @Inject constructor(
    private val permissionStatus: PermissionStatusRepository,
    private val simCards: SimCardRepository,
    private val deviceSetup: DeviceSetupRepository,
) {

    suspend operator fun invoke(): OnboardingStatus {
        val requirements = OnboardingRequirement.entries.map { requirement ->
            RequirementStatus(requirement, permissionStatus.isGranted(requirement))
        }
        val activeSims = simCards.activeSimCards()
        val setup = deviceSetup.current()
        val selectedStillActive = setup.selectedSimSubscriptionId
            ?.takeIf { selected -> activeSims.any { it.subscriptionId == selected } }
        return OnboardingStatus(
            requirements = requirements,
            simCards = activeSims,
            selectedSimSubscriptionId = selectedStillActive,
            allFilesAccessSkipped = setup.allFilesAccessSkipped,
        )
    }
}
