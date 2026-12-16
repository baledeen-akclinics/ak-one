package com.akclinics.dialer.core.designsystem

import androidx.compose.runtime.Composable
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.ReadOnlyComposable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.colorResource
import com.akclinics.dialer.R

/**
 * Design tokens outside the Material 3 color roles (`DESIGN_SYSTEM.md` §2). Values come from the `ak_*` color
 * resources, which are generated from `.claude/design/design-tokens.json`; no hex value lives in Kotlin.
 */
@Immutable
data class AKExtendedColors(
    val isDark: Boolean,
    val primaryPressed: Color,
    val success: Color,
    val info: Color,
    val warning: Color,
    val danger: Color,
    val statusOnline: Color,
    val statusOnCall: Color,
    val statusIdle: Color,
    val statusOffline: Color,
    val highValue: Color,
    val page: Color,
    val surface: Color,
    val text: Color,
    val border: Color,
    val divider: Color,
    val gray100: Color,
    val gray200: Color,
    val gray300: Color,
    val gray400: Color,
    val gray500: Color,
    val gray600: Color,
    val gray700: Color,
    val gray800: Color,
    val gray900: Color,
)

internal val LocalAKExtendedColors = staticCompositionLocalOf<AKExtendedColors> {
    error("AKExtendedColors requested outside AKClinicsTheme")
}

/** Reads every token once, at the theme root. `values-night` supplies the dark surface tokens. */
@Composable
@ReadOnlyComposable
internal fun akExtendedColors(isDark: Boolean): AKExtendedColors = AKExtendedColors(
    isDark = isDark,
    primaryPressed = colorResource(R.color.ak_primary_pressed),
    success = colorResource(R.color.ak_success),
    info = colorResource(R.color.ak_info),
    warning = colorResource(R.color.ak_warning),
    danger = colorResource(R.color.ak_danger),
    statusOnline = colorResource(R.color.ak_status_online),
    statusOnCall = colorResource(R.color.ak_status_on_call),
    statusIdle = colorResource(R.color.ak_status_idle),
    statusOffline = colorResource(R.color.ak_status_offline),
    highValue = colorResource(R.color.ak_high_value),
    page = colorResource(R.color.ak_page),
    surface = colorResource(R.color.ak_surface),
    text = colorResource(R.color.ak_text),
    border = colorResource(R.color.ak_border),
    divider = colorResource(R.color.ak_divider),
    gray100 = colorResource(R.color.ak_gray_100),
    gray200 = colorResource(R.color.ak_gray_200),
    gray300 = colorResource(R.color.ak_gray_300),
    gray400 = colorResource(R.color.ak_gray_400),
    gray500 = colorResource(R.color.ak_gray_500),
    gray600 = colorResource(R.color.ak_gray_600),
    gray700 = colorResource(R.color.ak_gray_700),
    gray800 = colorResource(R.color.ak_gray_800),
    gray900 = colorResource(R.color.ak_gray_900),
)

/** Tint strengths from `DESIGN_SYSTEM.md` §3–4. */
internal object TintAlpha {
    const val PRIMARY_CONTAINER_LIGHT = 0.10f
    const val PRIMARY_CONTAINER_DARK = 0.15f
    const val PILL_BACKGROUND = 0.12f
    const val PILL_BACKGROUND_WARNING = 0.20f
}
