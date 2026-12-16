package com.akclinics.dialer.data.repository

import com.akclinics.dialer.core.security.SessionUser
import com.akclinics.dialer.data.remote.dto.AuthUserDto
import com.akclinics.dialer.domain.model.AuthUser

internal fun AuthUserDto.toSessionUser(): SessionUser = SessionUser(
    id = id,
    name = name,
    email = email,
    isSuperAdmin = isSuperAdmin,
    isActive = isActive,
    roles = roles,
    permissions = permissions,
)

internal fun SessionUser.toDomain(): AuthUser = AuthUser(
    id = id,
    name = name,
    email = email,
    isSuperAdmin = isSuperAdmin,
    isActive = isActive,
    roles = roles,
    permissions = permissions,
)
