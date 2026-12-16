package com.akclinics.dialer.domain.usecase

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ValidateLoginInputUseCaseTest {

    private val validate = ValidateLoginInputUseCase()

    @Test
    fun validInput_passes_andIgnoresSurroundingSpaces() {
        assertTrue(validate(" agent@akclinics.com ", "secret").isValid)
    }

    @Test
    fun blankFields_areRequired() {
        val result = validate("  ", "   ")
        assertEquals(EmailInputError.REQUIRED, result.emailError)
        assertEquals(PasswordInputError.REQUIRED, result.passwordError)
    }

    @Test
    fun malformedEmails_areRejected() {
        listOf("agent", "agent@", "agent@akclinics", "@akclinics.com", "a b@akclinics.com").forEach { email ->
            assertEquals(email, EmailInputError.INVALID_FORMAT, validate(email, "secret").emailError)
        }
    }

    @Test
    fun passwordIsNotTrimmedOrFormatChecked() {
        assertNull(validate("agent@akclinics.com", " x ").passwordError)
    }
}
