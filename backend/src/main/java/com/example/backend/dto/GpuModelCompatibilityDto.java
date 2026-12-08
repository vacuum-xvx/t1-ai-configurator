package com.example.backend.dto;

import java.math.BigDecimal;
import java.util.List;

public record GpuModelCompatibilityDto(
        Long modelId,
        String modelName,
        boolean compatible,
        String verdict,
        Integer selectedGpuCount,
        BigDecimal requiredMemoryGb,
        BigDecimal availableMemoryGb,
        BigDecimal missingMemoryGb,
        BigDecimal weightsGb,
        BigDecimal kvCacheGb,
        BigDecimal ttftMs,
        BigDecimal tpotMs,
        String performanceStatus,
        String performanceNote,
        String reasonCode,
        String reason,
        List<MemoryCalculationResult.GpuPlacementAttemptDto> attempts
) {
}
