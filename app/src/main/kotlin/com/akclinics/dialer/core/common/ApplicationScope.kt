package com.akclinics.dialer.core.common

import javax.inject.Qualifier

/**
 * Qualifies the app-wide `CoroutineScope` (SupervisorJob) used for long-lived work such as the session cache,
 * WebSocket manager and presence FSM (guardrails §3.1, rule 4). Never use `GlobalScope`.
 */
@Qualifier
@Retention(AnnotationRetention.BINARY)
annotation class ApplicationScope
