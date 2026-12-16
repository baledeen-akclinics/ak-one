package com.akclinics.dialer.presentation.navigation

import androidx.annotation.DrawableRes
import androidx.annotation.StringRes
import com.akclinics.dialer.R
import com.akclinics.dialer.domain.model.UserRole

/** Bottom-navigation tabs (harness Pass 0.2.3). */
enum class ShellTab(@param:StringRes val labelRes: Int, @param:DrawableRes val iconRes: Int) {
    TODAY_CALLING(R.string.tab_today_calling, R.drawable.ic_tab_today_calling),
    QUEUE(R.string.tab_queue, R.drawable.ic_tab_queue),
    PERFORMANCE(R.string.tab_performance, R.drawable.ic_tab_performance),
    LIVE_BOARD(R.string.tab_live_board, R.drawable.ic_tab_live_board),
    TEAM_KPIS(R.string.tab_team_kpis, R.drawable.ic_tab_team_kpis),
    CALL_REVIEW(R.string.tab_call_review, R.drawable.ic_tab_call_review),
    SETTINGS(R.string.tab_settings, R.drawable.ic_tab_settings),
    ;

    companion object {
        /** Tabs per role, in display order. The first tab is the start destination. */
        fun forRole(role: UserRole): List<ShellTab> = when (role) {
            UserRole.AGENT -> listOf(TODAY_CALLING, QUEUE, PERFORMANCE, SETTINGS)
            UserRole.TEAM_LEADER,
            UserRole.SUPERVISOR,
            UserRole.ADMIN,
            -> listOf(LIVE_BOARD, TEAM_KPIS, TODAY_CALLING, SETTINGS)
            UserRole.QA -> listOf(CALL_REVIEW, TEAM_KPIS, SETTINGS)
        }
    }
}
