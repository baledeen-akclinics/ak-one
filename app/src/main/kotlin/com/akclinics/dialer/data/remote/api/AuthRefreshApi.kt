package com.akclinics.dialer.data.remote.api

import com.akclinics.dialer.data.remote.dto.ApiEnvelope
import com.akclinics.dialer.data.remote.dto.RefreshTokenRequestDto
import com.akclinics.dialer.data.remote.dto.TokenResponseDto
import retrofit2.Call
import retrofit2.http.Body
import retrofit2.http.POST

/**
 * Token refresh used only by `TokenAuthenticator`. It returns a blocking [Call] because OkHttp's `Authenticator`
 * is synchronous, and it runs on a client without the authenticator so a failed refresh cannot recurse.
 */
interface AuthRefreshApi {
    @POST("auth/refresh")
    fun refresh(@Body body: RefreshTokenRequestDto): Call<ApiEnvelope<TokenResponseDto>>
}
