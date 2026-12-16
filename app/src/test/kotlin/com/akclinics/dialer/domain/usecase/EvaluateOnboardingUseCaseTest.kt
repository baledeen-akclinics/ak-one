package com.akclinics.dialer.domain.usecase

import com.akclinics.dialer.domain.model.DeviceSetup
import com.akclinics.dialer.domain.model.OnboardingRequirement
import com.akclinics.dialer.domain.model.SimCard
import com.akclinics.dialer.domain.repository.DeviceSetupRepository
import com.akclinics.dialer.domain.repository.PermissionStatusRepository
import com.akclinics.dialer.domain.repository.SimCardRepository
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class EvaluateOnboardingUseCaseTest {

    private val granted = OnboardingRequirement.entries.toMutableSet()
    private var sims = listOf(SimCard(7, 0, "Jio", null, null), SimCard(9, 1, "Airtel", null, null))
    private var setup = DeviceSetup(selectedSimSubscriptionId = 7, allFilesAccessSkipped = false)

    private val useCase = EvaluateOnboardingUseCase(
        permissionStatus = object : PermissionStatusRepository {
            override suspend fun isGranted(requirement: OnboardingRequirement) = requirement in granted
        },
        simCards = object : SimCardRepository {
            override suspend fun activeSimCards() = sims
        },
        deviceSetup = object : DeviceSetupRepository {
            override suspend fun current() = setup
            override suspend fun selectCompanySim(subscriptionId: Int) = Unit
            override suspend fun setAllFilesAccessSkipped(skipped: Boolean) = Unit
        },
    )

    @Test
    fun everythingGrantedAndSimChosen_isComplete() = runTest {
        val status = useCase()
        assertTrue(status.isComplete)
        assertEquals(OnboardingRequirement.entries, status.requirements.map { it.requirement })
    }

    @Test
    fun anyMandatoryPermissionMissing_isIncomplete() = runTest {
        OnboardingRequirement.entries.filterNot { it.isSkippable }.forEach { missing ->
            granted.clear()
            granted.addAll(OnboardingRequirement.entries - missing)
            assertFalse(missing.name, useCase().isComplete)
        }
    }

    @Test
    fun allFilesAccess_mayBeSkippedOnlyExplicitly() = runTest {
        granted.remove(OnboardingRequirement.ALL_FILES_ACCESS)
        assertFalse(useCase().isComplete)

        setup = setup.copy(allFilesAccessSkipped = true)
        assertTrue(useCase().isComplete)
    }

    @Test
    fun noSimChosen_isIncomplete() = runTest {
        setup = setup.copy(selectedSimSubscriptionId = null)
        assertFalse(useCase().isComplete)
    }

    @Test
    fun chosenSimRemovedFromPhone_isTreatedAsNotChosen() = runTest {
        sims = sims.filterNot { it.subscriptionId == 7 }
        val status = useCase()
        assertNull(status.selectedSimSubscriptionId)
        assertFalse(status.isComplete)
    }
}
