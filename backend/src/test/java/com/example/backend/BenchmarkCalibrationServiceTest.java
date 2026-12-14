package com.example.backend;

import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import com.example.backend.dto.CalculationRequestDto;
import com.example.backend.entity.AiModel;
import com.example.backend.entity.BenchmarkTest;
import com.example.backend.entity.Gpu;
import com.example.backend.entity.TestSourceType;
import com.example.backend.service.BenchmarkCalibrationService;

class BenchmarkCalibrationServiceTest {

    private BenchmarkCalibrationService service;

    private AiModel model;
    private Gpu gpu;
    private CalculationRequestDto request;

    @BeforeEach
    void setUp() {
        service = new BenchmarkCalibrationService();

        model = new AiModel();
        model.setId(1L);
        model.setName("Test model");
        model.setParamsMrd(70.0);
        model.setActiveParamsMrd(70.0);
        model.setLayersCount(80);
        model.setKvHeads(8);
        model.setHeadSize(128);

        gpu = new Gpu();
        gpu.setId(1L);
        gpu.setName("Test GPU");
        gpu.setTflopsFp16(1000.0);
        gpu.setMemoryBandwidthTbS(2.0);

        request = new CalculationRequestDto(
                CalculationRequestDto.Scenario.NEW_SELECTION,
                new CalculationRequestDto.ModelInput(
                        1L,
                        "Test model",
                        BigDecimal.valueOf(70),
                        80,
                        64,
                        8,
                        128,
                        128000
                ),
                "FP16",
                "FP16",
                new CalculationRequestDto.LoadInput(
                        1000,
                        500,
                        1500,
                        4,
                        100,
                        new BigDecimal("0.45"),
                        new BigDecimal("40"),
                        BigDecimal.ONE
                ),
                null,
                null,
                null,
                "test",
                null
        );
    }

    @Test
    void exactTestMustBeUsedAndReturnMeasuredP99() {
        BenchmarkTest exact = createTest(
                1L,
                model,
                gpu,
                1000,
                500,
                4,
                4,
                200.0,
                30.0,
                TestSourceType.OPEN_SOURCE
        );

        BenchmarkCalibrationService.CalibrationResult result =
                service.calibrate(
                        model,
                        gpu,
                        request,
                        4,
                        List.of(exact),
                        new BigDecimal("150"),
                        new BigDecimal("25")
                );

        assertEquals(
                new BigDecimal("200.0"),
                result.ttftMs()
        );
        assertEquals(
                new BigDecimal("30.0"),
                result.tpotMs()
        );

        assertEquals("Подтверждено тестом", result.ttftLevel());
        assertEquals("Подтверждено тестом", result.tpotLevel());

        assertEquals(1, result.usedTests().size());
        assertEquals(1L, result.usedTests().getFirst().id());

        // Измеренную конфигурацию можно перепроверить: запрет только на вторую активную заявку
        assertTrue(result.canSendToTest());
    }

    @Test
    void threeSimilarTestsMustApplyMedianK() {
        List<BenchmarkTest> tests = List.of(
                createTest(
                        1L, createModel(2L, 70.0, 70.0),
                        gpu, 900, 450, 3, 4,
                        180.0, 27.0, TestSourceType.OPEN_SOURCE
                ),
                createTest(
                        2L, createModel(3L, 70.0, 70.0),
                        gpu, 1000, 500, 4, 4,
                        200.0, 30.0, TestSourceType.OUR_SERVICE
                ),
                createTest(
                        3L, createModel(4L, 70.0, 70.0),
                        gpu, 1100, 550, 5, 4,
                        220.0, 33.0, TestSourceType.OPEN_SOURCE
                )
        );

        BenchmarkCalibrationService.CalibrationResult result =
                service.calibrate(
                        model,
                        gpu,
                        request,
                        4,
                        tests,
                        new BigDecimal("100"),
                        new BigDecimal("20")
                );

        assertEquals("С поправкой", result.ttftLevel());
        assertEquals("С поправкой", result.tpotLevel());

        assertEquals(3, result.usedTests().size());

        assertTrue(result.ttftK().compareTo(BigDecimal.ONE) > 0);
        assertTrue(result.tpotK().compareTo(BigDecimal.ONE) > 0);

        assertEquals(
                new BigDecimal("100").multiply(result.ttftK()),
                result.ttftMs()
        );

        assertEquals(
                new BigDecimal("20").multiply(result.tpotK()),
                result.tpotMs()
        );

        assertTrue(result.canSendToTest());
    }

