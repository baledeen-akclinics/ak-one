package com.akclinics.dialer.core.common

/**
 * Pure phone-number utility (harness Pass 0.1.2).
 *
 * * [normalize] turns Indian / international input into E.164 (`+91XXXXXXXXXX`).
 * * [last10Digits] gives the national-significant suffix used for fuzzy matching against Room, `CallLog.Calls`
 *   and OEM recording filenames.
 * * Masked CRM values (`98XXXXXX44`, `******3344`) are never normalized or matched (guardrails §11.3).
 */
object PhoneNormalizer {

    private const val INDIA_COUNTRY_CODE = "91"
    private const val NATIONAL_NUMBER_LENGTH = 10
    private const val TRUNK_PREFIX = '0'
    private const val INTERNATIONAL_PREFIX = "00"
    private const val PLUS = '+'
    private const val MIN_E164_DIGITS = 8
    private const val MAX_E164_DIGITS = 15

    private val MASK_CHARS = setOf('X', 'x', '*', '•')
    private val FORMATTING_CHARS = setOf('-', '(', ')', '.', '/')

    /** `true` when the CRM masked the value (missing `leads.view-phone`); such numbers are not dialable (G-03). */
    fun isMasked(raw: String): Boolean = raw.any { it in MASK_CHARS }

    /**
     * Returns the E.164 form, or `null` when [raw] is masked, empty, contains letters, or has an unrecognised length.
     *
     * Accepted inputs include `9811223344`, `09811223344`, `919811223344`, `+91 98112-23344`, `0091 9811223344`.
     */
    fun normalize(raw: String): String? {
        if (isMasked(raw)) return null
        val compact = raw.filterNot { it.isWhitespace() || it in FORMATTING_CHARS }
        if (compact.isEmpty()) return null

        val hasPlus = compact.first() == PLUS
        val digits = if (hasPlus) compact.drop(1) else compact
        if (digits.isEmpty() || !digits.all(Char::isDigit)) return null

        val e164Digits = when {
            hasPlus -> stripIndianTrunkAfterCountryCode(digits)
            digits.startsWith(INTERNATIONAL_PREFIX) -> stripIndianTrunkAfterCountryCode(digits.drop(INTERNATIONAL_PREFIX.length))
            digits.length == NATIONAL_NUMBER_LENGTH -> INDIA_COUNTRY_CODE + digits
            digits.length == NATIONAL_NUMBER_LENGTH + 1 && digits.first() == TRUNK_PREFIX ->
                INDIA_COUNTRY_CODE + digits.drop(1)
            digits.length == NATIONAL_NUMBER_LENGTH + INDIA_COUNTRY_CODE.length && digits.startsWith(INDIA_COUNTRY_CODE) ->
                digits
            else -> return null
        }
        return if (e164Digits.length in MIN_E164_DIGITS..MAX_E164_DIGITS) "$PLUS$e164Digits" else null
    }

    /**
     * Last 10 digits of [phone] for matching, or `null` when the value is masked or has fewer than 10 digits.
     */
    fun last10Digits(phone: String): String? {
        if (isMasked(phone)) return null
        val digits = phone.filter(Char::isDigit)
        return if (digits.length >= NATIONAL_NUMBER_LENGTH) digits.takeLast(NATIONAL_NUMBER_LENGTH) else null
    }

    /** `+91 0 98112 23344` → `919811223344`. */
    private fun stripIndianTrunkAfterCountryCode(digits: String): String {
        val withTrunk = INDIA_COUNTRY_CODE + TRUNK_PREFIX
        return if (digits.startsWith(withTrunk) && digits.length == withTrunk.length + NATIONAL_NUMBER_LENGTH) {
            INDIA_COUNTRY_CODE + digits.drop(withTrunk.length)
        } else {
            digits
        }
    }
}
