package com.akclinics.dialer.presentation.common

import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.tooling.preview.Preview
import com.akclinics.dialer.R
import com.akclinics.dialer.core.designsystem.AKClinicsTheme
import com.akclinics.dialer.core.designsystem.component.EmptyStateView

/** Placeholder for a tab whose screen or backend is not built yet (harness Pass 0.2.3). */
@Composable
fun ComingSoonScreen(featureName: String, modifier: Modifier = Modifier) {
    EmptyStateView(
        title = stringResource(R.string.coming_soon_title),
        message = stringResource(R.string.coming_soon_body, featureName),
        modifier = modifier,
    )
}

@Preview(showBackground = true)
@Composable
private fun ComingSoonScreenPreview() {
    AKClinicsTheme { ComingSoonScreen(featureName = "Live Board") }
}
