package com.example.backend.dto;

import java.util.List;

public record GpuComparisonResult(
        String modelName,
        int totalGpuCandidates,
        int suitableGpuCandidates,
        List<MemoryCalculationResult> results
) {
}
