package com.akclinics.dialer.presentation

import androidx.compose.runtime.Immutable
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.akclinics.dialer.core.security.SessionEvent
import com.akclinics.dialer.core.security.SessionEvents
import com.akclinics.dialer.domain.model.AuthUser
import com.akclinics.dialer.domain.model.UserRole
import com.akclinics.dialer.domain.repository.AuthRepository
import com.akclinics.dialer.domain.usecase.EvaluateOnboardingUseCase
import com.akclinics.dialer.domain.usecase.UserRoleMapper
import com.akclinics.dialer.presentation.navigation.ShellTab
import dagger.hilt.android.lifecycle.HiltViewModel
import javax.inject.Inject
import kotlinx.collections.immutable.ImmutableList
import kotlinx.collections.immutable.toImmutableList
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.mapLatest
import kotlinx.coroutines.flow.onEach
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

/** Which part of the app is shown: logged-in vs. anonymous routing (harness Pass 0.2.3). */
@Immutable
sealed interface AppUiState {
    data object Loading : AppUiState
    data class SignedOut(val sessionExpired: Boolean) : AppUiState
    data class NeedsOnboarding(val user: AuthUser) : AppUiState
    data class Ready(val user: AuthUser, val role: UserRole, val tabs: ImmutableList<ShellTab>) : AppUiState
}

@HiltViewModel
class AppViewModel @Inject constructor(
    private val authRepository: AuthRepository,
    private val evaluateOnboarding: EvaluateOnboardingUseCase,
    sessionEvents: SessionEvents,
) : ViewModel() {

    /** Bumped to re-check permissions and the Company SIM (on resume and after onboarding). */
    private val gateChecks = MutableStateFlow(0)
    private val sessionExpired = MutableStateFlow(false)

    private val signedInUser = authRepository.currentUser.onEach { user ->
        if (user != null) sessionExpired.value = false
    }

    @OptIn(ExperimentalCoroutinesApi::class)
    val uiState: StateFlow<AppUiState> = combine(signedInUser, gateChecks, sessionExpired) { user, _, expired ->
        user to expired
    }
        .mapLatest { (user, expired) ->
            when {
                user == null -> AppUiState.SignedOut(sessionExpired = expired)
                !evaluateOnboarding().isComplete -> AppUiState.NeedsOnboarding(user)
                else -> {
                    val role = UserRoleMapper.map(user)
                    AppUiState.Ready(user, role, ShellTab.forRole(role).toImmutableList())
                }
            }
        }
        .stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), AppUiState.Loading)

    init {
        viewModelScope.launch {
            sessionEvents.flow.collect { event ->
                when (event) {
                    SessionEvent.AuthExpired -> sessionExpired.value = true
                }
            }
        }
        viewModelScope.launch {
            // Cold start: revalidate roles/permissions. Offline keeps the cached session (offline-first);
            // a rejected token is handled by TokenAuthenticator; an inactive account is signed out.
            if (authRepository.currentUser.first() != null) {
                authRepository.refreshCurrentUser()
            }
        }
    }

    fun onAppResumed() {
        gateChecks.update { it + 1 }
    }

    fun onOnboardingCompleted() {
        gateChecks.update { it + 1 }
    }

    private companion object {
        const val STOP_TIMEOUT_MILLIS = 5_000L
    }
}
