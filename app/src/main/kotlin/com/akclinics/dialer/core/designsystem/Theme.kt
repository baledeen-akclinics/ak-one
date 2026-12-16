package com.akclinics.dialer.core.designsystem

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.ColorScheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.ReadOnlyComposable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.compositeOver
import androidx.compose.ui.res.colorResource
import com.akclinics.dialer.R

/**
 * AK Clinics Material 3 theme (harness Pass 0.1.4, `DESIGN_SYSTEM.md` §3). Brand colors are fixed, so there is
 * no dynamic color. Token resources follow the system night mode, so [darkTheme] should match it.
 */
@Composable
fun AKClinicsTheme(
    darkTheme: Boolean = isSystemInDarkTheme(),
    content: @Composable () -> Unit,
) {
    val extendedColors = akExtendedColors(isDark = darkTheme)
    val colorScheme = akColorScheme(extendedColors)
    CompositionLocalProvider(LocalAKExtendedColors provides extendedColors) {
        MaterialTheme(
            colorScheme = colorScheme,
            typography = AKTypography,
            shapes = akShapes(),
            content = content,
        )
    }
}

/** Access to tokens that are not Material 3 roles: `AKTheme.extendedColors.statusOnline`. */
object AKTheme {
    val extendedColors: AKExtendedColors
        @Composable
        @ReadOnlyComposable
        get() = LocalAKExtendedColors.current
}

@Composable
@ReadOnlyComposable
private fun akColorScheme(ext: AKExtendedColors): ColorScheme {
    val primary = colorResource(R.color.ak_primary)
    val onPrimary = colorResource(R.color.ak_on_primary)
    val containerAlpha = if (ext.isDark) TintAlpha.PRIMARY_CONTAINER_DARK else TintAlpha.PRIMARY_CONTAINER_LIGHT
    val primaryContainer = primary.copy(alpha = containerAlpha).compositeOver(ext.surface)
    val infoContainer = ext.info.copy(alpha = TintAlpha.PILL_BACKGROUND).compositeOver(ext.surface)
    val errorContainer = ext.danger.copy(alpha = TintAlpha.PILL_BACKGROUND).compositeOver(ext.surface)

    return if (ext.isDark) {
        darkColorScheme(
            primary = primary,
            onPrimary = onPrimary,
            primaryContainer = primaryContainer,
            onPrimaryContainer = primary,
            inversePrimary = primary,
            secondary = ext.gray400,
            onSecondary = ext.gray900,
            secondaryContainer = ext.border,
            onSecondaryContainer = ext.text,
            tertiary = ext.info,
            onTertiary = Color.White,
            tertiaryContainer = infoContainer,
            onTertiaryContainer = ext.info,
            error = ext.danger,
            onError = Color.White,
            errorContainer = errorContainer,
            onErrorContainer = ext.danger,
            background = ext.page,
            onBackground = ext.text,
            surface = ext.surface,
            onSurface = ext.text,
            surfaceVariant = ext.border,
            onSurfaceVariant = ext.gray500,
            surfaceTint = ext.surface,
            outline = ext.divider,
            outlineVariant = ext.border,
            surfaceContainerLowest = ext.surface,
            surfaceContainerLow = ext.surface,
            surfaceContainer = ext.surface,
            surfaceContainerHigh = ext.surface,
            surfaceContainerHighest = ext.surface,
        )
    } else {
        lightColorScheme(
            primary = primary,
            onPrimary = onPrimary,
            primaryContainer = primaryContainer,
            onPrimaryContainer = primary,
            inversePrimary = primary,
            secondary = ext.gray700,
            onSecondary = Color.White,
            secondaryContainer = ext.gray300,
            onSecondaryContainer = ext.text,
            tertiary = ext.info,
            onTertiary = Color.White,
            tertiaryContainer = infoContainer,
            onTertiaryContainer = ext.info,
            error = ext.danger,
            onError = Color.White,
            errorContainer = errorContainer,
            onErrorContainer = ext.danger,
            background = ext.page,
            onBackground = ext.text,
            surface = ext.surface,
            onSurface = ext.text,
            surfaceVariant = ext.gray200,
            onSurfaceVariant = ext.gray700,
            surfaceTint = ext.surface,
            outline = ext.divider,
            outlineVariant = ext.border,
            surfaceContainerLowest = ext.surface,
            surfaceContainerLow = ext.surface,
            surfaceContainer = ext.surface,
            surfaceContainerHigh = ext.surface,
            surfaceContainerHighest = ext.surface,
        )
    }
}
