package com.akclinics.dialer.telephony

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.os.Build
import android.telephony.SubscriptionInfo
import android.telephony.SubscriptionManager
import com.akclinics.dialer.core.common.DispatcherProvider
import com.akclinics.dialer.core.permissions.PermissionChecker
import com.akclinics.dialer.domain.model.SimCard
import com.akclinics.dialer.domain.repository.SimCardRepository
import dagger.hilt.android.qualifiers.ApplicationContext
import javax.inject.Inject
import kotlinx.coroutines.withContext
import timber.log.Timber

/** Lists active SIMs for the Company SIM picker (harness Pass 0.2.2). Binder calls run on the IO dispatcher. */
class SimCardReader @Inject constructor(
    @param:ApplicationContext private val context: Context,
    private val permissionChecker: PermissionChecker,
    private val dispatchers: DispatcherProvider,
) : SimCardRepository {

    // READ_PHONE_STATE / READ_PHONE_NUMBERS are checked through PermissionChecker right before each call.
    @SuppressLint("MissingPermission")
    override suspend fun activeSimCards(): List<SimCard> = withContext(dispatchers.io) {
        if (!permissionChecker.hasPermission(Manifest.permission.READ_PHONE_STATE)) return@withContext emptyList()
        val subscriptionManager = context.getSystemService(SubscriptionManager::class.java)
            ?: return@withContext emptyList()
        val subscriptions = try {
            subscriptionManager.activeSubscriptionInfoList.orEmpty()
        } catch (security: SecurityException) {
            Timber.w(security, "Active SIM list unavailable")
            emptyList()
        }
        subscriptions
            .map { info ->
                SimCard(
                    subscriptionId = info.subscriptionId,
                    slotIndex = info.simSlotIndex,
                    carrierName = info.carrierName?.toString()?.takeIf(String::isNotBlank),
                    displayName = info.displayName?.toString()?.takeIf(String::isNotBlank),
                    phoneNumber = phoneNumber(subscriptionManager, info),
                )
            }
            .sortedBy { it.slotIndex }
    }

    @SuppressLint("MissingPermission")
    private fun phoneNumber(subscriptionManager: SubscriptionManager, info: SubscriptionInfo): String? {
        if (!permissionChecker.hasPermission(Manifest.permission.READ_PHONE_NUMBERS)) return null
        val number = try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                subscriptionManager.getPhoneNumber(info.subscriptionId)
            } else {
                @Suppress("DEPRECATION")
                info.number
            }
        } catch (security: SecurityException) {
            Timber.w(security, "SIM number unavailable")
            null
        }
        return number?.takeIf(String::isNotBlank)
    }
}