    @Test
    void onlyTwoSimilarTestsMustRemainEstimate() {
        List<BenchmarkTest> tests = List.of(
                createTest(
                        1L, createModel(2L, 70.0, 70.0),
                        gpu, 1000, 500, 4, 4,
                        200.0, 30.0, TestSourceType.OPEN_SOURCE
                ),
                createTest(
                        2L, createModel(3L, 70.0, 70.0),
                        gpu, 1000, 500, 4, 4,
                        210.0, 31.0, TestSourceType.OUR_SERVICE
                )
        );

        BenchmarkCalibrationService.CalibrationResult result =
                service.calibrate(
                        model,
                        gpu,
                        request,
                        4,
                        tests,
                        new BigDecimal("100"),
                        new BigDecimal("20")
                );

        assertEquals("Оценка", result.ttftLevel());
        assertEquals("Оценка", result.tpotLevel());

        assertEquals(BigDecimal.ONE, result.ttftK());
        assertEquals(BigDecimal.ONE, result.tpotK());

        assertEquals(
                new BigDecimal("100"),
                result.ttftMs()
        );
        assertEquals(
                new BigDecimal("20"),
                result.tpotMs()
        );

        assertTrue(result.usedTests().isEmpty());
        assertTrue(result.canSendToTest());
    }

    @Test
    void simulatorTestMustNeverBeUsed() {
        BenchmarkTest simulator = createTest(
                1L,
                model,
                gpu,
                1000,
                500,
                4,
                4,
                10.0,
                5.0,
                TestSourceType.SIMULATOR
        );

        BenchmarkCalibrationService.CalibrationResult result =
                service.calibrate(
                        model,
                        gpu,
                        request,
                        4,
                        List.of(simulator),
                        new BigDecimal("100"),
                        new BigDecimal("20")
                );

        assertEquals("Оценка", result.ttftLevel());
        assertEquals("Оценка", result.tpotLevel());

        assertEquals(BigDecimal.ONE, result.ttftK());
        assertEquals(BigDecimal.ONE, result.tpotK());

        assertTrue(result.usedTests().isEmpty());
        assertTrue(result.canSendToTest());
    }

    @Test
    void denseBenchmarkCannotCalibrateMoeModel() {
        AiModel moeModel = createModel(10L, 70.0, 8.0);
        moeModel.setName("Qwen MoE");

        AiModel denseTestModel = createModel(11L, 70.0, 70.0);
        denseTestModel.setName("Dense test model");

        BenchmarkTest denseTest = createTest(
                1L,
                denseTestModel,
                gpu,
                1000,
                500,
                4,
                4,
                200.0,
                30.0,
                TestSourceType.OPEN_SOURCE
        );

        CalculationRequestDto moeRequest = new CalculationRequestDto(
                CalculationRequestDto.Scenario.OWN_EQUIPMENT,
                new CalculationRequestDto.ModelInput(
                        10L,
                        "Qwen MoE",
                        BigDecimal.valueOf(70),
                        80,
                        64,
                        8,
                        128,
                        128000
                ),
                "FP16",
                "FP16",
                request.load(),
                request.equipment(),
                gpu.getId(),
                null,
                null,
                "test",
                null
        );

        var result = service.calibrate(
                moeModel,
                gpu,
                moeRequest,
                4,
                List.of(denseTest),
                new BigDecimal("150"),
                new BigDecimal("25")
        );

        assertNotNull(result);
        assertEquals("Оценка", result.ttftLevel());
        assertTrue(result.ttftStatus().contains("архитектур"));
    }

