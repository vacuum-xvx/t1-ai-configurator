package com.example.backend.calculator;

import java.math.BigDecimal;

/**
 * Размещение одной копии модели. gpuCount – все карты копии; pipelineStages – на скольких серверах она лежит.
 * Карт в каждом сервере (TP) – gpuCount / pipelineStages: так копия и запускается в vLLM
 * (--tensor-parallel-size = TP, --pipeline-parallel-size = pipelineStages).
 */
public record MemoryCalculation(
        int gpuCount,
        boolean divisible,
        String divisionError,
        BigDecimal weightBytes,
        BigDecimal kvBytesPerToken,
        BigDecimal totalKvBytes,
        BigDecimal requiredBytes,
        BigDecimal availableBytes,
        BigDecimal freeBytes,
        boolean fits,
        String message,
        int pipelineStages
) {
    public MemoryCalculation(int gpuCount, boolean divisible, String divisionError, BigDecimal weightBytes,
            BigDecimal kvBytesPerToken, BigDecimal totalKvBytes, BigDecimal requiredBytes, BigDecimal availableBytes,
            BigDecimal freeBytes, boolean fits, String message) {
        this(gpuCount, divisible, divisionError, weightBytes, kvBytesPerToken, totalKvBytes, requiredBytes,
                availableBytes, freeBytes, fits, message, 1);
    }

    /** Карт в одном сервере копии – это TP при запуске. */
    public int tensorParallel() {
        return gpuCount / Math.max(1, pipelineStages);
    }
}
