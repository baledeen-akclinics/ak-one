package com.akclinics.dialer.core.security

import javax.inject.Inject
import javax.inject.Singleton
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.asSharedFlow

sealed interface SessionEvent {
    /** The refresh token was rejected; the session is already cleared. Navigate to Login (Pass 0.2). */
    data object AuthExpired : SessionEvent
}

/** App-wide bus for session events raised outside the UI (e.g. by `TokenAuthenticator`). */
@Singleton
class SessionEvents @Inject constructor() {

    private val events = MutableSharedFlow<SessionEvent>(extraBufferCapacity = BUFFER_CAPACITY)

    val flow: SharedFlow<SessionEvent> = events.asSharedFlow()

    fun emit(event: SessionEvent) {
        events.tryEmit(event)
    }

    private companion object {
        const val BUFFER_CAPACITY = 8
    }
}