    @Test
    void onlyCompatibleBenchmarksContributeToTheSameMedian() {
        AiModel peer = createModel(2L, 70.0, 70.0);
        BenchmarkTest first = createTest(1L, peer, gpu, 1000, 500, 4, 4, 180.0, 27.0, TestSourceType.OUR_SERVICE);
        BenchmarkTest second = createTest(2L, peer, gpu, 1000, 500, 4, 4, 200.0, 30.0, TestSourceType.OUR_SERVICE);
        BenchmarkTest third = createTest(3L, peer, gpu, 1000, 500, 4, 4, 220.0, 33.0, TestSourceType.OUR_SERVICE);
        BenchmarkTest differentTp = createTest(4L, peer, gpu, 1000, 500, 4, 2, 900.0, 99.0, TestSourceType.OUR_SERVICE);
        BenchmarkTest differentRuntime = createTest(5L, peer, gpu, 1000, 500, 4, 4, 900.0, 99.0, TestSourceType.OUR_SERVICE);
        differentRuntime.setRuntimeVersion("2.0");
        BenchmarkTest differentRate = createTest(6L, peer, gpu, 1000, 500, 4, 4, 900.0, 99.0, TestSourceType.OUR_SERVICE);
        differentRate.setRequestRate(20.0);
        BenchmarkTest differentSize = createTest(7L, createModel(3L, 8.0, 8.0),
                gpu, 1000, 500, 4, 4, 900.0, 99.0, TestSourceType.OUR_SERVICE);
        List<BenchmarkTest> mixed = List.of(first, second, differentTp, differentRuntime, differentRate, differentSize);

        var estimate = service.calibrate(model, gpu, request, 4, mixed, new BigDecimal("100"), new BigDecimal("20"));
        assertEquals("Оценка", estimate.ttftLevel());
        assertTrue(estimate.usedTests().isEmpty());

        var tests = new java.util.ArrayList<>(mixed);
        tests.add(third);
        var corrected = service.calibrate(model, gpu, request, 4, tests, new BigDecimal("100"), new BigDecimal("20"));
        assertEquals("С поправкой", corrected.ttftLevel());
        assertEquals(List.of(1L, 2L, 3L), corrected.usedTests().stream().map(test -> test.id()).toList());
    }

    private AiModel createModel(
            Long id,
            double params,
            double activeParams
    ) {
        AiModel value = new AiModel();
        value.setId(id);
        value.setName("Similar model " + id);
        value.setParamsMrd(params);
        value.setActiveParamsMrd(activeParams);
        value.setLayersCount(80);
        value.setKvHeads(8);
        value.setHeadSize(128);
        return value;
    }

    private BenchmarkTest createTest(
            Long id,
            AiModel testModel,
            Gpu testGpu,
            int inputTokens,
            int outputTokens,
            int concurrency,
            int tp,
            Double ttftP99,
            Double tpotP99,
            TestSourceType sourceType
    ) {
        BenchmarkTest test = new BenchmarkTest();

        test.setId(id);
        test.setModel(testModel);
        test.setGpu(testGpu);

        test.setGpuCount(tp);
        test.setTp(tp);

        test.setWeightsPrecision("FP16");
        test.setKvPrecision("FP16");

        test.setInputTokens(inputTokens);
        test.setOutputTokens(outputTokens);
        test.setConcurrency(concurrency);

        test.setTtftP99Ms(ttftP99);
        test.setTpotP99Ms(tpotP99);

        test.setTtftP50Ms(100.0);
        test.setTtftP90Ms(150.0);
        test.setTpotP50Ms(10.0);
        test.setTpotP90Ms(20.0);

        test.setRuntime("vLLM");
        test.setRuntimeVersion("1.0");
        test.setSourceType(sourceType);

        test.setMeasuredAt(
                OffsetDateTime.parse("2026-11-20T10:00:00Z")
        );

        return test;
    }

