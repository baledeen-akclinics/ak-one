package com.akclinics.dialer.presentation.navigation

import androidx.compose.runtime.Composable
import androidx.compose.runtime.Stable
import androidx.compose.runtime.key
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.listSaver
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.snapshots.SnapshotStateList
import androidx.compose.runtime.toMutableStateList
import androidx.navigation3.runtime.NavKey
import androidx.navigation3.runtime.rememberNavBackStack
import kotlinx.collections.immutable.ImmutableList

/**
 * One back stack per tab (Navigation 3 "multiple back stacks"). [history] is the order in which tabs were
 * opened, with the current tab last; [backStack] flattens the visible tabs for `NavDisplay`, so each tab keeps
 * its screen state while the user moves between tabs. The start tab is always at the bottom.
 */
@Stable
class ShellNavigator internal constructor(
    private val startTab: ShellTab,
    private val stacks: Map<ShellTab, MutableList<NavKey>>,
    private val history: SnapshotStateList<ShellTab>,
) {

    val currentTab: ShellTab get() = history.last()

    val backStack: List<NavKey> get() = history.flatMap { stacks.getValue(it) }

    fun selectTab(tab: ShellTab) {
        if (tab == currentTab || tab !in stacks) return
        history.remove(tab)
        if (tab == startTab) {
            history.retainAll(listOf(startTab))
        } else {
            history.add(tab)
        }
    }

    /** Opens [key] inside the current tab. */
    fun navigate(key: NavKey) {
        stacks.getValue(currentTab).add(key)
    }

    /** Pops the current tab, then returns to the previous tab. `false` means "leave the app". */
    fun goBack(): Boolean {
        val stack = stacks.getValue(currentTab)
        return when {
            stack.size > 1 -> {
                stack.removeAt(stack.lastIndex)
                true
            }
            history.size > 1 -> {
                history.removeAt(history.lastIndex)
                true
            }
            else -> false
        }
    }
}

@Composable
fun rememberShellNavigator(tabs: ImmutableList<ShellTab>): ShellNavigator {
    require(tabs.isNotEmpty()) { "A shell needs at least one tab" }
    val stacks: Map<ShellTab, MutableList<NavKey>> = tabs.associateWith { tab ->
        key(tab) { rememberNavBackStack(ShellTabKey(tab)) }
    }
    val history = rememberSaveable(tabs, saver = HistorySaver) { listOf(tabs.first()).toMutableStateList() }
    return remember(tabs, stacks, history) { ShellNavigator(tabs.first(), stacks, history) }
}

private val HistorySaver = listSaver<SnapshotStateList<ShellTab>, String>(
    save = { history -> history.map(ShellTab::name) },
    restore = { names -> names.map(ShellTab::valueOf).toMutableStateList() },
)
