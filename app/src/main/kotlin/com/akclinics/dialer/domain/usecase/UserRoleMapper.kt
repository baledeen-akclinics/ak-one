package com.akclinics.dialer.domain.usecase

import com.akclinics.dialer.domain.model.AuthUser
import com.akclinics.dialer.domain.model.UserRole

/**
 * Derives the app role from `AuthUser` (harness Pass 0.2.3).
 *
 * The CRM's exact role catalogue is PENDING (gap G-02). Only the role names documented so far are mapped;
 * any other role falls back to the least-privileged [UserRole.AGENT] shell. `is_super_admin` ⇒ [UserRole.ADMIN].
 * When the catalogue is published, add its names to [KNOWN_ROLES].
 */
object UserRoleMapper {

    /** Normalised CRM role name → app role. Source: `README_Backend.md` §A1.1 examples. */
    private val KNOWN_ROLES: Map<String, UserRole> = mapOf(
        "telecaller" to UserRole.AGENT,
        "telecaller team lead" to UserRole.TEAM_LEADER,
    )

    /** When a user holds several roles, the most privileged one wins. */
    private val PRIVILEGE_ORDER: List<UserRole> = listOf(
        UserRole.ADMIN,
        UserRole.SUPERVISOR,
        UserRole.TEAM_LEADER,
        UserRole.QA,
        UserRole.AGENT,
    )

    fun map(user: AuthUser): UserRole {
        if (user.isSuperAdmin) return UserRole.ADMIN
        val mapped = user.roles.mapNotNull { KNOWN_ROLES[normalise(it)] }.toSet()
        return PRIVILEGE_ORDER.firstOrNull { it in mapped } ?: UserRole.AGENT
    }

    private fun normalise(role: String): String = role.trim().lowercase().replace(WHITESPACE, " ")

    private val WHITESPACE = Regex("\\s+")
}
