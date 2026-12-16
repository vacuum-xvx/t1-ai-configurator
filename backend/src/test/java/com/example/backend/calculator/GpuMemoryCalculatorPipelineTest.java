package com.example.backend.calculator;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.math.BigDecimal;
import java.util.List;

import org.junit.jupiter.api.Test;

/** Копия модели на нескольких серверах: TP внутри сервера, PP – между серверами, как запускает воркер. */
class GpuMemoryCalculatorPipelineTest {

    private final GpuMemoryCalculator calculator = new GpuMemoryCalculator();

    /** 1,2 трлн параметров в FP8: веса с запасом 1 440 ГБ, а в сервере 8 × 180 × 0,9 = 1 296 ГБ. */
    private MemoryCalculationInput hugeModel(int layers) {
        return new MemoryCalculationInput(
                new BigDecimal("1200000000000"), layers, 64, 8, 128, 131072,
                1, 1024, 256, 4096, "FP8", "BF16",
                8, 180, "FP8;FP16;BF16", new BigDecimal("1.2"), new BigDecimal("0.9"));
    }

    @Test
    void modelLargerThanOneServerGoesToTwoServersWithFullTp() {
        MemoryCalculationInput input = hugeModel(61);
        assertFalse(calculator.calculatePlacement(input).fits());

        var placement = calculator.calculatePipelinePlacement(input, 16);

        assertNotNull(placement);
        assertTrue(placement.fits());
        MemoryCalculation selected = placement.selectedCalculation();
        assertEquals(16, selected.gpuCount());
        assertEquals(2, selected.pipelineStages());
        assertEquals(8, selected.tensorParallel());
        assertTrue(placement.message().contains("TP=8, PP=2"), placement.message());
    }

    @Test
    void busiestServerGetsTheLargerHalfOfLayers() {
        MemoryCalculationInput input = hugeModel(61);
        MemoryCalculation whole = calculator.calculateForGpuCount(input, 8);
        MemoryCalculation pipeline = calculator.calculateForPipeline(input, 8, 2);

        // 31 из 61 слоя на первом сервере – свободно на нём 1 296 − требуемое × 31/61
        BigDecimal stageRequired = whole.requiredBytes().multiply(new BigDecimal(31))
                .divide(new BigDecimal(61), java.math.MathContext.DECIMAL128);
        BigDecimal expectedFree = whole.availableBytes().subtract(stageRequired).multiply(BigDecimal.TWO);
        // Порядок умножений разный – сверяем с точностью до байта
        assertTrue(expectedFree.subtract(pipeline.freeBytes()).abs().compareTo(BigDecimal.ONE) < 0,
                expectedFree + " vs " + pipeline.freeBytes());
        assertEquals(0, whole.availableBytes().multiply(BigDecimal.TWO).compareTo(pipeline.availableBytes()));
    }

    @Test
    void everyTpGetsItsSmallestServerCount() {
        List<GpuMemoryCalculator.PlacementCalculation> variants =
                calculator.calculatePipelineVariants(hugeModel(61), 16);

        // TP=1 – 11 серверов, TP=2 – 5, TP=4 – 3, TP=8 – 2
        assertEquals(List.of(1, 2, 4, 8),
                variants.stream().map(v -> v.selectedCalculation().tensorParallel()).toList());
        assertEquals(List.of(11, 5, 3, 2),
                variants.stream().map(v -> v.selectedCalculation().pipelineStages()).toList());
    }

    @Test
    void noMoreServersThanLayers() {
        // Один слой не делится между серверами: кластерного варианта нет
        assertNull(calculator.calculatePipelinePlacement(hugeModel(1), 16));
    }

    @Test
    void hybridModelSplitsAllLayersNotOnlyKvLayers() {
        // Гибрид: KV-кэш только у 2 слоёв из 61, но по серверам делятся все 61
        MemoryCalculationInput hybrid = new MemoryCalculationInput(
                new BigDecimal("1200000000000"), 2, 64, 8, 128, 131072,
                1, 1024, 256, 4096, "FP8", "BF16",
                8, 180, "FP8;FP16;BF16", new BigDecimal("1.2"), new BigDecimal("0.9"), 61);

        var placement = calculator.calculatePipelinePlacement(hybrid, 16);

        assertNotNull(placement);
        // Самому загруженному – 31 из 61 слоя, а не 1 из 2
        MemoryCalculation selected = placement.selectedCalculation();
        assertEquals(2, selected.pipelineStages());
        MemoryCalculation whole = calculator.calculateForGpuCount(hybrid, 8);
        BigDecimal stage = whole.requiredBytes().multiply(new BigDecimal(31))
                .divide(new BigDecimal(61), java.math.MathContext.DECIMAL128);
        BigDecimal expectedFree = whole.availableBytes().subtract(stage).multiply(BigDecimal.TWO);
        assertTrue(expectedFree.subtract(selected.freeBytes()).abs().compareTo(BigDecimal.ONE) < 0);
        // Одна копия – не больше 61 сервера, а не 2
        assertEquals(1, calculator.calculatePipelineVariants(hybrid, 16).stream()
                .filter(v -> v.selectedCalculation().tensorParallel() == 1).count());
    }

    @Test
    void tpThatFitsInOneServerIsNotSplit() {
        // 8 млрд параметров помещаются на одной карте – кластерных вариантов нет
        MemoryCalculationInput small = new MemoryCalculationInput(
                new BigDecimal("8000000000"), 36, 32, 8, 128, 32768,
                1, 1024, 256, 4096, "BF16", "BF16",
                8, 80, "FP16;BF16", new BigDecimal("1.2"), new BigDecimal("0.9"));
        assertTrue(calculator.calculatePipelineVariants(small, 16).isEmpty());
    }
}
