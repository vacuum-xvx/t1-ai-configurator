package com.example.backend.calculator;

import org.junit.jupiter.api.Test;

import java.math.BigDecimal;

import static org.junit.jupiter.api.Assertions.*;

class GpuMemoryCalculatorTest {
    private final GpuMemoryCalculator calculator = new GpuMemoryCalculator();

    private MemoryCalculationInput input(int sessions, String weights, String kv, int maxCards,
                                         int attentionHeads, int kvHeads) {
        return new MemoryCalculationInput(
                new BigDecimal("70000000000"), 80, attentionHeads, kvHeads, 128,
                128000, sessions, 7000, 1000, 128000, weights, kv, maxCards, 80,
                "FP16;BF16;FP8;INT8", new BigDecimal("1.2"), new BigDecimal("0.92"));
    }

    @Test
    void referenceA_fp16FitsOnEightH100() {
        var result = calculator.calculateForGpuCount(input(100, "FP16", "FP16", 8, 64, 8), 8);
        assertTrue(result.fits());
        assertEquals(new BigDecimal("168000000000.0"), result.weightBytes());
        assertEquals(new BigDecimal("327680"), result.kvBytesPerToken());
        assertEquals(new BigDecimal("262144000000"), result.totalKvBytes());
        assertEquals(new BigDecimal("430144000000.0"), result.requiredBytes());
        assertEquals(new BigDecimal("588800000000.00"), result.availableBytes());
    }

    @Test
    void referenceB_fp8FitsOnFourH100() {
        var result = calculator.calculateForGpuCount(input(100, "FP8", "FP8", 4, 64, 8), 4);
        assertTrue(result.fits());
        assertEquals(new BigDecimal("84000000000.0"), result.weightBytes());
        assertEquals(new BigDecimal("163840"), result.kvBytesPerToken());
        assertEquals(new BigDecimal("215072000000.0"), result.requiredBytes());
    }

    @Test
    void referenceV_doesNotFitOnFourH100AndReturnsShortage() {
        var result = calculator.calculateForGpuCount(input(100, "FP8", "FP16", 4, 64, 8), 4);
        assertFalse(result.fits());
        assertEquals(new BigDecimal("346144000000.0"), result.requiredBytes());
        assertEquals(new BigDecimal("294400000000.00"), result.availableBytes());
        assertEquals(new BigDecimal("-51744000000.00"), result.freeBytes());
    }

    @Test
    void variantV_withEightySessionsFitsButHasLessThanOneGbFree() {
        var result = calculator.calculateForGpuCount(input(80, "FP8", "FP16", 4, 64, 8), 4);
        assertTrue(result.fits());
        assertEquals(new BigDecimal("684800000.00"), result.freeBytes());
        assertTrue(result.freeBytes().compareTo(new BigDecimal("1000000000")) < 0);
    }

    @Test
    void qwen28AttentionHeadsCannotBeSplitAcrossEightButCanAcrossFour() {
        var input = input(1, "FP16", "FP16", 8, 28, 4);
        var eight = calculator.calculateForGpuCount(input, 8);
        var four = calculator.calculateForGpuCount(input, 4);
        assertFalse(eight.divisible());
        assertTrue(four.divisible());
    }

    @Test
    void rejectsRequestLongerThanContext() {
        assertThrows(IllegalArgumentException.class, () -> new MemoryCalculationInput(
                new BigDecimal("70000000000"), 80, 64, 8, 128, 128000,
                100, 127001, 1000, 128000, "FP16", "FP16", 8, 80,
                "FP16;FP8", new BigDecimal("1.2"), new BigDecimal("0.92")));
    }

    @Test
    void rejectsUnsupportedGpuPrecision() {
        MemoryCalculationInput unsupported = new MemoryCalculationInput(
                new BigDecimal("70000000000"), 80, 64, 8, 128, 128000,
                100, 7000, 1000, 128000, "FP8", "FP16", 4, 80,
                "FP16;BF16", new BigDecimal("1.2"), new BigDecimal("0.92"));
        assertThrows(IllegalArgumentException.class,
                () -> calculator.calculateForGpuCount(unsupported, 4));
    }
}
