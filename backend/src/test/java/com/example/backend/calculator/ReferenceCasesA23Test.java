package com.example.backend.calculator;

import java.math.BigDecimal;
import java.math.MathContext;
import java.math.RoundingMode;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import org.junit.jupiter.api.Test;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.example.backend.dto.CalculationRequestDto;
import com.example.backend.dto.GpuComparisonResult;
import com.example.backend.dto.MemoryCalculationRequest;
import com.example.backend.dto.MemoryCalculationResult;
import com.example.backend.entity.AiModel;
import com.example.backend.entity.Gpu;
import com.example.backend.entity.ServerPlatform;
import com.example.backend.service.CalculationExecutionService;
import com.example.backend.service.MemoryCalculationService;

class ReferenceCasesA23Test {

    private static final MathContext MC = MathContext.DECIMAL128;
    private static final BigDecimal TOLERANCE = new BigDecimal("0.005");

    private final GpuMemoryCalculator memoryCalculator =
            new GpuMemoryCalculator();

    private final GpuPerformanceCalculator performanceCalculator =
            new GpuPerformanceCalculator();

    /**
     * Сравнение с эталонным значением с допуском ±0,5%.
     */
    private void assertReference(
            String expected,
            BigDecimal actual
    ) {
        BigDecimal expectedValue = new BigDecimal(expected);

        BigDecimal allowedDifference = expectedValue
                .abs()
                .multiply(TOLERANCE, MC);

        BigDecimal actualDifference = actual
                .subtract(expectedValue)
                .abs();

        assertTrue(
                actualDifference.compareTo(allowedDifference) <= 0,
                () -> "Эталон: " + expectedValue
                        + ", фактически: " + actual
                        + ", допустимое отклонение: "
                        + allowedDifference
        );
    }

    private MemoryCalculationInput memoryInput(
            String parameters,
            int layers,
            int attentionHeads,
            int kvHeads,
            int headSize,
            int maxContext,
            int sessions,
            int inputTokens,
            int outputTokens,
            int context,
            String weightsPrecision,
            String kvPrecision,
            int maxCards,
            int vramGb
    ) {
        return new MemoryCalculationInput(
                new BigDecimal(parameters),
                layers,
                attentionHeads,
                kvHeads,
                headSize,
                maxContext,
                sessions,
                inputTokens,
                outputTokens,
                context,
                weightsPrecision,
                kvPrecision,
                maxCards,
                vramGb,
                "FP16;BF16;FP8;INT8",
                new BigDecimal("1.2"),
                new BigDecimal("0.9")
        );
    }

    private GpuPerformanceCalculator.Result performance(
            String activeParameters,
            String weightBytes,
            String kvBytes,
            int gpuCount,
            int sessions,
            int inputTokens,
            String bandwidthTbS,
            String tflops
    ) {
        return performanceCalculator.calculate(
                new GpuPerformanceCalculator.Input(
                        new BigDecimal(activeParameters),
                        new BigDecimal(weightBytes),
                        new BigDecimal(kvBytes),
                        gpuCount,
                        sessions,
                        inputTokens,
                        new BigDecimal(bandwidthTbS),
                        new BigDecimal(tflops),
                        null,
                        new BigDecimal("270"),
                        new BigDecimal("0.36"),
                        BigDecimal.ONE,
                        BigDecimal.ONE
                )
        );
    }

    /**
     * Случай 1.
     * Llama 3.3 70B, H100 SXM, FP16.
     */
    @Test
    void referenceCase1_llama70bFp16() {

        var memory = memoryCalculator.calculateForGpuCount(
                memoryInput(
                        "70000000000",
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
                        80
                ),
                8
        );

        assertTrue(memory.fits());

        assertReference("168000000000", memory.weightBytes());
        assertReference("327680", memory.kvBytesPerToken());
        assertReference("262144000000", memory.totalKvBytes());
        assertReference("430144000000", memory.requiredBytes());
        assertReference("576000000000", memory.availableBytes());

        var speed = performance(
                "70000000000",
                "2",
                "262144000000",
                8,
                100,
                7000,
                "3.35",
                "1979"
        );

        assertReference(
                "0.015005373134328358",
                speed.tpotSeconds()
        );

        assertReference(
                "0.061899949469429005",
                speed.ttftSeconds()
        );

        assertReference(
                "6664.279462083234",
                speed.outputTokensPerSecond()
        );
    }

