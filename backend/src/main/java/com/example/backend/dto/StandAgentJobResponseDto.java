package com.example.backend.dto;

import java.time.OffsetDateTime;

public record StandAgentJobResponseDto(
        Long id,
        OffsetDateTime createdAt,
        OffsetDateTime startedAt,
        StandJobResponseDto.VariantDto variant,
        StandJobResponseDto.LoadDto load
) {
}