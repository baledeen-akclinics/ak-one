package com.akclinics.dialer.domain.model

// Auto-Call Scheduler enums (harness Pass 3.1, README_Backend B6 / B6.1). The queue endpoints are PENDING (G-12, G-19).

enum class QueueType { YESTERDAY_BACKLOG, MISSED_INCOMING, REQUESTED_CALLBACK, UNKNOWN }

enum class QueueItemStatus { PENDING, ARMED, NOTIFIED, SNOOZED, DEFERRED_FOR_ACTIVE_CALL, COMPLETED, CANCELLED, UNKNOWN }

/** Missed-call callback follow-up: PENDING → ATTEMPTED → CONNECTED → CLOSED. */
enum class FollowUpStatus { PENDING, ATTEMPTED, CONNECTED, CLOSED, UNKNOWN }
