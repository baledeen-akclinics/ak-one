package com.akclinics.dialer.core.designsystem

import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.ReadOnlyComposable
import androidx.compose.ui.graphics.Color

/** CRM `LeadStatusItem.color` values (`GET /leads/lead-statuses`). Unknown values map to [UNKNOWN]. */
enum class LeadStatusColor {
    PRIMARY, SUCCESS, INFO, WARNING, DANGER, SECONDARY, UNKNOWN;

    companion object {
        /** Pure mapping from the CRM string; never compare strings in Composables. */
        fun fromCrm(value: String?): LeadStatusColor =
            entries.firstOrNull { it != UNKNOWN && it.name.equals(value?.trim(), ignoreCase = true) } ?: UNKNOWN
    }
}

@Immutable
data class PillColors(val content: Color, val container: Color)

/** Pill text and background for a CRM grade (`DESIGN_SYSTEM.md` §4). */
@Composable
@ReadOnlyComposable
fun LeadStatusColor.pillColors(): PillColors {
    val ext = AKTheme.extendedColors
    val primary = MaterialTheme.colorScheme.primary
    return when (this) {
        LeadStatusColor.PRIMARY -> PillColors(primary, primary.copy(alpha = TintAlpha.PILL_BACKGROUND))
        LeadStatusColor.SUCCESS -> PillColors(ext.success, ext.success.copy(alpha = TintAlpha.PILL_BACKGROUND))
        LeadStatusColor.INFO -> PillColors(ext.info, ext.info.copy(alpha = TintAlpha.PILL_BACKGROUND))
        LeadStatusColor.WARNING -> PillColors(ext.gray900, ext.warning.copy(alpha = TintAlpha.PILL_BACKGROUND_WARNING))
        LeadStatusColor.DANGER -> PillColors(ext.danger, ext.danger.copy(alpha = TintAlpha.PILL_BACKGROUND))
        LeadStatusColor.SECONDARY ->
            if (ext.isDark) PillColors(ext.gray400, ext.border) else PillColors(ext.gray700, ext.gray300)
        LeadStatusColor.UNKNOWN -> PillColors(ext.gray700, ext.gray200)
    }
}
