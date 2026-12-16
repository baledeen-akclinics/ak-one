package com.akclinics.dialer.data.remote.api

import com.akclinics.dialer.data.remote.dto.ApiEnvelope
import com.akclinics.dialer.data.remote.dto.LoginRequestDto
import com.akclinics.dialer.data.remote.dto.LoginResponseDto
import com.akclinics.dialer.data.remote.dto.MeResponseDto
import kotlinx.serialization.json.JsonObject
import retrofit2.http.Body
import retrofit2.http.GET
import retrofit2.http.Header
import retrofit2.http.POST

/** Live auth endpoints (`CRM_API_v1.md` §3.1). Refresh lives in [AuthRefreshApi]. */
interface AuthApi {

    @POST("auth/login")
    suspend fun login(@Body body: LoginRequestDto): ApiEnvelope<LoginResponseDto>

    @GET("auth/me")
    suspend fun me(): ApiEnvelope<MeResponseDto>

    /**
     * Revokes the access token and its refresh tokens. [authorization] overrides the stored token, used to revoke
     * tokens issued to an inactive account that were never stored; `null` uses the stored session.
     */
    @POST("auth/logout")
    suspend fun logout(@Header("Authorization") authorization: String? = null): ApiEnvelope<JsonObject>
}
