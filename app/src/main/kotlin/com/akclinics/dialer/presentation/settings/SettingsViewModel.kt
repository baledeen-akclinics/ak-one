package com.akclinics.dialer.presentation.settings

import androidx.compose.runtime.Immutable
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.akclinics.dialer.domain.model.PendingSyncCounts
import com.akclinics.dialer.domain.model.UserRole
import com.akclinics.dialer.domain.repository.AuthRepository
import com.akclinics.dialer.domain.repository.SyncStatusRepository
import com.akclinics.dialer.domain.usecase.UserRoleMapper
import dagger.hilt.android.lifecycle.HiltViewModel
import javax.inject.Inject
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

@Immutable
sealed interface LogoutDialog {
    data object Confirm : LogoutDialog
    data class BlockedByPendingSync(val counts: PendingSyncCounts) : LogoutDialog
}

@Immutable
data class SettingsUiState(
    val userName: String = "",
    val userEmail: String = "",
    val role: UserRole = UserRole.AGENT,
    val isLoggingOut: Boolean = false,
    val dialog: LogoutDialog? = null,
)

/**
 * Settings tab with logout (harness Pass 0.2.3). Logout is refused while call logs or recordings are unsynced.
 * "Force Sync" arrives with the sync workers in Phase 1; until then the dialog explains why logout is blocked.
 */
@HiltViewModel
class SettingsViewModel @Inject constructor(
    private val authRepository: AuthRepository,
    private val syncStatus: SyncStatusRepository,
) : ViewModel() {

    private val local = MutableStateFlow(LocalState())

    val uiState: StateFlow<SettingsUiState> = combine(authRepository.currentUser, local) { user, localState ->
        SettingsUiState(
            userName = user?.name.orEmpty(),
            userEmail = user?.email.orEmpty(),
            role = user?.let(UserRoleMapper::map) ?: UserRole.AGENT,
            isLoggingOut = localState.isLoggingOut,
            dialog = localState.dialog,
        )
    }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MILLIS), SettingsUiState())

    fun onLogoutClick() {
        if (local.value.isLoggingOut) return
        viewModelScope.launch {
            val counts = syncStatus.pendingSyncCounts()
            local.update {
                it.copy(dialog = if (counts.hasPending) LogoutDialog.BlockedByPendingSync(counts) else LogoutDialog.Confirm)
            }
        }
    }

    fun onDialogDismiss() {
        local.update { it.copy(dialog = null) }
    }

    fun onLogoutConfirm() {
        if (local.value.isLoggingOut) return
        local.update { it.copy(dialog = null, isLoggingOut = true) }
        viewModelScope.launch {
            // Re-check: a call may have ended while the dialog was open.
            val counts = syncStatus.pendingSyncCounts()
            if (counts.hasPending) {
                local.update { it.copy(isLoggingOut = false, dialog = LogoutDialog.BlockedByPendingSync(counts)) }
                return@launch
            }
            // The session flow turns null and AppViewModel routes to Login.
            authRepository.logout()
        }
    }

    private data class LocalState(val isLoggingOut: Boolean = false, val dialog: LogoutDialog? = null)

    private companion object {
        const val STOP_TIMEOUT_MILLIS = 5_000L
    }
}
