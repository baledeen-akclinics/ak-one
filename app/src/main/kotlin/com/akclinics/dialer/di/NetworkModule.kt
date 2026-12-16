package com.akclinics.dialer.di

import com.akclinics.dialer.BuildConfig
import com.akclinics.dialer.core.network.AuthInterceptor
import com.akclinics.dialer.core.network.ConnectivityNetworkMonitor
import com.akclinics.dialer.core.network.NetworkConstants
import com.akclinics.dialer.core.network.NetworkMonitor
import com.akclinics.dialer.core.network.TokenAuthenticator
import com.akclinics.dialer.data.remote.api.AuthApi
import com.akclinics.dialer.data.remote.api.AuthRefreshApi
import dagger.Binds
import dagger.Module
import dagger.Provides
import dagger.hilt.InstallIn
import dagger.hilt.components.SingletonComponent
import java.util.concurrent.TimeUnit
import javax.inject.Qualifier
import javax.inject.Singleton
import kotlinx.serialization.json.Json
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.logging.HttpLoggingInterceptor
import retrofit2.Retrofit
import retrofit2.converter.kotlinx.serialization.asConverterFactory
import timber.log.Timber

/** OkHttp client without auth: used only for `POST /auth/refresh`, so a failed refresh cannot recurse. */
@Qualifier
@Retention(AnnotationRetention.BINARY)
annotation class AnonymousClient

/** OkHttp client for multipart audio uploads: 120 s write timeout and no body logging (Pass 2.2). */
@Qualifier
@Retention(AnnotationRetention.BINARY)
annotation class UploadClient

@Module
@InstallIn(SingletonComponent::class)
abstract class NetworkModule {

    @Binds
    abstract fun bindNetworkMonitor(impl: ConnectivityNetworkMonitor): NetworkMonitor

    companion object {
        private const val HTTP_LOG_TAG = "OkHttp"

        @Provides
        @Singleton
        fun provideJson(): Json = Json {
            ignoreUnknownKeys = true
            encodeDefaults = true
            explicitNulls = false
        }

        @Provides
        @Singleton
        fun provideLoggingInterceptor(): HttpLoggingInterceptor =
            HttpLoggingInterceptor { message -> Timber.tag(HTTP_LOG_TAG).d(message) }.apply {
                level = if (BuildConfig.DEBUG) HttpLoggingInterceptor.Level.BODY else HttpLoggingInterceptor.Level.NONE
                redactHeader(NetworkConstants.HEADER_AUTHORIZATION)
            }

        @Provides
        @Singleton
        @AnonymousClient
        fun provideAnonymousOkHttpClient(logging: HttpLoggingInterceptor): OkHttpClient =
            OkHttpClient.Builder()
                .connectTimeout(NetworkConstants.DEFAULT_TIMEOUT_SECONDS, TimeUnit.SECONDS)
                .readTimeout(NetworkConstants.DEFAULT_TIMEOUT_SECONDS, TimeUnit.SECONDS)
                .writeTimeout(NetworkConstants.DEFAULT_TIMEOUT_SECONDS, TimeUnit.SECONDS)
                .addInterceptor(logging)
                .build()

        /** Default client for every authenticated CRM call. */
        @Provides
        @Singleton
        fun provideOkHttpClient(
            @AnonymousClient anonymousClient: OkHttpClient,
            authInterceptor: AuthInterceptor,
            tokenAuthenticator: TokenAuthenticator,
        ): OkHttpClient = anonymousClient.newBuilder()
            .apply { interceptors().add(0, authInterceptor) }
            .authenticator(tokenAuthenticator)
            .build()

        @Provides
        @Singleton
        @UploadClient
        fun provideUploadOkHttpClient(
            authInterceptor: AuthInterceptor,
            tokenAuthenticator: TokenAuthenticator,
        ): OkHttpClient = OkHttpClient.Builder()
            .connectTimeout(NetworkConstants.DEFAULT_TIMEOUT_SECONDS, TimeUnit.SECONDS)
            .readTimeout(NetworkConstants.DEFAULT_TIMEOUT_SECONDS, TimeUnit.SECONDS)
            .writeTimeout(NetworkConstants.UPLOAD_WRITE_TIMEOUT_SECONDS, TimeUnit.SECONDS)
            .addInterceptor(authInterceptor)
            .authenticator(tokenAuthenticator)
            .build()

        @Provides
        @Singleton
        fun provideRetrofit(okHttpClient: OkHttpClient, json: Json): Retrofit =
            buildRetrofit(okHttpClient, json)

        @Provides
        @Singleton
        fun provideAuthApi(retrofit: Retrofit): AuthApi = retrofit.create(AuthApi::class.java)

        @Provides
        @Singleton
        fun provideAuthRefreshApi(@AnonymousClient anonymousClient: OkHttpClient, json: Json): AuthRefreshApi =
            buildRetrofit(anonymousClient, json).create(AuthRefreshApi::class.java)

        private fun buildRetrofit(client: OkHttpClient, json: Json): Retrofit = Retrofit.Builder()
            .baseUrl(requireBaseUrl())
            .client(client)
            .addConverterFactory(json.asConverterFactory(NetworkConstants.CONTENT_TYPE_JSON.toMediaType()))
            .build()

        /** Fails fast with a clear message instead of guessing a host (gap G-01: prod URL not provided yet). */
        private fun requireBaseUrl(): String = BuildConfig.BASE_URL.ifBlank {
            error(
                "BASE_URL is not configured for the '${BuildConfig.FLAVOR}' flavor (gap G-01). " +
                    "Set it in app/build.gradle.kts productFlavors.",
            )
        }
    }
}
