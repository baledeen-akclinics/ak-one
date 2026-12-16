package com.akclinics.dialer.data.local

import androidx.room.TypeConverter
import com.akclinics.dialer.domain.model.CallDirection
import com.akclinics.dialer.domain.model.CallType
import com.akclinics.dialer.domain.model.DialTrigger
import com.akclinics.dialer.domain.model.FollowUpStatus
import com.akclinics.dialer.domain.model.QueueItemStatus
import com.akclinics.dialer.domain.model.QueueType
import java.time.Instant

/**
 * Instants are stored as epoch milliseconds. Open enums are stored by name and fall back to `UNKNOWN` for a
 * value this app version does not know. Closed enums (written only by this app) use Room's built-in conversion.
 */
class DialerTypeConverters {

    @TypeConverter
    fun instantToEpochMillis(value: Instant?): Long? = value?.toEpochMilli()

    @TypeConverter
    fun epochMillisToInstant(value: Long?): Instant? = value?.let(Instant::ofEpochMilli)

    @TypeConverter
    fun callDirectionToName(value: CallDirection?): String? = value?.name

    @TypeConverter
    fun nameToCallDirection(value: String?): CallDirection? = value?.let { enumOrUnknown(it, CallDirection.UNKNOWN) }

    @TypeConverter
    fun dialTriggerToName(value: DialTrigger?): String? = value?.name

    @TypeConverter
    fun nameToDialTrigger(value: String?): DialTrigger? = value?.let { enumOrUnknown(it, DialTrigger.UNKNOWN) }

    @TypeConverter
    fun callTypeToName(value: CallType?): String? = value?.name

    @TypeConverter
    fun nameToCallType(value: String?): CallType? = value?.let { enumOrUnknown(it, CallType.UNKNOWN) }

    @TypeConverter
    fun queueTypeToName(value: QueueType?): String? = value?.name

    @TypeConverter
    fun nameToQueueType(value: String?): QueueType? = value?.let { enumOrUnknown(it, QueueType.UNKNOWN) }

    @TypeConverter
    fun queueItemStatusToName(value: QueueItemStatus?): String? = value?.name

    @TypeConverter
    fun nameToQueueItemStatus(value: String?): QueueItemStatus? =
        value?.let { enumOrUnknown(it, QueueItemStatus.UNKNOWN) }

    @TypeConverter
    fun followUpStatusToName(value: FollowUpStatus?): String? = value?.name

    @TypeConverter
    fun nameToFollowUpStatus(value: String?): FollowUpStatus? =
        value?.let { enumOrUnknown(it, FollowUpStatus.UNKNOWN) }

    private inline fun <reified E : Enum<E>> enumOrUnknown(name: String, unknown: E): E =
        enumValues<E>().firstOrNull { it.name == name } ?: unknown
}
