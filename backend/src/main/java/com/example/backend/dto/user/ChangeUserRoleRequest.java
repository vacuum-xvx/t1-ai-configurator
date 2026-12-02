package com.example.backend.dto.user;

import com.example.backend.security.UserRole;

import jakarta.validation.constraints.NotNull;

public record ChangeUserRoleRequest(
        @NotNull UserRole role
) {}