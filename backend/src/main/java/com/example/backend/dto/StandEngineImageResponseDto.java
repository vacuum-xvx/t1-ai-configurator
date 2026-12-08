package com.example.backend.dto;

import java.time.OffsetDateTime;

import com.example.backend.entity.StandEngineImageKind;

public record StandEngineImageResponseDto(
        Long id,
        Long registryId,
        String registryName,
        String registryDomain,
        String name,
        String tag,
        String fullImage,
        StandEngineImageKind kind,
        String arch,
        String summary,
        OffsetDateTime createdAt
) {
}