    /**
     * Случай 2.
     * Llama 3.3 70B, FP8-веса и FP16-KV.
     * KV-кэш остаётся в 16 битах.
     */
    @Test
    void referenceCase2_llama70bFp8WeightsFp16Kv() {

        var memory = memoryCalculator.calculateForGpuCount(
                memoryInput(
                        "70000000000",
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
                        8,
                        80
                ),
                8
        );

        assertTrue(memory.fits());

        assertReference("84000000000", memory.weightBytes());
        assertReference("327680", memory.kvBytesPerToken());
        assertReference("262144000000", memory.totalKvBytes());
        assertReference("346144000000", memory.requiredBytes());
        assertReference("576000000000", memory.availableBytes());

        var speed = performance(
                "70000000000",
                "1",
                "262144000000",
                8,
                100,
                7000,
                "3.35",
                "3958"
        );

        assertReference(
                "0.012393432835820896",
                speed.tpotSeconds()
        );

        assertReference(
                "0.030949974734714503",
                speed.ttftSeconds()
        );

        assertReference(
                "8068.789440724505",
                speed.outputTokensPerSecond()
        );
    }

    /**
     * Случай 3.
     * Qwen3-30B-A3B MoE, H20 SXM.
     * Для памяти используются полные параметры,
     * для скорости — активные параметры.
     */
    @Test
    void referenceCase3_qwen30bA3bMoe() {

        var memory = memoryCalculator.calculateForGpuCount(
                memoryInput(
                        "30500000000",
                        48,
                        64,
                        4,
                        128,
                        131072,
                        1,
                        30720,
                        2048,
                        32768,
                        "FP16",
                        "FP16",
                        1,
                        96
                ),
                1
        );

        assertTrue(memory.fits());

        assertReference("73200000000", memory.weightBytes());
        assertReference("98304", memory.kvBytesPerToken());
        assertReference("3221225472", memory.totalKvBytes());
        assertReference("76421225472", memory.requiredBytes());
        assertReference("86400000000", memory.availableBytes());

        var speed = performance(
                "3300000000",
                "2",
                "3221225472",
                1,
                1,
                30720,
                "4",
                "148"
        );

        assertReference(
                "0.002455306368",
                speed.tpotSeconds()
        );

        assertReference(
                "1.369945945945946",
                speed.ttftSeconds()
        );

        assertReference(
                "407.2811495269987",
                speed.outputTokensPerSecond()
        );

        // Дополнительная проверка TPOT по полному числу параметров.
        var speedByTotalParameters = performance(
                "30500000000",
                "2",
                "3221225472",
                1,
                1,
                30720,
                "4",
                "148"
        );

        assertReference(
                "0.016055306368",
                speedByTotalParameters.tpotSeconds()
        );
    }

    /**
     * Случай 4.
     * Qwen3-VL-235B, FP16.
     * Модель не помещается даже на 8 GPU.
     */
    @Test
    void referenceCase4_qwen235bDoesNotFitOnEightGpus() {

        var memory = memoryCalculator.calculateForGpuCount(
                memoryInput(
                        "235000000000",
                        94,
                        64,
                        4,
                        128,
                        128000,
                        100,
                        7000,
                        1000,
                        128000,
                        "FP16",
                        "FP16",
                        8,
                        80
                ),
                8
        );

        assertFalse(memory.fits());

        assertReference("564000000000", memory.weightBytes());
        assertReference("385024", memory.kvBytesPerToken());
        assertReference("308019200000", memory.totalKvBytes());
        assertReference("872019200000", memory.requiredBytes());
        assertReference("576000000000", memory.availableBytes());

        assertReference(
                "-296019200000",
                memory.freeBytes()
        );

        var speed = performance(
                "22000000000",
                "2",
                "308019200000",
                8,
                100,
                7000,
                "3.35",
                "1979"
        );

        assertReference(
                "0.013135044776119403",
                speed.tpotSeconds()
        );

        assertReference(
                "0.019454269833249115",
                speed.ttftSeconds()
        );

        assertReference(
                "7613.221097031071",
                speed.outputTokensPerSecond()
        );
    }

