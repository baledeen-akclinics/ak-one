package com.akclinics.dialer.presentation.settings

import androidx.annotation.StringRes
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedCard
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.tooling.preview.Preview
import androidx.hilt.lifecycle.viewmodel.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.akclinics.dialer.BuildConfig
import com.akclinics.dialer.R
import com.akclinics.dialer.core.designsystem.AKClinicsTheme
import com.akclinics.dialer.core.designsystem.Spacing
import com.akclinics.dialer.core.designsystem.component.ConfirmationDialog
import com.akclinics.dialer.domain.model.PendingSyncCounts
import com.akclinics.dialer.domain.model.UserRole

@Composable
fun SettingsRoute(
    modifier: Modifier = Modifier,
    viewModel: SettingsViewModel = hiltViewModel(),
) {
    val state by viewModel.uiState.collectAsStateWithLifecycle()
    SettingsScreen(
        state = state,
        buildLabel = "${BuildConfig.ENVIRONMENT_LABEL} · ${BuildConfig.VERSION_NAME}",
        onLogoutClick = viewModel::onLogoutClick,
        onLogoutConfirm = viewModel::onLogoutConfirm,
        onDialogDismiss = viewModel::onDialogDismiss,
        modifier = modifier,
    )
}

@Composable
fun SettingsScreen(
    state: SettingsUiState,
    buildLabel: String,
    onLogoutClick: () -> Unit,
    onLogoutConfirm: () -> Unit,
    onDialogDismiss: () -> Unit,
    modifier: Modifier = Modifier,
) {
    LogoutDialogs(dialog = state.dialog, onLogoutConfirm = onLogoutConfirm, onDialogDismiss = onDialogDismiss)
    Column(
        modifier = modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(Spacing.lg),
        verticalArrangement = Arrangement.spacedBy(Spacing.lg),
    ) {
        Text(stringResource(R.string.settings_title), style = MaterialTheme.typography.headlineSmall)
        OutlinedCard(modifier = Modifier.fillMaxWidth()) {
            Column(modifier = Modifier.padding(Spacing.lg), verticalArrangement = Arrangement.spacedBy(Spacing.xs)) {
                Text(
                    text = stringResource(R.string.settings_signed_in_as),
                    style = MaterialTheme.typography.labelMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                Text(state.userName, style = MaterialTheme.typography.titleMedium)
                Text(state.userEmail, style = MaterialTheme.typography.bodyMedium)
                Text(
                    text = stringResource(R.string.settings_role, stringResource(state.role.labelRes())),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }
        Text(
            text = stringResource(R.string.settings_environment, buildLabel),
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        OutlinedButton(
            onClick = onLogoutClick,
            enabled = !state.isLoggingOut,
            colors = ButtonDefaults.outlinedButtonColors(contentColor = MaterialTheme.colorScheme.error),
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(min = Spacing.minTouchTarget),
        ) {
            if (state.isLoggingOut) {
                CircularProgressIndicator(modifier = Modifier.size(Spacing.xl), strokeWidth = Spacing.xs / 2)
            } else {
                Text(stringResource(R.string.settings_logout))
            }
        }
    }
}

@Composable
private fun LogoutDialogs(dialog: LogoutDialog?, onLogoutConfirm: () -> Unit, onDialogDismiss: () -> Unit) {
    when (dialog) {
        LogoutDialog.Confirm -> ConfirmationDialog(
            title = stringResource(R.string.settings_logout_confirm_title),
            message = stringResource(R.string.settings_logout_confirm_body),
            onConfirm = onLogoutConfirm,
            onDismiss = onDialogDismiss,
            confirmLabel = stringResource(R.string.settings_logout),
            isDestructive = true,
        )
        is LogoutDialog.BlockedByPendingSync -> AlertDialog(
            onDismissRequest = onDialogDismiss,
            title = { Text(stringResource(R.string.settings_logout_blocked_title)) },
            text = {
                Text(
                    stringResource(
                        R.string.settings_logout_blocked_body,
                        dialog.counts.callLogs,
                        dialog.counts.recordings,
                    ),
                )
            },
            confirmButton = { TextButton(onClick = onDialogDismiss) { Text(stringResource(R.string.settings_ok)) } },
        )
        null -> Unit
    }
}

@StringRes
private fun UserRole.labelRes(): Int = when (this) {
    UserRole.AGENT -> R.string.role_agent
    UserRole.TEAM_LEADER -> R.string.role_team_leader
    UserRole.SUPERVISOR -> R.string.role_supervisor
    UserRole.QA -> R.string.role_qa
    UserRole.ADMIN -> R.string.role_admin
}

@Preview(showBackground = true)
@Composable
private fun SettingsScreenPreview() {
    AKClinicsTheme {
        SettingsScreen(
            state = SettingsUiState(
                userName = "Priya Sharma",
                userEmail = "priya@akclinics.com",
                dialog = LogoutDialog.BlockedByPendingSync(PendingSyncCounts(callLogs = 2, recordings = 1)),
            ),
            buildLabel = "STG · 1.0-stg",
            onLogoutClick = {},
            onLogoutConfirm = {},
            onDialogDismiss = {},
        )
    }
}
