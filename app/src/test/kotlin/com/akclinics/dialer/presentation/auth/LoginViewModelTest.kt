package com.akclinics.dialer.presentation.auth

import androidx.lifecycle.SavedStateHandle
import com.akclinics.dialer.domain.model.DomainError
import com.akclinics.dialer.domain.model.DomainResult
import com.akclinics.dialer.domain.usecase.ValidateLoginInputUseCase
import com.akclinics.dialer.testutil.FakeAuthRepository
import com.akclinics.dialer.testutil.MainDispatcherRule
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test

class LoginViewModelTest {

    @get:Rule
    val mainDispatcherRule = MainDispatcherRule()

    private val repository = FakeAuthRepository()
    private val savedState = SavedStateHandle()
    private val viewModel = LoginViewModel(repository, ValidateLoginInputUseCase(), savedState)

    private fun fillValid() {
        viewModel.onEmailChange("priya@akclinics.com")
        viewModel.onPasswordChange("secret")
    }

    @Test
    fun invalidInput_showsFieldErrors_withoutCallingServer() {
        viewModel.onEmailChange("priya@")
        viewModel.onSubmit()

        val state = viewModel.uiState.value
        assertEquals(LoginFieldError.InvalidEmail, state.emailError)
        assertEquals(LoginFieldError.Required, state.passwordError)
        assertTrue(repository.loginCalls.isEmpty())
    }

    @Test
    fun editingAField_clearsItsError() {
        viewModel.onSubmit()
        viewModel.onEmailChange("p")
        assertNull(viewModel.uiState.value.emailError)
    }

    @Test
    fun submit_showsLoading_ignoresDoubleTap_thenClearsPasswordOnSuccess() = runTest {
        fillValid()
        viewModel.onSubmit()
        viewModel.onSubmit()
        assertTrue(viewModel.uiState.value.isLoading)
        assertEquals(1, repository.loginCalls.size)

        repository.loginResult.complete(DomainResult.Success(FakeAuthRepository.user()))

        val state = viewModel.uiState.value
        assertFalse(state.isLoading)
        assertEquals("", state.password)
        assertNull(state.formError)
    }

    @Test
    fun serverErrors_mapToFriendlyMessages() = runTest {
        val cases = mapOf(
            DomainError.Unauthorized to LoginFormError.InvalidCredentials,
            DomainError.RateLimited("Too Many Attempts.") to LoginFormError.TooManyAttempts,
            DomainError.AccountInactive to LoginFormError.AccountInactive,
            DomainError.NetworkUnavailable to LoginFormError.Offline,
            DomainError.ServerError(500, "Invalid key supplied") to LoginFormError.ServerUnavailable,
            DomainError.ServerError(503, "") to LoginFormError.ServerUnavailable,
            DomainError.Forbidden("Your account cannot use the dialer.") to LoginFormError.Server("Your account cannot use the dialer."),
            DomainError.Forbidden("HTTP 403") to LoginFormError.Unexpected,
        )
        fillValid()
        cases.forEach { (error, expected) ->
            repository.loginResult = CompletableDeferred(DomainResult.Failure(error))
            viewModel.onSubmit()
            assertEquals(error.toString(), expected, viewModel.uiState.value.formError)
            assertFalse(viewModel.uiState.value.isLoading)
        }
    }

    @Test
    fun validationError_isShownOnTheMatchingField() = runTest {
        fillValid()
        repository.loginResult.complete(
            DomainResult.Failure(
                DomainError.ValidationError(
                    message = "Invalid",
                    fieldErrors = mapOf("email" to listOf("The email field must be a valid email address.")),
                    messages = emptyList(),
                ),
            ),
        )
        viewModel.onSubmit()

        val state = viewModel.uiState.value
        assertEquals(LoginFieldError.Server("The email field must be a valid email address."), state.emailError)
        assertNull(state.formError)
    }

    @Test
    fun email_survivesProcessDeath_butPasswordIsNeverSaved() {
        fillValid()
        assertEquals("priya@akclinics.com", savedState.get<String>("login_email"))
        assertTrue(savedState.keys().none { savedState.get<Any>(it) == "secret" })

        val restored = LoginViewModel(repository, ValidateLoginInputUseCase(), savedState)
        assertEquals("priya@akclinics.com", restored.uiState.value.email)
        assertEquals("", restored.uiState.value.password)
    }
}
