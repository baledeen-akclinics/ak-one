package com.akclinics.dialer.domain.model

/** Signed-in CRM user (`AuthUser`, `CRM_API_v1.md` §3.1). */
data class AuthUser(
    val id: Long,
    val name: String,
    val email: String,
    val isSuperAdmin: Boolean,
    val isActive: Boolean,
    val roles: List<String>,
    val permissions: List<String>,
)

/** App role that decides the navigation shell (harness Pass 0.2.3). */
enum class UserRole { AGENT, TEAM_LEADER, SUPERVISOR, QA, ADMIN }
