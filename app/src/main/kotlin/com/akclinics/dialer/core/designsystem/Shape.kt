package com.akclinics.dialer.core.designsystem

import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Shapes
import androidx.compose.runtime.Composable
import androidx.compose.runtime.ReadOnlyComposable
import androidx.compose.ui.res.dimensionResource
import com.akclinics.dialer.R

/** Shape mapping from `DESIGN_SYSTEM.md` §6, built from the `ak_radius_*` dimens. */
@Composable
@ReadOnlyComposable
internal fun akShapes(): Shapes {
    val control = RoundedCornerShape(dimensionResource(R.dimen.ak_radius_control))
    val card = RoundedCornerShape(dimensionResource(R.dimen.ak_radius_card))
    val large = RoundedCornerShape(dimensionResource(R.dimen.ak_radius_lg))
    return Shapes(
        extraSmall = control,
        small = control,
        medium = card,
        large = large,
        extraLarge = large,
    )
}

/** Fully rounded shape for status pills, badges and avatars (`radius.pill`). */
@Composable
@ReadOnlyComposable
fun pillShape(): RoundedCornerShape = RoundedCornerShape(dimensionResource(R.dimen.ak_radius_pill))