    /**
     * Случай 5.
     * Размещение копий модели на серверах
     * и проверка мощности стоек.
     */
    @Test
    void referenceCase5_serverAndRackPlacement() {

        int gpuSlots = 8;
        int tensorParallelism = 4;
        int copies = 3;

        BigDecimal serverPowerKw = new BigDecimal("3.7");
        BigDecimal rackLimitKw = new BigDecimal("8");

        int copiesPerServer =
                gpuSlots / tensorParallelism;

        int totalCards =
                copies * tensorParallelism;

        int servers =
                (int) Math.ceil(
                        (double) copies / copiesPerServer
                );

        BigDecimal powerForTwoServers =
                serverPowerKw.multiply(
                        BigDecimal.valueOf(servers)
                );

        int racksForTwoServers =
                powerForTwoServers
                        .divide(
                                rackLimitKw,
                                0,
                                RoundingMode.CEILING
                        )
                        .intValue();

        assertEquals(2, copiesPerServer);
        assertEquals(12, totalCards);
        assertEquals(2, servers);

        assertReference("7.4", powerForTwoServers);
        assertEquals(1, racksForTwoServers);

        BigDecimal powerForThreeServers =
                serverPowerKw.multiply(new BigDecimal("3"));

        int racksForThreeServers =
                powerForThreeServers
                        .divide(
                                rackLimitKw,
                                0,
                                RoundingMode.CEILING
                        )
                        .intValue();

        assertReference("11.1", powerForThreeServers);
        assertEquals(2, racksForThreeServers);
    }

    /**
     * Случай 6.
     * Количество копий по сессиям больше,
     * чем количество копий по RPS.
     */
    @Test
    void referenceCase6_copiesBySessionsExceedCopiesByRps() {

        BigDecimal targetRps = new BigDecimal("10");
        BigDecimal reserve = new BigDecimal("0.2");
        BigDecimal rpsPerCopy = new BigDecimal("100");

        int totalSessions = 5000;
        int sessionsPerCopy = 1000;

        BigDecimal requiredRps =
                targetRps.multiply(BigDecimal.ONE.add(reserve));

        int copiesByRps =
                requiredRps.divide(
                        rpsPerCopy,
                        0,
                        RoundingMode.CEILING
                ).intValue();

        int copiesBySessions =
                (int) Math.ceil(
                        (double) totalSessions / sessionsPerCopy
                );

        int requiredCopies =
                Math.max(copiesByRps, copiesBySessions);

        assertEquals(1, copiesByRps);
        assertEquals(5, copiesBySessions);
        assertEquals(5, requiredCopies);
    }

    /**
     * Случай 7.
     * Проверка TCO за 5 лет.
     */
    @Test
    void referenceCase7_totalCostOfOwnershipForFiveYears() {

        BigDecimal capex = new BigDecimal("33600000");
        BigDecimal serverPowerKw = new BigDecimal("3.7");
        BigDecimal hoursPerYear = new BigDecimal("8760");
        BigDecimal pue = new BigDecimal("1.56");
        BigDecimal tariff = new BigDecimal("9.14");

        int horizonYears = 5;

        BigDecimal warrantyRate = new BigDecimal("0.10");

        BigDecimal electricityPerYear = serverPowerKw
                .multiply(hoursPerYear, MC)
                .multiply(pue, MC)
                .multiply(tariff, MC);

        BigDecimal electricityForFiveYears =
                electricityPerYear.multiply(
                        BigDecimal.valueOf(horizonYears),
                        MC
                );

        BigDecimal warrantyForFourYears = capex
                .multiply(warrantyRate, MC)
                .multiply(new BigDecimal("4"), MC);

        BigDecimal totalTco = capex
                .add(electricityForFiveYears, MC)
                .add(warrantyForFourYears, MC);

        assertReference(
                "462143.2608",
                electricityPerYear
        );

        assertReference(
                "2310716.304",
                electricityForFiveYears
        );

        assertReference(
                "13440000",
                warrantyForFourYears
        );

        assertReference(
                "49350716.304",
                totalTco
        );
    }

