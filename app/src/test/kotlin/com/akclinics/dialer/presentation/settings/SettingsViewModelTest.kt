package com.akclinics.dialer.presentation.settings

import com.akclinics.dialer.domain.model.PendingSyncCounts
import com.akclinics.dialer.domain.model.UserRole
import com.akclinics.dialer.domain.repository.SyncStatusRepository
import com.akclinics.dialer.testutil.FakeAuthRepository
import com.akclinics.dialer.testutil.MainDispatcherRule
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Rule
import org.junit.Test

@OptIn(ExperimentalCoroutinesApi::class)
class SettingsViewModelTest {

    @get:Rule
    val mainDispatcherRule = MainDispatcherRule()

    private val repository = FakeAuthRepository(FakeAuthRepository.user(roles = listOf("Telecaller Team Lead")))
    private var pending = PendingSyncCounts(callLogs = 0, recordings = 0)

    // Lazy: viewModelScope must be created after MainDispatcherRule swaps Dispatchers.Main.
    private val viewModel by lazy {
        SettingsViewModel(
            authRepository = repository,
            syncStatus = object : SyncStatusRepository {
                override suspend fun pendingSyncCounts() = pending
            },
        )
    }

    @Test
    fun showsSignedInUserAndRole() = runTest {
        backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { viewModel.uiState.collect {} }
        val state = viewModel.uiState.first { it.userName.isNotEmpty() }
        assertEquals("priya@akclinics.com", state.userEmail)
        assertEquals(UserRole.TEAM_LEADER, state.role)
    }

    @Test
    fun logout_withNothingPending_asksForConfirmation_thenLogsOut() = runTest {
        backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { viewModel.uiState.collect {} }

        viewModel.onLogoutClick()
        assertEquals(LogoutDialog.Confirm, viewModel.uiState.value.dialog)

        viewModel.onLogoutConfirm()
        assertEquals(1, repository.logoutCalls)
        assertNull(viewModel.uiState.value.dialog)
    }

    @Test
    fun logout_isBlockedWhileDataIsUnsynced() = runTest {
        backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { viewModel.uiState.collect {} }
        pending = PendingSyncCounts(callLogs = 2, recordings = 1)

        viewModel.onLogoutClick()

        assertEquals(LogoutDialog.BlockedByPendingSync(pending), viewModel.uiState.value.dialog)
        assertEquals(0, repository.logoutCalls)
    }

    @Test
    fun logout_reChecksPendingDataOnConfirm() = runTest {
        backgroundScope.launch(UnconfinedTestDispatcher(testScheduler)) { viewModel.uiState.collect {} }
        viewModel.onLogoutClick()
        pending = PendingSyncCounts(callLogs = 1, recordings = 0)

        viewModel.onLogoutConfirm()

        assertEquals(LogoutDialog.BlockedByPendingSync(pending), viewModel.uiState.value.dialog)
        assertEquals(0, repository.logoutCalls)
    }
}
