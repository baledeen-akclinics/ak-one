package com.akclinics.dialer.presentation.navigation

import androidx.activity.compose.LocalActivity
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.hilt.lifecycle.viewmodel.compose.hiltViewModel
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.navigation3.rememberViewModelStoreNavEntryDecorator
import androidx.navigation3.runtime.NavKey
import androidx.navigation3.runtime.entryProvider
import androidx.navigation3.runtime.rememberNavBackStack
import androidx.navigation3.runtime.rememberSaveableStateHolderNavEntryDecorator
import androidx.navigation3.ui.NavDisplay
import com.akclinics.dialer.core.designsystem.component.LoadingView
import com.akclinics.dialer.presentation.AppUiState
import com.akclinics.dialer.presentation.AppViewModel
import com.akclinics.dialer.presentation.auth.LoginRoute
import com.akclinics.dialer.presentation.auth.PermissionOnboardingRoute

/**
 * Root Navigation 3 host (decision 2026-12-15). The root back stack always holds exactly the destination that
 * matches [AppUiState]: signing in, finishing onboarding, logging out or a session expiry swap it, so a
 * signed-out user can never navigate back into the shell.
 */
@Composable
fun AppNavHost(
    modifier: Modifier = Modifier,
    viewModel: AppViewModel = hiltViewModel(),
) {
    val state by viewModel.uiState.collectAsStateWithLifecycle()
    LifecycleResumeEffect(viewModel) {
        viewModel.onAppResumed()
        onPauseOrDispose { }
    }

    val backStack = rememberNavBackStack(AppRoute.Splash)
    val target = state.toRoute()
    LaunchedEffect(target) {
        if (backStack.lastOrNull() != target) {
            backStack.add(target)
            backStack.retainAll(listOf<NavKey>(target))
        }
    }

    val activity = LocalActivity.current
    NavDisplay(
        backStack = backStack,
        modifier = modifier,
        onBack = { activity?.finish() },
        entryDecorators = listOf(
            rememberSaveableStateHolderNavEntryDecorator(),
            rememberViewModelStoreNavEntryDecorator(),
        ),
        entryProvider = entryProvider {
            entry<AppRoute.Splash> { LoadingView() }
            entry<AppRoute.Login> {
                LoginRoute(sessionExpired = (state as? AppUiState.SignedOut)?.sessionExpired == true)
            }
            entry<AppRoute.PermissionOnboarding> {
                PermissionOnboardingRoute(onCompleted = viewModel::onOnboardingCompleted)
            }
            entry<AppRoute.Home> {
                (state as? AppUiState.Ready)?.let { ready -> MainShell(tabs = ready.tabs) }
            }
        },
    )
}

private fun AppUiState.toRoute(): AppRoute = when (this) {
    AppUiState.Loading -> AppRoute.Splash
    is AppUiState.SignedOut -> AppRoute.Login
    is AppUiState.NeedsOnboarding -> AppRoute.PermissionOnboarding
    is AppUiState.Ready -> AppRoute.Home
}
