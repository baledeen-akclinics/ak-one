package com.akclinics.dialer.data.local.entity

import androidx.room.ColumnInfo
import androidx.room.Entity
import androidx.room.PrimaryKey

/** `LeadStatusItem` — CRM grades and their follow-up rules (`GET /leads/lead-statuses`). */
@Entity(tableName = "lead_statuses")
data class LeadStatusEntity(
    @PrimaryKey @ColumnInfo(name = "id") val id: Long,
    @ColumnInfo(name = "name") val name: String,
    /** `secondary | info | warning | primary | success | danger`. */
    @ColumnInfo(name = "color") val color: String,
    @ColumnInfo(name = "is_lost") val isLost: Boolean,
    /** `null` = uncapped. */
    @ColumnInfo(name = "max_followup_days") val maxFollowupDays: Int?,
    @ColumnInfo(name = "followup_locked_to_appointment") val followupLockedToAppointment: Boolean,
    /** Server order of the list. */
    @ColumnInfo(name = "sort_index") val sortIndex: Int,
)

/** `GET /procedure-categories` (treatment interest). */
@Entity(tableName = "procedure_categories")
data class ProcedureCategoryEntity(
    @PrimaryKey @ColumnInfo(name = "id") val id: Long,
    @ColumnInfo(name = "name") val name: String,
)

/** `GET /countries` — `country_code` such as `+91`, with `max_phone_length` for validation. */
@Entity(tableName = "countries")
data class CountryEntity(
    @PrimaryKey @ColumnInfo(name = "country_code") val countryCode: String,
    @ColumnInfo(name = "name") val name: String,
    @ColumnInfo(name = "max_phone_length") val maxPhoneLength: Int?,
)
