package com.akclinics.dialer.data.local.entity

import androidx.room.ColumnInfo
import androidx.room.Entity
import androidx.room.Index
import androidx.room.PrimaryKey
import java.time.Instant

/**
 * Cached CRM lead (harness Pass 0.1.3). Built from `Dump1LeadItem` (nested `{id,name}`) or `LeadLookupItem`
 * (flat `*_id` / `*_name`). Server ids are integers.
 */
@Entity(
    tableName = "leads",
    indices = [
        Index(value = ["lead_owner_id", "lead_status_id"]),
        Index(value = ["phone_last10"]),
        Index(value = ["followup_date"]),
    ],
)
data class LeadEntity(
    @PrimaryKey @ColumnInfo(name = "id") val id: Long,
    @ColumnInfo(name = "name") val name: String,
    @ColumnInfo(name = "mobile") val mobile: String?,
    @ColumnInfo(name = "mobile_country_code") val mobileCountryCode: String?,
    @ColumnInfo(name = "is_phone_masked") val isPhoneMasked: Boolean,
    /** Derived with `PhoneNormalizer.last10Digits`; `null` when masked. */
    @ColumnInfo(name = "phone_last10") val phoneLast10: String?,
    @ColumnInfo(name = "alternate_mobile") val alternateMobile: String?,
    @ColumnInfo(name = "alternate_mobile_country_code") val alternateMobileCountryCode: String?,
    @ColumnInfo(name = "email") val email: String?,
    @ColumnInfo(name = "gender") val gender: String?,
    @ColumnInfo(name = "city") val city: String?,
    @ColumnInfo(name = "lead_status_id") val leadStatusId: Long?,
    @ColumnInfo(name = "lead_status_name") val leadStatusName: String?,
    @ColumnInfo(name = "lead_stage_id") val leadStageId: Long?,
    @ColumnInfo(name = "lead_stage_name") val leadStageName: String?,
    @ColumnInfo(name = "lead_owner_id") val leadOwnerId: Long?,
    @ColumnInfo(name = "lead_owner_name") val leadOwnerName: String?,
    @ColumnInfo(name = "procedure_category_id") val procedureCategoryId: Long?,
    @ColumnInfo(name = "procedure_category_name") val procedureCategoryName: String?,
    @ColumnInfo(name = "lead_source") val leadSource: String?,
    @ColumnInfo(name = "followup_date") val followupDate: Instant?,
    @ColumnInfo(name = "created_at") val createdAt: Instant?,
    @ColumnInfo(name = "called_today") val calledToday: Boolean,
    /** CRM value: `connected` / `not_connected`, or `null` when not called today. */
    @ColumnInfo(name = "today_call_status") val todayCallStatus: String?,
    @ColumnInfo(name = "description") val description: String?,
    /** Part of the current Today Calling — Dump 1 list (lookup-only leads are `false`). */
    @ColumnInfo(name = "in_dump1") val inDump1: Boolean,
    /** Changed locally (e.g. optimistic status after the post-call form) and not yet confirmed by the server. */
    @ColumnInfo(name = "local_dirty") val localDirty: Boolean,
    @ColumnInfo(name = "cached_at") val cachedAt: Instant,
)
