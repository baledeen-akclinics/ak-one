package com.akclinics.dialer.core.permissions

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.provider.Settings
import timber.log.Timber

/**
 * Opens system Settings screens for this app only. All intents are explicit system actions scoped to our package
 * URI; nothing from outside the app is forwarded (android-intent-security).
 */
object SystemSettingsLauncher {

    private const val PACKAGE_SCHEME = "package"

    fun openAppDetails(context: Context) {
        context.safeStart(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, context.packageUri()))
    }

    /** Opens the special-access screen for this app, falling back to app details on OEM builds without it. */
    fun openSpecialAccess(context: Context, action: String) {
        val intent = if (action == Settings.ACTION_APP_NOTIFICATION_SETTINGS) {
            Intent(action).putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
        } else {
            Intent(action, context.packageUri())
        }
        if (!context.safeStart(intent)) openAppDetails(context)
    }

    private fun Context.packageUri(): Uri = Uri.fromParts(PACKAGE_SCHEME, packageName, null)

    private fun Context.safeStart(intent: Intent): Boolean = try {
        if (this !is Activity) intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        startActivity(intent)
        true
    } catch (notFound: ActivityNotFoundException) {
        Timber.w(notFound, "No settings screen for %s", intent.action)
        false
    }
}
