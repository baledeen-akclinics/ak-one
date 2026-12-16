package com.akclinics.dialer.core.designsystem.component

import androidx.compose.material3.AlertDialog
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.tooling.preview.Preview
import com.akclinics.dialer.R
import com.akclinics.dialer.core.designsystem.AKClinicsTheme

/** Two-button confirmation. Use [isDestructive] for actions such as "End Session" or "Logout". */
@Composable
fun ConfirmationDialog(
    title: String,
    message: String,
    onConfirm: () -> Unit,
    onDismiss: () -> Unit,
    modifier: Modifier = Modifier,
    confirmLabel: String = stringResource(R.string.ds_confirm),
    dismissLabel: String = stringResource(R.string.ds_cancel),
    isDestructive: Boolean = false,
) {
    val confirmColors = if (isDestructive) {
        ButtonDefaults.textButtonColors(contentColor = MaterialTheme.colorScheme.error)
    } else {
        ButtonDefaults.textButtonColors()
    }
    AlertDialog(
        onDismissRequest = onDismiss,
        modifier = modifier,
        title = { Text(text = title) },
        text = { Text(text = message, style = MaterialTheme.typography.bodyMedium) },
        confirmButton = {
            TextButton(onClick = onConfirm, colors = confirmColors) { Text(confirmLabel) }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text(dismissLabel) }
        },
    )
}

@Preview
@Composable
private fun ConfirmationDialogPreview() {
    AKClinicsTheme {
        ConfirmationDialog(
            title = "End shift?",
            message = "2 call logs are not synced yet. Sync before logging out.",
            onConfirm = {},
            onDismiss = {},
            confirmLabel = "Log out",
            isDestructive = true,
        )
    }
}
