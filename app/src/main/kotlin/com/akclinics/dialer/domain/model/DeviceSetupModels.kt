package com.akclinics.dialer.domain.model

/** One active SIM on the handset. */
data class SimCard(
    val subscriptionId: Int,
    /** 0-based slot index. */
    val slotIndex: Int,
    val carrierName: String?,
    val displayName: String?,
    /** May be `null`: many operators do not write the number to the SIM. */
    val phoneNumber: String?,
)

/** Per-device choices made during onboarding. */
data class DeviceSetup(
    val selectedSimSubscriptionId: Int?,
    /** All Files Access skipped on a non-recording test device (harness Pass 0.2.2). */
    val allFilesAccessSkipped: Boolean,
)

/** Items on the permission checklist (harness Pass 0.2.2), in display order. */
enum class OnboardingRequirement(val isSkippable: Boolean) {
    PHONE_AND_CALL_LOGS(isSkippable = false),
    NOTIFICATIONS(isSkippable = false),
    DISPLAY_OVER_APPS(isSkippable = false),
    EXACT_ALARMS(isSkippable = false),
    BATTERY_OPTIMIZATION(isSkippable = false),
    /** Needed for OEM call-recording upload and cleanup; may be skipped with a warning on test devices. */
    ALL_FILES_ACCESS(isSkippable = true),
}

data class RequirementStatus(
    val requirement: OnboardingRequirement,
    val isGranted: Boolean,
)

/** Everything the onboarding screen and the navigation gate need. */
data class OnboardingStatus(
    val requirements: List<RequirementStatus>,
    val simCards: List<SimCard>,
    /** Set only when the stored SIM is still active on the device. */
    val selectedSimSubscriptionId: Int?,
    val allFilesAccessSkipped: Boolean,
) {
    val isComplete: Boolean
        get() = selectedSimSubscriptionId != null &&
            requirements.all { it.isGranted || (it.requirement.isSkippable && allFilesAccessSkipped) }
}

/** Local data the CRM has not received yet; logout is blocked while any exists (harness Pass 0.2.3). */
data class PendingSyncCounts(
    val callLogs: Int,
    val recordings: Int,
) {
    val hasPending: Boolean get() = callLogs > 0 || recordings > 0
}
