package com.akclinics.dialer.presentation.auth

import androidx.compose.runtime.Immutable
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.akclinics.dialer.domain.model.OnboardingRequirement
import com.akclinics.dialer.domain.model.OnboardingStatus
import com.akclinics.dialer.domain.model.SimCard
import com.akclinics.dialer.domain.repository.DeviceSetupRepository
import com.akclinics.dialer.domain.usecase.EvaluateOnboardingUseCase
import dagger.hilt.android.lifecycle.HiltViewModel
import javax.inject.Inject
import kotlinx.collections.immutable.ImmutableList
import kotlinx.collections.immutable.persistentListOf
import kotlinx.collections.immutable.toImmutableList
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

@Immutable
data class RequirementItem(
    val requirement: OnboardingRequirement,
    val isGranted: Boolean,
    val isSkipped: Boolean,
    /** The runtime dialog was denied with "don't ask again"; only system Settings can grant it now. */
    val isPermanentlyDenied: Boolean,
)

@Immutable
data class PermissionOnboardingUiState(
    val isLoading: Boolean = true,
    val items: ImmutableList<RequirementItem> = persistentListOf(),
    val simCards: ImmutableList<SimCard> = persistentListOf(),
    val selectedSimSubscriptionId: Int? = null,
    val isPhoneGranted: Boolean = false,
    val isSkipDialogVisible: Boolean = false,
    val canContinue: Boolean = false,
)

/** Permission checklist and Company SIM picker (harness Pass 0.2.2). */
@HiltViewModel
class PermissionOnboardingViewModel @Inject constructor(
    private val evaluateOnboarding: EvaluateOnboardingUseCase,
    private val deviceSetup: DeviceSetupRepository,
) : ViewModel() {

    private val state = MutableStateFlow(PermissionOnboardingUiState())
    val uiState: StateFlow<PermissionOnboardingUiState> = state.asStateFlow()

    private var permanentlyDenied: Set<OnboardingRequirement> = emptySet()
    private var refreshJob: Job? = null

    /** Re-reads the OS state; called on every resume because grants happen in other screens. */
    fun refresh() {
        refreshJob?.cancel()
        refreshJob = viewModelScope.launch {
            val status = evaluateOnboarding()
            val granted = status.requirements.filter { it.isGranted }.map { it.requirement }.toSet()
            permanentlyDenied = permanentlyDenied - granted
            state.update { it.from(status) }
        }
    }

    /** Result of a runtime permission dialog. [shouldShowRationale] `false` after a denial means "don't ask again". */
    fun onRuntimePermissionResult(
        requirement: OnboardingRequirement,
        allGranted: Boolean,
        shouldShowRationale: Boolean,
    ) {
        if (!allGranted && !shouldShowRationale) {
            permanentlyDenied = permanentlyDenied + requirement
        }
        refresh()
    }

    fun onSimSelected(subscriptionId: Int) {
        viewModelScope.launch {
            deviceSetup.selectCompanySim(subscriptionId)
            refresh()
        }
    }

    fun onSkipAllFilesAccessClick() {
        state.update { it.copy(isSkipDialogVisible = true) }
    }

    fun onSkipDialogDismiss() {
        state.update { it.copy(isSkipDialogVisible = false) }
    }

    fun onSkipAllFilesAccessConfirm() {
        state.update { it.copy(isSkipDialogVisible = false) }
        viewModelScope.launch {
            deviceSetup.setAllFilesAccessSkipped(true)
            refresh()
        }
    }

    private fun PermissionOnboardingUiState.from(status: OnboardingStatus) = copy(
        isLoading = false,
        items = status.requirements.map { requirementStatus ->
            RequirementItem(
                requirement = requirementStatus.requirement,
                isGranted = requirementStatus.isGranted,
                isSkipped = !requirementStatus.isGranted &&
                    requirementStatus.requirement.isSkippable &&
                    status.allFilesAccessSkipped,
                isPermanentlyDenied = !requirementStatus.isGranted &&
                    requirementStatus.requirement in permanentlyDenied,
            )
        }.toImmutableList(),
        simCards = status.simCards.toImmutableList(),
        selectedSimSubscriptionId = status.selectedSimSubscriptionId,
        isPhoneGranted = status.requirements.any {
            it.requirement == OnboardingRequirement.PHONE_AND_CALL_LOGS && it.isGranted
        },
        canContinue = status.isComplete,
    )
}
