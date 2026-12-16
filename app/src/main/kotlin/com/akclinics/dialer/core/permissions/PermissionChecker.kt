package com.akclinics.dialer.core.permissions

import android.app.AlarmManager
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.os.Environment
import android.os.PowerManager
import android.provider.Settings
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import com.akclinics.dialer.core.common.DispatcherProvider
import com.akclinics.dialer.domain.model.OnboardingRequirement
import com.akclinics.dialer.domain.repository.PermissionStatusRepository
import dagger.hilt.android.qualifiers.ApplicationContext
import javax.inject.Inject
import javax.inject.Singleton
import kotlinx.coroutines.withContext

/**
 * Single place that asks the OS whether a permission or special access is granted (guardrails §10). Call it
 * immediately before protected APIs; it never requests anything itself.
 */
@Singleton
class PermissionChecker @Inject constructor(
    @param:ApplicationContext private val context: Context,
) {

    fun hasPermission(permission: String): Boolean =
        ContextCompat.checkSelfPermission(context, permission) == PackageManager.PERMISSION_GRANTED

    fun hasAll(permissions: List<String>): Boolean = permissions.all(::hasPermission)

    fun canDrawOverlays(): Boolean = Settings.canDrawOverlays(context)

    fun canScheduleExactAlarms(): Boolean =
        Build.VERSION.SDK_INT < Build.VERSION_CODES.S ||
            context.getSystemService(AlarmManager::class.java)?.canScheduleExactAlarms() == true

    fun isIgnoringBatteryOptimizations(): Boolean =
        context.getSystemService(PowerManager::class.java)?.isIgnoringBatteryOptimizations(context.packageName) == true

    fun areNotificationsAllowed(): Boolean =
        hasAll(OnboardingPermissions.runtimePermissionsFor(OnboardingRequirement.NOTIFICATIONS)) &&
            NotificationManagerCompat.from(context).areNotificationsEnabled()

    fun hasAllFilesAccess(): Boolean = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
        Environment.isExternalStorageManager()
    } else {
        hasAll(OnboardingPermissions.runtimePermissionsFor(OnboardingRequirement.ALL_FILES_ACCESS))
    }
}

class AndroidPermissionStatusRepository @Inject constructor(
    private val checker: PermissionChecker,
    private val dispatchers: DispatcherProvider,
) : PermissionStatusRepository {

    override suspend fun isGranted(requirement: OnboardingRequirement): Boolean = withContext(dispatchers.io) {
        when (requirement) {
            OnboardingRequirement.PHONE_AND_CALL_LOGS ->
                checker.hasAll(OnboardingPermissions.runtimePermissionsFor(requirement))
            OnboardingRequirement.NOTIFICATIONS -> checker.areNotificationsAllowed()
            OnboardingRequirement.DISPLAY_OVER_APPS -> checker.canDrawOverlays()
            OnboardingRequirement.EXACT_ALARMS -> checker.canScheduleExactAlarms()
            OnboardingRequirement.BATTERY_OPTIMIZATION -> checker.isIgnoringBatteryOptimizations()
            OnboardingRequirement.ALL_FILES_ACCESS -> checker.hasAllFilesAccess()
        }
    }
}
