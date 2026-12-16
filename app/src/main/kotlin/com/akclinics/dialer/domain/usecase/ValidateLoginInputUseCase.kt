package com.akclinics.dialer.domain.usecase

import javax.inject.Inject

enum class EmailInputError { REQUIRED, INVALID_FORMAT }

enum class PasswordInputError { REQUIRED }

data class LoginInputValidation(
    val emailError: EmailInputError?,
    val passwordError: PasswordInputError?,
) {
    val isValid: Boolean get() = emailError == null && passwordError == null
}

/** Client-side login checks (harness Pass 0.2.1): email format and a non-blank password. */
class ValidateLoginInputUseCase @Inject constructor() {

    operator fun invoke(email: String, password: String): LoginInputValidation = LoginInputValidation(
        emailError = when {
            email.isBlank() -> EmailInputError.REQUIRED
            !EMAIL_PATTERN.matches(email.trim()) -> EmailInputError.INVALID_FORMAT
            else -> null
        },
        passwordError = if (password.isBlank()) PasswordInputError.REQUIRED else null,
    )

    private companion object {
        /** Pragmatic address check; the server remains the authority (422). */
        val EMAIL_PATTERN = Regex("^[A-Za-z0-9._%+'-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}$")
    }
}
