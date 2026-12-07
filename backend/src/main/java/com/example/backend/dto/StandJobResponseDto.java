package com.example.backend.dto;

import java.math.BigDecimal;
import java.time.OffsetDateTime;

import com.example.backend.entity.StandJobStatus;

public record StandJobResponseDto(
        Long id,
        Long calculationId,
        StandJobStatus status,
        OffsetDateTime createdAt,
        OffsetDateTime startedAt,
        OffsetDateTime finishedAt,
        String error,
        Long testId,
        VariantDto variant,
        LoadDto load
) {
    public record VariantDto(
            ModelDto model,
            GpuDto gpu,
            Integer gpuCount,
            PlatformDto platform,
            Integer tp,
            String weightsPrecision,
            String kvPrecision
    ) {}

    public record ModelDto(
            Long id,
            String name,
            String hfId
    ) {}

    public record GpuDto(
            Long id,
            String name
    ) {}

    public record PlatformDto(
            Long id,
            String name
    ) {}

    public record LoadDto(
            Integer inputTokens,
            Integer outputTokens,
            Integer concurrency,
            Double requestRate,
            CalculationRequestDto.LoadProfile profile,
            Integer contextTokens,
            Integer sessionsPerCopy,
            Integer totalSessions,
            BigDecimal targetTtftSeconds,
            BigDecimal targetTpotMs,
            BigDecimal targetRps,
            BigDecimal rpsReservePercent
    ) {}
}