    @Test
    void ttftAndTpotMustBeCalibratedIndependently() {
        List<BenchmarkTest> tests = List.of(
                createTest(
                        1L, createModel(2L, 70.0, 70.0),
                        gpu, 1000, 500, 4, 4,
                        200.0, null, TestSourceType.OPEN_SOURCE
                ),
                createTest(
                        2L, createModel(3L, 70.0, 70.0),
                        gpu, 1000, 500, 4, 4,
                        210.0, null, TestSourceType.OUR_SERVICE
                ),
                createTest(
                        3L, createModel(4L, 70.0, 70.0),
                        gpu, 1000, 500, 4, 4,
                        220.0, null, TestSourceType.OPEN_SOURCE
                )
        );

        BenchmarkCalibrationService.CalibrationResult result =
                service.calibrate(
                        model,
                        gpu,
                        request,
                        4,
                        tests,
                        new BigDecimal("100"),
                        new BigDecimal("20")
                );

        assertEquals("С поправкой", result.ttftLevel());
        assertEquals("Оценка", result.tpotLevel());

        assertTrue(result.ttftK().compareTo(BigDecimal.ONE) > 0);
        assertEquals(BigDecimal.ONE, result.tpotK());

        assertTrue(result.canSendToTest());
    }

    @Test
    void tpotAndTtftMustBeCalibratedIndependently() {
        List<BenchmarkTest> tests = List.of(
                createTest(
                        1L, createModel(2L, 70.0, 70.0),
                        gpu, 1000, 500, 4, 4,
                        null, 30.0, TestSourceType.OPEN_SOURCE
                ),
                createTest(
                        2L, createModel(3L, 70.0, 70.0),
                        gpu, 1000, 500, 4, 4,
                        null, 31.0, TestSourceType.OUR_SERVICE
                ),
                createTest(
                        3L, createModel(4L, 70.0, 70.0),
                        gpu, 1000, 500, 4, 4,
                        null, 32.0, TestSourceType.OPEN_SOURCE
                )
        );

        BenchmarkCalibrationService.CalibrationResult result =
                service.calibrate(
                        model,
                        gpu,
                        request,
                        4,
                        tests,
                        new BigDecimal("100"),
                        new BigDecimal("20")
                );

        assertEquals("Оценка", result.ttftLevel());
        assertEquals("С поправкой", result.tpotLevel());

        assertEquals(BigDecimal.ONE, result.ttftK());
        assertTrue(result.tpotK().compareTo(BigDecimal.ONE) > 0);

        assertTrue(result.canSendToTest());
    }

    @Test
    void explainsWhySameModelTestDidNotMatchExactOrSimilar() {
        gpu.setName("MetaX C550");
        BenchmarkTest c550Test = createTest(
                107L,
                model,
                gpu,
                1024,
                256,
                8,
                1,
                2311.67,
                51.02,
                TestSourceType.OUR_SERVICE
        );
        CalculationRequestDto metaxRequest = new CalculationRequestDto(
                CalculationRequestDto.Scenario.NEW_SELECTION,
                request.model(),
                "FP16",
                "FP16",
                new CalculationRequestDto.LoadInput(
                        2000,
                        500,
                        2500,
                        100,
                        100,
                        new BigDecimal("0.5"),
                        new BigDecimal("50"),
                        new BigDecimal("10")
                ),
                null,
                null,
                null,
                "test",
                null
        );

        BenchmarkCalibrationService.CalibrationResult result = service.calibrate(
                model,
                gpu,
                metaxRequest,
                2,
                List.of(c550Test),
                new BigDecimal("192.86"),
                new BigDecimal("19.551")
        );

        assertEquals("Оценка", result.ttftLevel());
        assertEquals("Оценка", result.tpotLevel());
        assertTrue(result.ttftStatus().contains("MetaX C550"));
        assertTrue(result.ttftStatus().contains("№107"));
        assertTrue(result.ttftStatus().contains("TP 1 вместо 2"));
        assertTrue(result.ttftStatus().contains("параллельность 8 вместо 100"));
        assertTrue(result.ttftStatus().contains("50–200"));
        assertTrue(result.tpotStatus().contains("TP 1 вместо 2"));
    }
}
