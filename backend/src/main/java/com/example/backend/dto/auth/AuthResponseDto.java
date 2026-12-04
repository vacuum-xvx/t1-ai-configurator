package com.example.backend.dto.auth;

import java.time.Instant;

public record AuthResponseDto(
        String username,
        String role,
        String email,
        Instant lastLoginAt
) {}