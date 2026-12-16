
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

class GpuMemoryCalculatorTest {

    private final GpuMemoryCalculator calculator = new GpuMemoryCalculator();

    @Test
    void catalogChecksLargerTpEvenWhenTwoCardsFit() {
        var request = input(1, "INT8", "FP16", 8, 30, 2);
        var result = calculator.calculateCatalogPlacement(request);
        assertEquals(2, result.selectedGpuCount());
        assertEquals(List.of(false, true, false, false),
                result.attempts().stream().map(a -> a.fits()).toList());
        assertEquals(List.of(1, 2), result.allowedGpuCounts());
        assertEquals(2, calculator.calculatePlacement(request).attempts().size());
    }

    @Test
    void noFitWithReserveButTightFitIsExplained() {
        // Как Qwen 27B в BF16 на одной карте 64 ГБ: 27 × 2 × 1,2 = 64,8 ГБ > 57,6 ГБ, а без запаса 54 ГБ
        MemoryCalculationInput qwenOnOneCard = new MemoryCalculationInput(
                new BigDecimal("27000000000"), 64, 40, 8, 128, 32768,
                1, 1024, 256, 4096, "BF16", "BF16",
                1, 64, "FP16;BF16", new BigDecimal("1.2"), new BigDecimal("0.9"));

        GpuMemoryCalculator.PlacementCalculation placement = calculator.calculatePlacement(qwenOnOneCard);

        org.junit.jupiter.api.Assertions.assertFalse(placement.fits());
        org.junit.jupiter.api.Assertions.assertTrue(
                placement.message().contains("впритык, как грузит движок, модель помещается на 1 GPU"),
                placement.message());
    }

    private MemoryCalculationInput input(
            int sessions,
            String weights,
            String kv,
            int maxCards,
            int attentionHeads,
            int kvHeads) {

        return input(
                sessions,
                weights,
                kv,
                maxCards,
                attentionHeads,
                kvHeads,
                1000
        );
    }


    private MemoryCalculationInput input(
            int sessions,
            String weights,
            String kv,
            int maxCards,
            int attentionHeads,
            int kvHeads,
            int outputTokens) {

        return new MemoryCalculationInput(
                new BigDecimal("70000000000"),
                80,
                attentionHeads,
                kvHeads,
                128,
                128000,
                sessions,
                7000,
                outputTokens,
                128000,
                weights,
                kv,
                maxCards,
                80,
                "FP16;BF16;FP8;INT8",
                new BigDecimal("1.2"),
                new BigDecimal("0.9")
        );
    }


    private void assertDecimal(
            String expected,
            BigDecimal actual) {

        assertEquals(
                0,
                new BigDecimal(expected).compareTo(actual),
                () -> "Ожидалось " + expected + ", получено " + actual
        );
    }


    /**
     * Эталон А:
     * Llama 3.3 70B, FP16, 8 H100.
     */
    @Test
    void referenceA_fp16FitsOnEightH100() {

        var result = calculator.calculateForGpuCount(
                input(100, "FP16", "FP16", 8, 64, 8),
                8
        );

        assertTrue(result.fits());

        assertDecimal(
                "168000000000",
                result.weightBytes()
        );

        assertDecimal(
                "327680",
                result.kvBytesPerToken()
        );

        assertDecimal(
                "262144000000",
                result.totalKvBytes()
        );

        assertDecimal(
                "430144000000",
                result.requiredBytes()
        );

        assertDecimal(
                "576000000000",
                result.availableBytes()
        );
    }


    /**
     * Эталон Б:
     * FP8-веса и FP8-KV, 4 GPU.
     */
    @Test
    void referenceB_fp8FitsOnFourH100() {

        var result = calculator.calculateForGpuCount(
                input(100, "FP8", "FP8", 4, 64, 8),
                4
        );

        assertTrue(result.fits());

        assertDecimal(
                "84000000000",
                result.weightBytes()
        );

        assertDecimal(
                "163840",
                result.kvBytesPerToken()
        );

        assertDecimal(
                "215072000000",
                result.requiredBytes()
        );

        assertDecimal(
                "288000000000",
                result.availableBytes()
        );
    }


    /**
     * Эталон В:
     * FP8-веса и FP16-KV, 4 GPU.
     * Модель не помещается.
     */
    @Test
    void referenceV_doesNotFitOnFourH100() {

        var result = calculator.calculateForGpuCount(
                input(100, "FP8", "FP16", 4, 64, 8),
                4
        );

        assertFalse(result.fits());

        assertDecimal(
                "346144000000",
                result.requiredBytes()
        );

        assertDecimal(
                "288000000000",
                result.availableBytes()
        );

        assertDecimal(
                "-58144000000",
                result.freeBytes()
        );
    }


    /**
     * Вариант В с 78 сессиями.
     * Модель помещается, запас меньше 1 ГБ.
     */
    @Test
    void variantV_withSeventyEightSessionsFits() {

        var result = calculator.calculateForGpuCount(
                input(78, "FP8", "FP16", 4, 64, 8, 965),
                4
        );

        assertTrue(result.fits());

        assertDecimal(
                "422246400",
                result.freeBytes()
        );

        assertTrue(
                result.freeBytes().compareTo(
                        new BigDecimal("1000000000")
                ) < 0
        );
    }


    /**
     * Автоматический подбор должен выбрать
     * минимальное количество GPU, на котором модель помещается.
     */
    @Test
    void placementSelectsSmallestGpuCountThatFits() {

        var result = calculator.calculatePlacement(
                input(100, "FP8", "FP8", 8, 64, 8)
        );

        assertTrue(result.fits());

        assertEquals(
                4,
                result.selectedGpuCount()
        );

        assertEquals(
                List.of(1, 2, 4),
                result.attempts().stream()
                        .map(MemoryCalculation::gpuCount)
                        .toList()
        );

        assertTrue(
                result.message().contains("4 GPU")
        );
    }


