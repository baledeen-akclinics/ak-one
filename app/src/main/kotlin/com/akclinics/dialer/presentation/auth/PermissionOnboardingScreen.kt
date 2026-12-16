package com.akclinics.dialer.presentation.auth

import android.content.pm.PackageManager
import androidx.activity.compose.LocalActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.annotation.StringRes
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.selection.selectable
import androidx.compose.material3.Button
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedCard
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.tooling.preview.Preview
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import androidx.hilt.lifecycle.viewmodel.compose.hiltViewModel
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.akclinics.dialer.R
import com.akclinics.dialer.core.designsystem.AKClinicsTheme
import com.akclinics.dialer.core.designsystem.AKTheme
import com.akclinics.dialer.core.designsystem.Spacing
import com.akclinics.dialer.core.designsystem.component.ConfirmationDialog
import com.akclinics.dialer.core.designsystem.component.LoadingView
import com.akclinics.dialer.core.permissions.OnboardingPermissions
import com.akclinics.dialer.core.permissions.SystemSettingsLauncher
import com.akclinics.dialer.domain.model.OnboardingRequirement
import com.akclinics.dialer.domain.model.SimCard
import kotlinx.collections.immutable.persistentListOf

@Composable
fun PermissionOnboardingRoute(
    onCompleted: () -> Unit,
    modifier: Modifier = Modifier,
    viewModel: PermissionOnboardingViewModel = hiltViewModel(),
) {
    val state by viewModel.uiState.collectAsStateWithLifecycle()
    val context = LocalContext.current
    val activity = LocalActivity.current

    LifecycleResumeEffect(viewModel) {
        viewModel.refresh()
        onPauseOrDispose { }
    }

    var pendingRequirement by rememberSaveable { mutableStateOf<OnboardingRequirement?>(null) }
    val permissionLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions(),
    ) { results ->
        val requirement = pendingRequirement ?: return@rememberLauncherForActivityResult
        pendingRequirement = null
        val denied = results.filterValues { granted -> !granted }.keys
        viewModel.onRuntimePermissionResult(
            requirement = requirement,
            allGranted = denied.isEmpty(),
            shouldShowRationale = activity != null &&
                denied.any { ActivityCompat.shouldShowRequestPermissionRationale(activity, it) },
        )
    }

    PermissionOnboardingScreen(
        state = state,
        onGrant = { item ->
            val missingPermissions = OnboardingPermissions.runtimePermissionsFor(item.requirement)
                .filter { permission ->
                    ContextCompat.checkSelfPermission(context, permission) != PackageManager.PERMISSION_GRANTED
                }
            val settingsAction = OnboardingPermissions.settingsActionFor(item.requirement)
            when {
                item.isPermanentlyDenied -> SystemSettingsLauncher.openAppDetails(context)
                missingPermissions.isNotEmpty() -> {
                    pendingRequirement = item.requirement
                    permissionLauncher.launch(missingPermissions.toTypedArray())
                }
                settingsAction != null -> SystemSettingsLauncher.openSpecialAccess(context, settingsAction)
                else -> viewModel.refresh()
            }
        },
        onSkipAllFilesAccess = viewModel::onSkipAllFilesAccessClick,
        onSkipDialogConfirm = viewModel::onSkipAllFilesAccessConfirm,
        onSkipDialogDismiss = viewModel::onSkipDialogDismiss,
        onSimSelected = viewModel::onSimSelected,
        onContinue = onCompleted,
        modifier = modifier,
    )
}

@Composable
fun PermissionOnboardingScreen(
    state: PermissionOnboardingUiState,
    onGrant: (RequirementItem) -> Unit,
    onSkipAllFilesAccess: () -> Unit,
    onSkipDialogConfirm: () -> Unit,
    onSkipDialogDismiss: () -> Unit,
    onSimSelected: (Int) -> Unit,
    onContinue: () -> Unit,
    modifier: Modifier = Modifier,
) {
    if (state.isSkipDialogVisible) {
        ConfirmationDialog(
            title = stringResource(R.string.onboarding_skip_dialog_title),
            message = stringResource(R.string.onboarding_skip_dialog_body),
            onConfirm = onSkipDialogConfirm,
            onDismiss = onSkipDialogDismiss,
            confirmLabel = stringResource(R.string.onboarding_skip_dialog_confirm),
            isDestructive = true,
        )
    }
    Surface(modifier = modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
        if (state.isLoading) {
            LoadingView()
        } else {
            OnboardingContent(
                state = state,
                onGrant = onGrant,
                onSkipAllFilesAccess = onSkipAllFilesAccess,
                onSimSelected = onSimSelected,
                onContinue = onContinue,
            )
        }
    }
}

