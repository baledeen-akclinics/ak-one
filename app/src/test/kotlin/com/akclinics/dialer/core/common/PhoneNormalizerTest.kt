package com.akclinics.dialer.core.common

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class PhoneNormalizerTest {

    private val expected = "+919811223344"

    @Test
    fun normalize_tenDigitNumber_addsIndiaCountryCode() {
        assertEquals(expected, PhoneNormalizer.normalize("9811223344"))
    }

    @Test
    fun normalize_leadingTrunkZero_isReplacedByCountryCode() {
        assertEquals(expected, PhoneNormalizer.normalize("09811223344"))
    }

    @Test
    fun normalize_countryCodeWithoutPlus_isAccepted() {
        assertEquals(expected, PhoneNormalizer.normalize("919811223344"))
    }

    @Test
    fun normalize_e164Input_isUnchanged() {
        assertEquals(expected, PhoneNormalizer.normalize("+919811223344"))
    }

    @Test
    fun normalize_spacesHyphensAndBrackets_areStripped() {
        assertEquals(expected, PhoneNormalizer.normalize("+91 98112-23344"))
        assertEquals(expected, PhoneNormalizer.normalize("(981) 122-3344"))
        assertEquals(expected, PhoneNormalizer.normalize(" 98112 23344 "))
        assertEquals(expected, PhoneNormalizer.normalize("098-1122-3344"))
    }

    @Test
    fun normalize_internationalDoubleZeroPrefix_becomesPlus() {
        assertEquals(expected, PhoneNormalizer.normalize("0091 9811223344"))
        assertEquals("+447911123456", PhoneNormalizer.normalize("00447911123456"))
    }

    @Test
    fun normalize_trunkZeroAfterIndiaCountryCode_isDropped() {
        assertEquals(expected, PhoneNormalizer.normalize("+91 0 98112 23344"))
    }

    @Test
    fun normalize_internationalNumberWithPlus_isKept() {
        assertEquals("+447911123456", PhoneNormalizer.normalize("+44 7911 123456"))
    }

    @Test
    fun normalize_landlineWithStdCode_isNormalized() {
        assertEquals("+911123456789", PhoneNormalizer.normalize("011 2345 6789"))
    }

    @Test
    fun normalize_invalidInput_returnsNull() {
        assertNull(PhoneNormalizer.normalize(""))
        assertNull(PhoneNormalizer.normalize("   "))
        assertNull(PhoneNormalizer.normalize("abc9811223344"))
        assertNull(PhoneNormalizer.normalize("12345"))
        assertNull(PhoneNormalizer.normalize("+"))
        assertNull(PhoneNormalizer.normalize("+1234567890123456"))
    }

    @Test
    fun normalize_maskedNumber_returnsNull() {
        assertNull(PhoneNormalizer.normalize("98XXXXXX44"))
        assertNull(PhoneNormalizer.normalize("******3344"))
    }

    @Test
    fun isMasked_detectsCrmMaskCharacters() {
        assertTrue(PhoneNormalizer.isMasked("98XXXXXX44"))
        assertTrue(PhoneNormalizer.isMasked("98xxxxxx44"))
        assertTrue(PhoneNormalizer.isMasked("******3344"))
        assertFalse(PhoneNormalizer.isMasked("+91 98112-23344"))
    }

    @Test
    fun last10Digits_matchesAllIndianFormatsIdentically() {
        val inputs = listOf("+919811223344", "09811223344", "9811223344", "91 98112 23344", "0091-98112-23344")
        inputs.forEach { assertEquals("9811223344", PhoneNormalizer.last10Digits(it)) }
    }

    @Test
    fun last10Digits_returnsNullWhenMaskedOrTooShort() {
        assertNull(PhoneNormalizer.last10Digits("98XXXXXX44"))
        assertNull(PhoneNormalizer.last10Digits("123456789"))
    }
}
