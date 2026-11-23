package com.example.backend.calculator;

import java.math.BigDecimal;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import org.junit.jupiter.api.Test;

class GpuMemoryCalculatorReferenceTest {

    private final GpuMemoryCalculator calculator = new GpuMemoryCalculator();

    private MemoryCalculationInput input(
            String weightsPrecision,
            String kvPrecision,
            int sessions,
            int maxCards,
            int kvHeads) {

        return new MemoryCalculationInput(
                new BigDecimal("70000000000"),
                80,
                64,
                kvHeads,
                128,
                128000,
                sessions,
                7000,
                1000,
                128000,
                weightsPrecision,
                kvPrecision,
                maxCards,
                80,
                "FP16;BF16;FP8;INT8",
                new BigDecimal("1.2"),
                new BigDecimal("0.9")
        );
    }

    private void assertDecimal(String expected, BigDecimal actual) {
        assertNotNull(actual);
        assertEquals(
                0,
                new BigDecimal(expected).compareTo(actual),
                () -> "Ожидалось " + expected + ", получено " + actual
        );
    }

    private void assertWithinTolerance(
            BigDecimal expected,
            BigDecimal actual,
            BigDecimal tolerancePercent) {

        assertNotNull(actual);

        BigDecimal difference = expected.subtract(actual).abs();
        BigDecimal allowedDifference = expected
                .abs()
                .multiply(tolerancePercent)
                .divide(new BigDecimal("100"));

        assertTrue(
                difference.compareTo(allowedDifference) <= 0,
                () -> "Ожидалось " + expected
                        + ", получено " + actual
                        + ", допустимое отклонение "
                        + tolerancePercent + "%"
        );
    }

    @Test
    void kvHeadsAreRaisedToTensorParallelSizeWhenNecessary() {
        var result = calculator.calculateForGpuCount(
                input("FP16", "FP16", 1, 8, 2),
                4
        );

        // H_kv_eff = max(2, 4) = 4.
        // 2 * 80 * 4 * 128 * 2 = 163840 байт на токен.
        assertDecimal("163840", result.kvBytesPerToken());
    }

    @Test
    void placementSelectsSmallestGpuCountThatFits() {
        var result = calculator.calculatePlacement(
                input("FP8", "FP8", 100, 8, 8)
        );

        assertTrue(result.fits());
        assertEquals(4, result.selectedGpuCount());

        assertEquals(
                List.of(1, 2, 4),
                result.attempts().stream()
                        .map(MemoryCalculation::gpuCount)
                        .toList()
        );
    }

    @Test
    void placementDoesNotTryMoreCardsThanPlatformHas() {
        var result = calculator.calculatePlacement(
                input("FP8", "FP16", 100, 4, 8)
        );

        assertFalse(result.fits());

        assertEquals(
                List.of(1, 2, 4),
                result.allowedGpuCounts()
        );

        assertEquals(4, result.selectedCalculation().gpuCount());
    }

    @Test
    void modelDoesNotFitEvenOnEightGpus() {
        MemoryCalculationInput largeModel =
                new MemoryCalculationInput(
                        new BigDecimal("200000000000"),
                        80,
                        64,
                        8,
                        128,
                        128000,
                        100,
                        7000,
                        1000,
                        128000,
                        "FP16",
                        "FP16",
                        8,
                        80,
                        "FP16;BF16;FP8",
                        new BigDecimal("1.2"),
                        new BigDecimal("0.9")
                );

        var result = calculator.calculatePlacement(largeModel);

        assertFalse(result.fits());
        assertNull(result.selectedGpuCount());
        assertNotNull(result.selectedCalculation());
        assertEquals(8, result.selectedCalculation().gpuCount());
        assertFalse(result.selectedCalculation().fits());

        assertDecimal(
                "166144000000",
                result.selectedCalculation().freeBytes().abs()
        );

        assertTrue(result.message().contains("Не хватает"));
    }

    @Test
    void rejectsUnsupportedWeightsPrecision() {
        MemoryCalculationInput invalid = new MemoryCalculationInput(
                new BigDecimal("70000000000"),
                80, 64, 8, 128,
                128000, 10, 7000, 1000, 128000,
                "FP8", "FP16",
                4, 80,
                "FP16;BF16",
                new BigDecimal("1.2"),
                new BigDecimal("0.9")
        );

        var exception = assertThrows(
                IllegalArgumentException.class,
                () -> calculator.calculatePlacement(invalid)
        );

        assertTrue(exception.getMessage().contains("точность весов"));
    }

    @Test
    void rejectsUnsupportedKvPrecision() {
        MemoryCalculationInput invalid = new MemoryCalculationInput(
                new BigDecimal("70000000000"),
                80, 64, 8, 128,
                128000, 10, 7000, 1000, 128000,
                "FP16", "FP8",
                4, 80,
                "FP16;BF16",
                new BigDecimal("1.2"),
                new BigDecimal("0.9")
        );

        var exception = assertThrows(
                IllegalArgumentException.class,
                () -> calculator.calculatePlacement(invalid)
        );

        assertTrue(exception.getMessage().contains("точность KV-кэша"));
    }

    @Test
    void rejectsFp4ForKvCache() {
        var exception = assertThrows(
                IllegalArgumentException.class,
                () -> calculator.calculatePlacement(
                        input("FP16", "FP4", 10, 8, 8)
                )
        );

        assertTrue(exception.getMessage().contains("FP4"));
    }

    @Test
    void rejectsInvalidContextAtInputCreation() {
        assertThrows(
                IllegalArgumentException.class,
                () -> new MemoryCalculationInput(
                        new BigDecimal("70000000000"),
                        80, 64, 8, 128,
                        128000,
                        10,
                        127001,
                        1000,
                        128000,
                        "FP16",
                        "FP16",
                        8,
                        80,
                        "FP16;FP8",
                        new BigDecimal("1.2"),
                        new BigDecimal("0.9")
                )
        );
    }
}