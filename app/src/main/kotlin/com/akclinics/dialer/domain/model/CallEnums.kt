package com.akclinics.dialer.domain.model

// Call-tracking enums shared by Room, workers and UI. Open enums carry UNKNOWN so a value added later
// (e.g. a telephony-routed trigger or ABANDONED call type) never crashes decoding (FUTURE_CONTACT_CENTRE.md §2).

enum class CallDirection { OUTBOUND, INBOUND, UNKNOWN }

/** How a call was started (harness Pass 1.3.1). */
enum class DialTrigger { MANUAL_TAP, AUTO_SCHEDULER, PROGRESSIVE, INCOMING, UNKNOWN }

/** CRM `connection_status`: connected ⇔ `CallLog.Calls.DURATION > 0`. No carrier sub-reasons. */
enum class ConnectionStatus { CONNECTED, NOT_CONNECTED }

/** Outcome from `CallLog.Calls.TYPE` (harness Pass 1.3.3). */
enum class CallType { OUTGOING, ANSWERED, MISSED, REJECTED, BLOCKED, UNKNOWN }

/** Post-call form state of a local call row. */
enum class WrapUpState { AWAITING_FORM, SUBMITTED, SKIPPED, NOT_REQUIRED }

/** Outbound sync state for call logs and call events. */
enum class SyncStatus { PENDING, IN_FLIGHT, SYNCED, NEEDS_RECONCILIATION, FAILED }

/** OEM recording upload lifecycle (Pass 2.2). */
enum class RecordingUploadStatus { QUEUED, UPLOADING, UPLOADED, FAILED }
