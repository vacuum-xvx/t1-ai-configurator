package com.example.backend.dto;

import java.math.BigDecimal;
import java.util.List;

public record MemoryCalculationResult(
        String modelName,
        String gpuName,

        boolean fits,
        Integer selectedGpuCount,
        String placementVerdict,
        String message,

        BigDecimal weightsGb,
        BigDecimal kvBytesPerToken,
        BigDecimal kvCacheGb,
        BigDecimal requiredMemoryGb,
        BigDecimal availableMemoryGb,
        BigDecimal freeMemoryGb,
        BigDecimal missingMemoryGb,

        BigDecimal tpotMs,
        String tpotStatus,
        BigDecimal ttftSeconds,
        String ttftStatus,
        BigDecimal outputTokensPerSecond,
        String speedStatus,

        BigDecimal serverPowerKw,
        BigDecimal rackLimitKw,
        String rackPowerStatus,

        List<GpuPlacementAttemptDto> attempts,

        /** На скольких серверах лежит одна копия (PP); 1 – копия в одном сервере. */
        Integer pipelineStages
) {

    public MemoryCalculationResult(String modelName, String gpuName, boolean fits, Integer selectedGpuCount,
            String placementVerdict, String message, BigDecimal weightsGb, BigDecimal kvBytesPerToken,
            BigDecimal kvCacheGb, BigDecimal requiredMemoryGb, BigDecimal availableMemoryGb, BigDecimal freeMemoryGb,
            BigDecimal missingMemoryGb, BigDecimal tpotMs, String tpotStatus, BigDecimal ttftSeconds,
            String ttftStatus, BigDecimal outputTokensPerSecond, String speedStatus, BigDecimal serverPowerKw,
            BigDecimal rackLimitKw, String rackPowerStatus, List<GpuPlacementAttemptDto> attempts) {
        this(modelName, gpuName, fits, selectedGpuCount, placementVerdict, message, weightsGb, kvBytesPerToken,
                kvCacheGb, requiredMemoryGb, availableMemoryGb, freeMemoryGb, missingMemoryGb, tpotMs, tpotStatus,
                ttftSeconds, ttftStatus, outputTokensPerSecond, speedStatus, serverPowerKw, rackLimitKw,
                rackPowerStatus, attempts, 1);
    }

    /** Серверов на копию, не меньше 1. Статический – чтобы работал и на заглушках в тестах. */
    public static int stagesOf(MemoryCalculationResult result) {
        Integer stages = result.pipelineStages();
        return stages == null || stages < 1 ? 1 : stages;
    }

    /** Карт в одном сервере копии – TP при запуске. */
    public static Integer tensorParallelOf(MemoryCalculationResult result) {
        Integer cards = result.selectedGpuCount();
        return cards == null ? null : cards / stagesOf(result);
    }

    public record GpuPlacementAttemptDto(
            int gpuCount,
            boolean divisible,
            String divisionError,
            boolean fits,
            BigDecimal requiredMemoryGb,
            BigDecimal availableMemoryGb,
            BigDecimal missingMemoryGb,
            String message
    ) {}
}