@Composable
private fun OnboardingContent(
    state: PermissionOnboardingUiState,
    onGrant: (RequirementItem) -> Unit,
    onSkipAllFilesAccess: () -> Unit,
    onSimSelected: (Int) -> Unit,
    onContinue: () -> Unit,
) {
    Column(modifier = Modifier.safeDrawingPadding()) {
        LazyColumn(
            modifier = Modifier.weight(1f),
            contentPadding = PaddingValues(Spacing.lg),
            verticalArrangement = Arrangement.spacedBy(Spacing.md),
        ) {
            item(key = "intro") {
                Column(verticalArrangement = Arrangement.spacedBy(Spacing.xs)) {
                    Text(stringResource(R.string.onboarding_title), style = MaterialTheme.typography.headlineSmall)
                    Text(
                        text = stringResource(R.string.onboarding_subtitle),
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
            item(key = "permissions_header") { SectionHeader(R.string.onboarding_permissions_header) }
            items(items = state.items, key = { it.requirement.name }) { item ->
                RequirementRow(item = item, onGrant = { onGrant(item) }, onSkip = onSkipAllFilesAccess)
            }
            item(key = "sim_header") {
                Column(verticalArrangement = Arrangement.spacedBy(Spacing.xs)) {
                    SectionHeader(R.string.onboarding_sim_header)
                    Text(
                        text = stringResource(
                            when {
                                !state.isPhoneGranted -> R.string.onboarding_sim_needs_phone
                                state.simCards.isEmpty() -> R.string.onboarding_sim_none
                                else -> R.string.onboarding_sim_body
                            },
                        ),
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
            items(items = state.simCards, key = { "sim_${it.subscriptionId}" }) { sim ->
                SimCardRow(
                    sim = sim,
                    selected = sim.subscriptionId == state.selectedSimSubscriptionId,
                    onSelect = { onSimSelected(sim.subscriptionId) },
                )
            }
        }
        Button(
            onClick = onContinue,
            enabled = state.canContinue,
            modifier = Modifier
                .fillMaxWidth()
                .padding(Spacing.lg)
                .heightIn(min = Spacing.minTouchTarget),
        ) {
            Text(stringResource(R.string.onboarding_continue))
        }
    }
}

@Composable
private fun SectionHeader(@StringRes text: Int) {
    Text(
        text = stringResource(text),
        style = MaterialTheme.typography.titleMedium,
        modifier = Modifier.padding(top = Spacing.sm),
    )
}

@Composable
private fun RequirementRow(item: RequirementItem, onGrant: () -> Unit, onSkip: () -> Unit) {
    OutlinedCard(modifier = Modifier.fillMaxWidth()) {
        Column(
            modifier = Modifier.padding(Spacing.lg),
            verticalArrangement = Arrangement.spacedBy(Spacing.sm),
        ) {
            Text(stringResource(item.requirement.titleRes()), style = MaterialTheme.typography.titleSmall)
            Text(
                text = stringResource(item.requirement.bodyRes()),
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            if (item.isGranted) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(Spacing.xs),
                ) {
                    Icon(
                        painter = painterResource(R.drawable.ic_check_circle),
                        contentDescription = null,
                        tint = AKTheme.extendedColors.success,
                    )
                    Text(
                        text = stringResource(R.string.onboarding_granted),
                        style = MaterialTheme.typography.labelLarge,
                        color = AKTheme.extendedColors.success,
                    )
                }
            } else {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(Spacing.sm),
                ) {
                    Button(onClick = onGrant) {
                        Text(
                            stringResource(
                                if (item.isPermanentlyDenied) R.string.onboarding_open_settings else R.string.onboarding_grant,
                            ),
                        )
                    }
                    if (item.isSkipped) {
                        Text(
                            text = stringResource(R.string.onboarding_skipped),
                            style = MaterialTheme.typography.labelLarge,
                            color = AKTheme.extendedColors.warning,
                        )
                    } else if (item.requirement.isSkippable) {
                        TextButton(onClick = onSkip) { Text(stringResource(R.string.onboarding_skip_all_files)) }
                    }
                }
            }
        }
    }
}

/** One row of `CompanySimSelectorComponent` (harness Pass 0.2.2). */
@Composable
private fun SimCardRow(sim: SimCard, selected: Boolean, onSelect: () -> Unit) {
    val carrier = sim.carrierName ?: sim.displayName ?: stringResource(R.string.onboarding_sim_unknown_carrier)
    OutlinedCard(
        modifier = Modifier
            .fillMaxWidth()
            .selectable(selected = selected, role = Role.RadioButton, onClick = onSelect),
    ) {
        Row(
            modifier = Modifier
                .padding(horizontal = Spacing.sm, vertical = Spacing.md)
                .heightIn(min = Spacing.minTouchTarget),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            RadioButton(selected = selected, onClick = null, modifier = Modifier.padding(Spacing.sm))
            Column {
                Text(
                    text = stringResource(R.string.onboarding_sim_title, sim.slotIndex + 1, carrier),
                    style = MaterialTheme.typography.bodyLarge,
                )
                sim.phoneNumber?.let { number ->
                    Text(
                        text = number,
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
        }
    }
}

@StringRes
private fun OnboardingRequirement.titleRes(): Int = when (this) {
    OnboardingRequirement.PHONE_AND_CALL_LOGS -> R.string.onboarding_req_phone_title
    OnboardingRequirement.NOTIFICATIONS -> R.string.onboarding_req_notifications_title
    OnboardingRequirement.DISPLAY_OVER_APPS -> R.string.onboarding_req_overlay_title
    OnboardingRequirement.EXACT_ALARMS -> R.string.onboarding_req_exact_alarms_title
    OnboardingRequirement.BATTERY_OPTIMIZATION -> R.string.onboarding_req_battery_title
    OnboardingRequirement.ALL_FILES_ACCESS -> R.string.onboarding_req_all_files_title
}

@StringRes
private fun OnboardingRequirement.bodyRes(): Int = when (this) {
    OnboardingRequirement.PHONE_AND_CALL_LOGS -> R.string.onboarding_req_phone_body
    OnboardingRequirement.NOTIFICATIONS -> R.string.onboarding_req_notifications_body
    OnboardingRequirement.DISPLAY_OVER_APPS -> R.string.onboarding_req_overlay_body
    OnboardingRequirement.EXACT_ALARMS -> R.string.onboarding_req_exact_alarms_body
    OnboardingRequirement.BATTERY_OPTIMIZATION -> R.string.onboarding_req_battery_body
    OnboardingRequirement.ALL_FILES_ACCESS -> R.string.onboarding_req_all_files_body
}

@Preview(showBackground = true)
@Composable
private fun PermissionOnboardingScreenPreview() {
    AKClinicsTheme {
        PermissionOnboardingScreen(
            state = PermissionOnboardingUiState(
                isLoading = false,
                items = persistentListOf(
                    RequirementItem(OnboardingRequirement.PHONE_AND_CALL_LOGS, true, false, false),
                    RequirementItem(OnboardingRequirement.DISPLAY_OVER_APPS, false, false, false),
                    RequirementItem(OnboardingRequirement.ALL_FILES_ACCESS, false, false, false),
                ),
                simCards = persistentListOf(
                    SimCard(subscriptionId = 3, slotIndex = 0, carrierName = "Jio", displayName = null, phoneNumber = null),
                    SimCard(subscriptionId = 4, slotIndex = 1, carrierName = "Airtel", displayName = null, phoneNumber = null),
                ),
                selectedSimSubscriptionId = 3,
                isPhoneGranted = true,
            ),
            onGrant = {},
            onSkipAllFilesAccess = {},
            onSkipDialogConfirm = {},
            onSkipDialogDismiss = {},
            onSimSelected = {},
            onContinue = {},
        )
    }
}
