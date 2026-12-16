package com.akclinics.dialer.presentation.auth

import androidx.compose.runtime.Immutable
import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.akclinics.dialer.domain.model.DomainError
import com.akclinics.dialer.domain.model.DomainResult
import com.akclinics.dialer.domain.repository.AuthRepository
import com.akclinics.dialer.domain.usecase.EmailInputError
import com.akclinics.dialer.domain.usecase.PasswordInputError
import com.akclinics.dialer.domain.usecase.ValidateLoginInputUseCase
import dagger.hilt.android.lifecycle.HiltViewModel
import javax.inject.Inject
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

@Immutable
sealed interface LoginFieldError {
    data object Required : LoginFieldError
    data object InvalidEmail : LoginFieldError
    data class Server(val message: String) : LoginFieldError
}

@Immutable
sealed interface LoginFormError {
    data object InvalidCredentials : LoginFormError
    data object TooManyAttempts : LoginFormError
    data object AccountInactive : LoginFormError
    data object Offline : LoginFormError
    /** A 4xx the server explained in words meant for users (e.g. 403). */
    data class Server(val message: String) : LoginFormError

    /** 5xx: the server failed. Its text is internal (e.g. "Invalid key supplied") and is never shown. */
    data object ServerUnavailable : LoginFormError
    data object Unexpected : LoginFormError
}

@Immutable
data class LoginUiState(
    val email: String = "",
    val password: String = "",
    val isPasswordVisible: Boolean = false,
    val isLoading: Boolean = false,
    val emailError: LoginFieldError? = null,
    val passwordError: LoginFieldError? = null,
    val formError: LoginFormError? = null,
)

/**
 * Login (harness Pass 0.2.1). On success the session is stored and `AppViewModel` routes onward, so this screen
 * never navigates itself. The password is never written to `SavedStateHandle`.
 */
@HiltViewModel
class LoginViewModel @Inject constructor(
    private val authRepository: AuthRepository,
    private val validateLoginInput: ValidateLoginInputUseCase,
    private val savedStateHandle: SavedStateHandle,
) : ViewModel() {

    private val state = MutableStateFlow(LoginUiState(email = savedStateHandle[KEY_EMAIL] ?: ""))
    val uiState: StateFlow<LoginUiState> = state.asStateFlow()

    fun onEmailChange(email: String) {
        savedStateHandle[KEY_EMAIL] = email
        state.update { it.copy(email = email, emailError = null, formError = null) }
    }

    fun onPasswordChange(password: String) {
        state.update { it.copy(password = password, passwordError = null, formError = null) }
    }

    fun onTogglePasswordVisibility() {
        state.update { it.copy(isPasswordVisible = !it.isPasswordVisible) }
    }

    fun onSubmit() {
        val current = state.value
        if (current.isLoading) return
        val validation = validateLoginInput(current.email, current.password)
        if (!validation.isValid) {
            state.update {
                it.copy(
                    emailError = validation.emailError?.toFieldError(),
                    passwordError = validation.passwordError?.toFieldError(),
                    formError = null,
                )
            }
            return
        }
        state.update { it.copy(isLoading = true, formError = null) }
        viewModelScope.launch {
            when (val result = authRepository.login(current.email, current.password)) {
                is DomainResult.Success -> state.update { it.copy(isLoading = false, password = "") }
                is DomainResult.Failure -> state.update { it.withError(result.error) }
            }
        }
    }

    private fun LoginUiState.withError(error: DomainError): LoginUiState = when (error) {
        DomainError.Unauthorized -> copy(isLoading = false, formError = LoginFormError.InvalidCredentials)
        DomainError.AccountInactive -> copy(isLoading = false, formError = LoginFormError.AccountInactive)
        DomainError.NetworkUnavailable -> copy(isLoading = false, formError = LoginFormError.Offline)
        is DomainError.RateLimited -> copy(isLoading = false, formError = LoginFormError.TooManyAttempts)
        is DomainError.ValidationError -> {
            val emailMessage = error.fieldErrors[FIELD_EMAIL]?.firstOrNull()
            val passwordMessage = error.fieldErrors[FIELD_PASSWORD]?.firstOrNull()
            copy(
                isLoading = false,
                emailError = emailMessage?.let(LoginFieldError::Server),
                passwordError = passwordMessage?.let(LoginFieldError::Server),
                formError = if (emailMessage == null && passwordMessage == null) {
                    serverMessageOrUnexpected(error.message)
                } else {
                    null
                },
            )
        }
        is DomainError.Forbidden -> copy(isLoading = false, formError = serverMessageOrUnexpected(error.message))
        is DomainError.NotFound -> copy(isLoading = false, formError = serverMessageOrUnexpected(error.message))
        is DomainError.ServerError -> copy(
            isLoading = false,
            formError = if (error.code >= HTTP_SERVER_ERROR) {
                LoginFormError.ServerUnavailable
            } else {
                serverMessageOrUnexpected(error.message)
            },
        )
        is DomainError.Unknown -> copy(isLoading = false, formError = LoginFormError.Unexpected)
    }

    private fun serverMessageOrUnexpected(message: String): LoginFormError =
        if (message.isBlank() || message.startsWith(HTTP_PREFIX)) LoginFormError.Unexpected else LoginFormError.Server(message)

    private fun EmailInputError.toFieldError(): LoginFieldError = when (this) {
        EmailInputError.REQUIRED -> LoginFieldError.Required
        EmailInputError.INVALID_FORMAT -> LoginFieldError.InvalidEmail
    }

    private fun PasswordInputError.toFieldError(): LoginFieldError = when (this) {
        PasswordInputError.REQUIRED -> LoginFieldError.Required
    }

    private companion object {
        const val KEY_EMAIL = "login_email"
        const val FIELD_EMAIL = "email"
        const val FIELD_PASSWORD = "password"
        const val HTTP_SERVER_ERROR = 500
        const val HTTP_PREFIX = "HTTP "
    }
}
