package com.akclinics.dialer.core.designsystem.component

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.tooling.preview.Preview
import com.akclinics.dialer.core.designsystem.AKClinicsTheme
import com.akclinics.dialer.core.designsystem.AKTheme
import com.akclinics.dialer.core.designsystem.LeadStatusColor
import com.akclinics.dialer.core.designsystem.PillColors
import com.akclinics.dialer.core.designsystem.Spacing
import com.akclinics.dialer.core.designsystem.pillColors
import com.akclinics.dialer.core.designsystem.pillShape

/**
 * Rounded status label (agent live status, CRM grade, call outcome). Always shows text, so status is never
 * encoded by color alone (`DESIGN_SYSTEM.md` §7).
 */
@Composable
fun StatusPillBadge(
    label: String,
    colors: PillColors,
    modifier: Modifier = Modifier,
) {
    Surface(
        modifier = modifier,
        shape = pillShape(),
        color = colors.container,
        contentColor = colors.content,
    ) {
        Text(
            text = label,
            modifier = Modifier.padding(horizontal = Spacing.md, vertical = Spacing.xs),
            style = MaterialTheme.typography.labelMedium,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
        )
    }
}

/** Convenience overload for a solid status color, e.g. `AKTheme.extendedColors.statusOnline`. */
@Composable
fun StatusPillBadge(
    label: String,
    contentColor: Color,
    containerColor: Color,
    modifier: Modifier = Modifier,
) {
    StatusPillBadge(label = label, colors = PillColors(contentColor, containerColor), modifier = modifier)
}

@Preview(showBackground = true)
@Composable
private fun StatusPillBadgePreview() {
    AKClinicsTheme {
        Row(
            modifier = Modifier.padding(Spacing.lg),
            horizontalArrangement = Arrangement.spacedBy(Spacing.sm),
        ) {
            StatusPillBadge(label = "Grade 1: Not Contacted", colors = LeadStatusColor.SECONDARY.pillColors())
            StatusPillBadge(label = "Potential", colors = LeadStatusColor.WARNING.pillColors())
            StatusPillBadge(
                label = "ONLINE",
                contentColor = AKTheme.extendedColors.gray900,
                containerColor = AKTheme.extendedColors.statusOnline,
            )
        }
    }
}
