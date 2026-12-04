package com.example.backend.dto.user;

import java.time.Instant;
import java.time.LocalDateTime;

import com.example.backend.security.UserRole;

public record UserResponseDto(
        Long id,
        String username,
        String email,
        UserRole role,
        Boolean enabled,
        LocalDateTime createdAt,
        Instant lastLoginAt
) {}