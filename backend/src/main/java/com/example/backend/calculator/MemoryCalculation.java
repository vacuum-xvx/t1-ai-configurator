package com.example.backend.calculator;

import java.math.BigDecimal;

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
        String message
) {}
