package com.akclinics.dialer.core.designsystem

import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp

/**
 * Layout spacing on a 4 dp grid. Spacing is not part of the design-token source yet; if design adds it,
 * move these values to `design-tokens.json` and `dimens.xml`.
 */
object Spacing {
    val xs: Dp = 4.dp
    val sm: Dp = 8.dp
    val md: Dp = 12.dp
    val lg: Dp = 16.dp
    val xl: Dp = 24.dp
    val xxl: Dp = 32.dp

    /** Minimum touch target for buttons (`DESIGN_SYSTEM.md` §7). */
    val minTouchTarget: Dp = 48.dp
}
