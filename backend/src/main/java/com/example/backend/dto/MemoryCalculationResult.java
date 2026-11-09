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

        List<GpuPlacementAttemptDto> attempts
) {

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