    /**
     * Проверка: модель не помещается даже на 8 GPU.
     * Проверяем вердикт и точную нехватку памяти.
     */
    @Test
    void placementReturnsShortageWhenModelDoesNotFitOnEightGpus() {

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

        var result =
                calculator.calculatePlacement(largeModel);

        assertFalse(result.fits());

        assertNull(result.selectedGpuCount());

        assertNotNull(result.selectedCalculation());

        assertEquals(
                8,
                result.selectedCalculation().gpuCount()
        );

        assertFalse(
                result.selectedCalculation().fits()
        );

        assertTrue(
                result.selectedCalculation()
                        .freeBytes().signum() < 0
        );

        assertTrue(
                result.message().contains("на 8 GPU")
        );

        assertDecimal(
                "166144000000",
                result.selectedCalculation()
                        .freeBytes().abs()
        );
    }


    /**
     * Проверка ограничения количества GPU в сервере.
     * Если доступно максимум 4 карты, 8 карт не проверяются.
     */
    @Test
    void placementRespectsMaximumCardsInServer() {

        var result = calculator.calculatePlacement(
                input(100, "FP8", "FP16", 4, 64, 8)
        );

        assertFalse(result.fits());

        assertEquals(
                List.of(1, 2, 4),
                result.allowedGpuCounts()
        );

        assertEquals(
                4,
                result.selectedCalculation().gpuCount()
        );

        assertTrue(
                result.message().contains("на 4 GPU")
        );

        assertDecimal(
                "58144000000",
                result.selectedCalculation()
                        .freeBytes().abs()
        );
    }


    /**
     * Qwen2.5-7B:
     * 28 голов внимания нельзя разделить на 8 GPU.
     */
    @Test
    void qwen28AttentionHeadsCannotBeSplitAcrossEightGpus() {

        MemoryCalculationInput qwen =
                new MemoryCalculationInput(
                        new BigDecimal("7000000000"),
                        32,
                        28,
                        4,
                        128,
                        32768,
                        3000,
                        1000,
                        1000,
                        32768,
                        "FP16",
                        "FP16",
                        8,
                        80,
                        "FP16;BF16;FP8",
                        new BigDecimal("1.2"),
                        new BigDecimal("0.9")
                );

        var eight =
                calculator.calculateForGpuCount(qwen, 8);

        var four =
                calculator.calculateForGpuCount(qwen, 4);

        var placement =
                calculator.calculatePlacement(qwen);

        assertFalse(eight.divisible());

        assertTrue(four.divisible());

        assertFalse(placement.fits());

        assertEquals(
                4,
                placement.selectedCalculation().gpuCount()
        );

        assertTrue(
                placement.attempts().stream()
                        .anyMatch(a ->
                                a.gpuCount() == 8
                                        && !a.divisible())
        );
    }


    /**
     * Проверка превышения длины контекста.
     */
    @Test
    void rejectsRequestLongerThanContext() {

        assertThrows(
                IllegalArgumentException.class,
                () -> new MemoryCalculationInput(
                        new BigDecimal("70000000000"),
                        80,
                        64,
                        8,
                        128,
                        128000,
                        100,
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


    /**
     * Проверка неподдерживаемой точности GPU.
     */
    @Test
    void rejectsUnsupportedGpuPrecision() {

        MemoryCalculationInput unsupported =
                new MemoryCalculationInput(
                        new BigDecimal("70000000000"),
                        80,
                        64,
                        8,
                        128,
                        128000,
                        100,
                        7000,
                        1000,
                        128000,
                        "FP8",
                        "FP16",
                        4,
                        80,
                        "FP16;BF16",
                        new BigDecimal("1.2"),
                        new BigDecimal("0.9")
                );

        assertThrows(
                IllegalArgumentException.class,
                () -> calculator.calculateForGpuCount(
                        unsupported, 4
                )
        );
    }


    /**
     * Проверка запрета FP4 для KV-кэша.
     */
    @Test
    void fp4IsNotAllowedForKvCache() {

        MemoryCalculationInput unsupported =
                input(1, "FP16", "FP4", 8, 64, 8);

        assertThrows(
                IllegalArgumentException.class,
                () -> calculator.calculatePlacement(
                        unsupported
                )
        );
    }

    /**
     * Если запас памяти меньше 1 ГБ,
     * калькулятор должен сформировать предупреждение.
     */
    @Test
    void placementWarnsWhenFreeMemoryIsLessThanOneGb() {

        var result = calculator.calculatePlacement(
                input(78, "FP8", "FP16", 4, 64, 8, 965)
        );

        assertTrue(result.fits());

        assertEquals(4, result.selectedGpuCount());

        assertTrue(
                result.selectedCalculation()
                        .freeBytes()
                        .compareTo(new BigDecimal("1000000000")) < 0
        );

        assertTrue(
                result.message().contains("ВНИМАНИЕ")
        );

        assertTrue(
                result.message().contains("меньше 1 ГБ")
        );
    }


    /**
     * Если запас памяти больше 1 ГБ,
     * предупреждение не должно появляться.
     */
    @Test
    void placementDoesNotWarnWhenFreeMemoryIsAtLeastOneGb() {

        var result = calculator.calculatePlacement(
                input(100, "FP8", "FP8", 8, 64, 8)
        );

        assertTrue(result.fits());

        assertEquals(4, result.selectedGpuCount());

        assertTrue(
                result.selectedCalculation()
                        .freeBytes()
                        .compareTo(new BigDecimal("1000000000")) >= 0
        );

        assertFalse(
                result.message().contains("ВНИМАНИЕ")
        );
    }
}
