package com.akclinics.dialer.domain.usecase

import com.akclinics.dialer.domain.model.AuthUser
import com.akclinics.dialer.domain.model.UserRole
import org.junit.Assert.assertEquals
import org.junit.Test

class UserRoleMapperTest {

    private fun user(roles: List<String>, isSuperAdmin: Boolean = false) = AuthUser(
        id = 1,
        name = "Test",
        email = "t@akclinics.com",
        isSuperAdmin = isSuperAdmin,
        isActive = true,
        roles = roles,
        permissions = emptyList(),
    )

    @Test
    fun superAdmin_isAdmin_whateverTheRoles() {
        assertEquals(UserRole.ADMIN, UserRoleMapper.map(user(listOf("Telecaller"), isSuperAdmin = true)))
    }

    @Test
    fun telecaller_isAgent() {
        assertEquals(UserRole.AGENT, UserRoleMapper.map(user(listOf("Telecaller"))))
    }

    @Test
    fun telecallerTeamLead_isTeamLeader_caseAndSpacingInsensitive() {
        assertEquals(UserRole.TEAM_LEADER, UserRoleMapper.map(user(listOf("  telecaller   TEAM lead "))))
    }

    @Test
    fun mostPrivilegedKnownRole_wins() {
        assertEquals(UserRole.TEAM_LEADER, UserRoleMapper.map(user(listOf("Telecaller", "Telecaller Team Lead"))))
    }

    @Test
    fun unknownOrMissingRoles_fallBackToAgent() {
        assertEquals(UserRole.AGENT, UserRoleMapper.map(user(listOf("Doctor", "Marketing"))))
        assertEquals(UserRole.AGENT, UserRoleMapper.map(user(emptyList())))
    }
}
