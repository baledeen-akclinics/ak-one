package com.akclinics.dialer.core.designsystem

import androidx.compose.material3.Typography
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp
import com.akclinics.dialer.R

/** Bundled Inter 300–700 (`@font/inter`); bundled because sideloaded phones may lack the font provider. */
val Inter: FontFamily = FontFamily(
    Font(R.font.inter_light, FontWeight.Light),
    Font(R.font.inter_regular, FontWeight.Normal),
    Font(R.font.inter_medium, FontWeight.Medium),
    Font(R.font.inter_semibold, FontWeight.SemiBold),
    Font(R.font.inter_bold, FontWeight.Bold),
)

private fun interStyle(sizeSp: Int, lineHeightSp: Int, weight: FontWeight): TextStyle = TextStyle(
    fontFamily = Inter,
    fontWeight = weight,
    fontSize = sizeSp.sp,
    lineHeight = lineHeightSp.sp,
)

/** Type scale from `DESIGN_SYSTEM.md` §5 (proposed defaults until design supplies a scale). */
val AKTypography: Typography = Typography(
    displaySmall = interStyle(sizeSp = 36, lineHeightSp = 44, weight = FontWeight.Light),
    headlineSmall = interStyle(sizeSp = 24, lineHeightSp = 32, weight = FontWeight.SemiBold),
    titleLarge = interStyle(sizeSp = 20, lineHeightSp = 28, weight = FontWeight.SemiBold),
    titleMedium = interStyle(sizeSp = 16, lineHeightSp = 24, weight = FontWeight.SemiBold),
    titleSmall = interStyle(sizeSp = 14, lineHeightSp = 20, weight = FontWeight.Medium),
    bodyLarge = interStyle(sizeSp = 16, lineHeightSp = 24, weight = FontWeight.Normal),
    bodyMedium = interStyle(sizeSp = 14, lineHeightSp = 20, weight = FontWeight.Normal),
    bodySmall = interStyle(sizeSp = 12, lineHeightSp = 16, weight = FontWeight.Normal),
    labelLarge = interStyle(sizeSp = 14, lineHeightSp = 20, weight = FontWeight.SemiBold),
    labelMedium = interStyle(sizeSp = 12, lineHeightSp = 16, weight = FontWeight.Medium),
    labelSmall = interStyle(sizeSp = 11, lineHeightSp = 16, weight = FontWeight.Medium),
)
