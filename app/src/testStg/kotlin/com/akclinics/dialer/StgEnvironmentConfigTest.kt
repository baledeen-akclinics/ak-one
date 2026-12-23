package com.akclinics.dialer

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** Guards the `stg` flavor's BuildConfig against an accidental blank or malformed base URL (`CRM_API_v1.md` §1). */
class StgEnvironmentConfigTest {

    @Test
    fun `stg flavor targets the staging host`() {
        assertEquals("stg", BuildConfig.FLAVOR)
        assertEquals("STG", BuildConfig.ENVIRONMENT_LABEL)
    }

    @Test
    fun `stg base url is https and ends with api v1 slash`() {
        val baseUrl = BuildConfig.BASE_URL
        assertTrue("BASE_URL must not be blank", baseUrl.isNotBlank())
        assertTrue("BASE_URL must use https: $baseUrl", baseUrl.startsWith("https://"))
        assertTrue("Retrofit needs a trailing /api/v1/: $baseUrl", baseUrl.endsWith("/api/v1/"))
    }

    @Test
    fun `stg swagger url is on the same host as the base url`() {
        val host = BuildConfig.BASE_URL.removePrefix("https://").substringBefore('/')
        assertTrue(BuildConfig.SWAGGER_URL.startsWith("https://$host/"))
    }
}
