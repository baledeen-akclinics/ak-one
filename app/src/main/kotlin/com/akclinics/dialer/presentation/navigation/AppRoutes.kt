package com.akclinics.dialer.presentation.navigation

import androidx.navigation3.runtime.NavKey
import kotlinx.serialization.Serializable

/** Root destinations. Which one is shown is decided by `AppUiState`, never by screens. */
@Serializable
sealed interface AppRoute : NavKey {
    @Serializable
    data object Splash : AppRoute

    @Serializable
    data object Login : AppRoute

    @Serializable
    data object PermissionOnboarding : AppRoute

    @Serializable
    data object Home : AppRoute
}

/** Root entry of a bottom-navigation tab; each tab owns its own back stack. */
@Serializable
data class ShellTabKey(val tab: ShellTab) : NavKey
