package com.akclinics.dialer.data.remote.dto

import kotlinx.serialization.Serializable

/**
 * CRM response envelope on every endpoint (`CRM_API_v1.md` §2): `{ status, code, message, data }`.
 * Unwrapped in the data layer by `safeApiCall`; never exposed to ViewModels.
 */
@Serializable
data class ApiEnvelope<T>(
    val status: Boolean,
    val code: Int,
    val message: String = "",
    val data: T? = null,
)
