package com.example.backend.dto.user;

import java.time.LocalDateTime;

import com.example.backend.security.UserRole;

public record UserResponseDto(
        Long id,
        String username,
        UserRole role,
        Boolean enabled,
        LocalDateTime createdAt
) {}