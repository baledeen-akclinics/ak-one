package com.akclinics.dialer.presentation.navigation

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.tooling.preview.Preview
import androidx.navigation3.runtime.NavKey
import androidx.navigation3.runtime.entryProvider
import androidx.navigation3.runtime.rememberNavBackStack
import androidx.navigation3.ui.NavDisplay
import com.akclinics.dialer.BuildConfig
import com.akclinics.dialer.R
import com.akclinics.dialer.core.designsystem.AKClinicsTheme
import com.akclinics.dialer.core.designsystem.Spacing
import kotlinx.serialization.Serializable

/** Temporary start destination. Pass 0.2 replaces it with Login, onboarding and the role-based shell. */
@Serializable
data object SetupShellKey : NavKey

/** Navigation 3 host (decision 2026-12-15). Pass 0.2 adds logged-in / anonymous routing and per-tab stacks. */
@Composable
fun AppNavHost(modifier: Modifier = Modifier) {
    val backStack = rememberNavBackStack(SetupShellKey)
    NavDisplay(
        backStack = backStack,
        modifier = modifier,
        onBack = { backStack.removeLastOrNull() },
        entryProvider = entryProvider {
            entry<SetupShellKey> {
                SetupShellScreen(environmentLabel = BuildConfig.ENVIRONMENT_LABEL)
            }
        },
    )
}

@Composable
private fun SetupShellScreen(environmentLabel: String, modifier: Modifier = Modifier) {
    Surface(modifier = modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
        Column(
            modifier = Modifier
                .safeDrawingPadding()
                .padding(Spacing.xl),
            verticalArrangement = Arrangement.spacedBy(Spacing.sm),
        ) {
            Text(text = stringResource(R.string.shell_title), style = MaterialTheme.typography.headlineSmall)
            Text(
                text = stringResource(R.string.shell_environment, environmentLabel),
                style = MaterialTheme.typography.titleSmall,
                color = MaterialTheme.colorScheme.primary,
            )
            Text(
                text = stringResource(R.string.shell_setup_ready),
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}

@Preview(showBackground = true)
@Composable
private fun SetupShellScreenPreview() {
    AKClinicsTheme { SetupShellScreen(environmentLabel = "STG") }
}
