package com.example.backend.calculator;

import java.math.BigDecimal;

/** Result for one candidate GPU count. Values ending with Bytes are exact, unrounded byte values. */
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
