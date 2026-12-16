package com.akclinics.dialer.core.common

import java.time.LocalTime
import java.time.ZoneId

/**
 * Local defaults for configurable business rules (harness §1.4). The server override is PENDING (gap G-04);
 * until management confirms README §8 these values apply.
 */
object BusinessDefaults {
    const val IDLE_TIMEOUT_SECONDS: Int = 300
    const val HEARTBEAT_INTERVAL_SECONDS: Int = 25
    const val SCHEDULER_DELAY_MINUTES: Int = 5
    const val CALL_LOG_SETTLE_DELAY_MS: Long = 1_800L
    const val PROGRESSIVE_PREVIEW_SECONDS: Int = 15

    /** Auto-dial window, interpreted in [CLINIC_ZONE]. */
    val CLINIC_CALLING_START_TIME: LocalTime = LocalTime.of(9, 30)
    val CLINIC_CALLING_END_TIME: LocalTime = LocalTime.of(19, 30)

    /** All clinic business rules run in IST. */
    val CLINIC_ZONE: ZoneId = ZoneId.of("Asia/Kolkata")
}
