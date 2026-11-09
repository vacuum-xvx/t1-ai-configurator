package com.example.backend.dto;

import java.math.BigDecimal;
import java.util.List;

public record MemoryCalculationResult(
        String modelName,
        String gpuName,
        boolean fits,
        Integer selectedGpuCount,
        String message,
        BigDecimal weightsGb,
        BigDecimal kvBytesPerToken,
        BigDecimal kvCacheGb,
        BigDecimal requiredMemoryGb,
        BigDecimal availableMemoryGb,
        BigDecimal freeMemoryGb,
        BigDecimal missingMemoryGb,
        List<GpuPlacementAttemptDto> attempts
) {
    public record GpuPlacementAttemptDto(
            int gpuCount,
            boolean divisible,
            String divisionError,
            boolean fits,
            BigDecimal weightsGb,
            BigDecimal kvBytesPerToken,
            BigDecimal kvCacheGb,
            BigDecimal requiredMemoryGb,
            BigDecimal availableMemoryGb,
            BigDecimal freeMemoryGb,
            BigDecimal missingMemoryGb,
            String message
    ) {}
}
