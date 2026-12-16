package com.akclinics.dialer.core.permissions

import android.Manifest
import android.os.Build
import android.provider.Settings
import com.akclinics.dialer.domain.model.OnboardingRequirement

/**
 * How each checklist item is granted on this OS version: runtime permissions through the system dialog, or a
 * special-access screen in system Settings (harness Pass 0.2.2).
 */
object OnboardingPermissions {

    private val PHONE_AND_CALL_LOGS = listOf(
        Manifest.permission.CALL_PHONE,
        Manifest.permission.READ_PHONE_STATE,
        Manifest.permission.READ_PHONE_NUMBERS,
        Manifest.permission.READ_CALL_LOG,
    )

    /** Below Android 11, OEM recording folders are reached with legacy storage permissions. */
    private val LEGACY_STORAGE = listOf(
        Manifest.permission.READ_EXTERNAL_STORAGE,
        Manifest.permission.WRITE_EXTERNAL_STORAGE,
    )

    fun runtimePermissionsFor(requirement: OnboardingRequirement): List<String> = when (requirement) {
        OnboardingRequirement.PHONE_AND_CALL_LOGS -> PHONE_AND_CALL_LOGS
        OnboardingRequirement.NOTIFICATIONS ->
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                listOf(Manifest.permission.POST_NOTIFICATIONS)
            } else {
                emptyList()
            }
        OnboardingRequirement.ALL_FILES_ACCESS ->
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) LEGACY_STORAGE else emptyList()
        OnboardingRequirement.DISPLAY_OVER_APPS,
        OnboardingRequirement.EXACT_ALARMS,
        OnboardingRequirement.BATTERY_OPTIMIZATION,
        -> emptyList()
    }

    /**
     * System Settings action for the item, used when no runtime permission is left to request. `null` when the
     * item has no settings screen on this OS version.
     */
    fun settingsActionFor(requirement: OnboardingRequirement): String? = when (requirement) {
        OnboardingRequirement.PHONE_AND_CALL_LOGS -> null
        // Also covers API 33+ when the permission is granted but notifications are switched off.
        OnboardingRequirement.NOTIFICATIONS -> Settings.ACTION_APP_NOTIFICATION_SETTINGS
        OnboardingRequirement.DISPLAY_OVER_APPS -> Settings.ACTION_MANAGE_OVERLAY_PERMISSION
        OnboardingRequirement.EXACT_ALARMS ->
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM else null
        OnboardingRequirement.BATTERY_OPTIMIZATION -> Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS
        OnboardingRequirement.ALL_FILES_ACCESS ->
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION
            } else {
                null
            }
    }
}