    private static CalculationExecutionService.CalculationData calculate(
            CalculationRequestDto request,
            MemoryCalculationResult memoryResult
    ) {
        MemoryCalculationService memoryService =
                mock(MemoryCalculationService.class);

        CalculationExecutionService service =
                new CalculationExecutionService(
                        null, null, null, null, null,
                        null, memoryService, null, null, null, null, null
                , null);

        AiModel model = model();
        Gpu gpu = gpu();
        ServerPlatform platform = platform();
        Map<String, BigDecimal> settings = settings();

        when(memoryService.calculateSnapshotVariants(
                any(MemoryCalculationRequest.class),
                eq(model),
                eq(List.of(gpu)),
                eq(settings)
        )).thenReturn(new GpuComparisonResult(
                "Test model",
                1,
                1,
                List.of(memoryResult)
        ));

        return service.calculate(
                request,
                model,
                List.of(gpu),
                List.of(platform),
                settings,
                List.of(),
                List.of()
        );
    }

    private static CalculationRequestDto request(
            CalculationRequestDto.Scenario scenario,
            int totalSessions,
            int sessionsPerCopy,
            Integer servers,
            Integer racks
    ) {
        return new CalculationRequestDto(
                scenario,
                new CalculationRequestDto.ModelInput(
                        1L, null, null, null, null, null, null, 131072
                ),
                "FP16",
                "FP16",
                new CalculationRequestDto.LoadInput(
                        1,
                        1,
                        4096,
                        sessionsPerCopy,
                        totalSessions,
                        new BigDecimal("10"),
                        new BigDecimal("5"),
                        totalSessions == 5000
                                ? new BigDecimal("10")
                                : null
                ),
                scenario == CalculationRequestDto.Scenario.OWN_EQUIPMENT
                        ? new CalculationRequestDto.EquipmentInput(
                                8, servers, racks
                        )
                        : null,
                null,
                null,
                "reference-test",
                null
        );
    }

    private static AiModel model() {
        AiModel model = new AiModel();
        model.setId(1L);
        model.setName("Test model");
        model.setParamsMrd(70.0);
        model.setLayersCount(80);
        model.setAttentionHeads(64);
        model.setKvHeads(8);
        model.setHeadSize(128);
        model.setMaxContextTokens(131072);
        return model;
    }

    private static Gpu gpu() {
        Gpu gpu = new Gpu();
        gpu.setId(1L);
        gpu.setName("Test GPU");
        gpu.setVramGb(80);
        gpu.setMemoryBandwidthTbS(3.35);
        gpu.setTflopsFp16(1979.0);
        gpu.setPowerW(350);
        gpu.setPriceRub(new BigDecimal("4000000"));
        gpu.setFormFactor("PCIe");
        gpu.setSupportedPrecisions("FP16");
        return gpu;
    }

    private static ServerPlatform platform() {
        ServerPlatform platform = new ServerPlatform();
        platform.setId(1L);
        platform.setName("Test platform");
        platform.setGpuSlots(8);
        platform.setGpuFormFactor("PCIe");
        platform.setCpuCount(2);
        platform.setCpuTdpW(270);
        platform.setOtherPowerW(360);
        platform.setPriceWithoutGpuRub(new BigDecimal("1600000"));
        return platform;
    }

    private static MemoryCalculationResult memoryResult(
            BigDecimal ttftSeconds,
            BigDecimal tpotMs
    ) {
        return new MemoryCalculationResult(
                "Test model",
                "Test GPU",
                true,
                4,
                "помещается",
                null,
                new BigDecimal("100"),
                null,
                new BigDecimal("10"),
                new BigDecimal("110"),
                new BigDecimal("576"),
                new BigDecimal("466"),
                BigDecimal.ZERO,
                tpotMs,
                "ok",
                ttftSeconds,
                "ok",
                new BigDecimal("100"),
                "ok",
                new BigDecimal("3.7"),
                new BigDecimal("8"),
                "ok",
                List.of()
        );
    }

    private static Map<String, BigDecimal> settings() {
        return Map.of(
                "rps_reserve", new BigDecimal("0.20"),
                "n_plus_one", BigDecimal.ZERO,
                "tco_horizon_years", new BigDecimal("5"),
                "pue", new BigDecimal("1.56"),
                "electricity_tariff", new BigDecimal("9.14"),
                "warranty_rate", new BigDecimal("0.10"),
                "rack_power_limit_kw", new BigDecimal("8")
        );
    }
}
