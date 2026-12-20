package com.example.backend.dto;

import java.math.BigDecimal;
import java.time.OffsetDateTime;

import com.example.backend.entity.StandBenchTool;
import com.example.backend.entity.StandExecutorType;
import com.example.backend.entity.StandJobStatus;
import com.example.backend.entity.TestSourceType;

public record StandJobResponseDto(
        Long id,
        Long calculationId,
        StandJobStatus status,
        StandExecutorType assignedExecutor,
        String progressStage,
        Integer progressPct,
        String routingReason,
        Double networkRttMs,
        OffsetDateTime createdAt,
        OffsetDateTime assignedAt,
        OffsetDateTime startedAt,
        OffsetDateTime finishedAt,
        String error,
        Long testId,
        StandRefDto stand,
        StandRefDto targetStand,
        TestSourceType sourceType,
        VariantDto variant,
        LoadDto load,
        ClusterPlan clusterPlan,
        StandBenchTool benchTool
) {
    public StandJobResponseDto(
            Long id,
            Long calculationId,
            StandJobStatus status,
            OffsetDateTime createdAt,
            OffsetDateTime startedAt,
            OffsetDateTime finishedAt,
            String error,
            Long testId,
            StandRefDto stand,
            StandRefDto targetStand,
            TestSourceType sourceType,
            VariantDto variant,
            LoadDto load
    ) {
        this(
                id, calculationId, status, null, null, null, null, null,
                createdAt, null, startedAt, finishedAt, error, testId,
                stand, targetStand, sourceType, variant, load, null, null
        );
    }

    public record StandRefDto(
            Long id,
            String name
    ) {}
    public record VariantDto(
            ModelDto model,
            GpuDto gpu,
            Integer gpuCount,
            PlatformDto platform,
            Integer tp,
            String weightsPrecision,
            String kvPrecision,
            /** Выгрузка весов в ОЗУ, ГБ на карту; null – без выгрузки. */
            Double cpuOffloadGb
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
