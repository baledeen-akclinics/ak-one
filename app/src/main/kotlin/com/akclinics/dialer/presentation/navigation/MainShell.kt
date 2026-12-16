package com.akclinics.dialer.presentation.navigation

import androidx.activity.compose.LocalActivity
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Icon
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.lifecycle.viewmodel.navigation3.rememberViewModelStoreNavEntryDecorator
import androidx.navigation3.runtime.entryProvider
import androidx.navigation3.runtime.rememberSaveableStateHolderNavEntryDecorator
import androidx.navigation3.ui.NavDisplay
import com.akclinics.dialer.presentation.common.ComingSoonScreen
import com.akclinics.dialer.presentation.settings.SettingsRoute
import kotlinx.collections.immutable.ImmutableList

/** Signed-in shell: role-based bottom navigation with one back stack per tab. */
@Composable
fun MainShell(tabs: ImmutableList<ShellTab>, modifier: Modifier = Modifier) {
    val navigator = rememberShellNavigator(tabs)
    val activity = LocalActivity.current
    Scaffold(
        modifier = modifier,
        bottomBar = {
            NavigationBar {
                tabs.forEach { tab ->
                    NavigationBarItem(
                        selected = navigator.currentTab == tab,
                        onClick = { navigator.selectTab(tab) },
                        icon = { Icon(painter = painterResource(tab.iconRes), contentDescription = null) },
                        label = { Text(text = stringResource(tab.labelRes)) },
                    )
                }
            }
        },
    ) { innerPadding ->
        NavDisplay(
            backStack = navigator.backStack,
            modifier = Modifier.padding(innerPadding),
            onBack = { if (!navigator.goBack()) activity?.finish() },
            entryDecorators = listOf(
                rememberSaveableStateHolderNavEntryDecorator(),
                rememberViewModelStoreNavEntryDecorator(),
            ),
            entryProvider = entryProvider {
                entry<ShellTabKey> { key -> ShellTabContent(key.tab) }
            },
        )
    }
}

@Composable
private fun ShellTabContent(tab: ShellTab) {
    when (tab) {
        ShellTab.SETTINGS -> SettingsRoute()
        // Today Calling arrives in Pass 1.2; the other tabs wait for backend gaps G-12, G-13, G-14, G-15, G-20.
        ShellTab.TODAY_CALLING,
        ShellTab.QUEUE,
        ShellTab.PERFORMANCE,
        ShellTab.LIVE_BOARD,
        ShellTab.TEAM_KPIS,
        ShellTab.CALL_REVIEW,
        -> ComingSoonScreen(featureName = stringResource(tab.labelRes))
    }
}
