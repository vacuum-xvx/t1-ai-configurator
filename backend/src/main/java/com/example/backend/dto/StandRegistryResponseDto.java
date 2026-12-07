package com.example.backend.dto;

import java.time.OffsetDateTime;

public record StandRegistryResponseDto(
        Long id,
        String name,
        String domain,
        String username,
        boolean hasPassword,
        OffsetDateTime createdAt
) {
}
