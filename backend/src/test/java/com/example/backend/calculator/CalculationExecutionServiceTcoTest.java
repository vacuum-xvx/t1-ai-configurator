package com.example.backend.calculator;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import java.util.stream.LongStream;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import org.junit.jupiter.api.Test;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.example.backend.dto.CalculationRequestDto;
import com.example.backend.dto.CalculationResponseDto;
import com.example.backend.dto.GpuComparisonResult;
import com.example.backend.dto.MemoryCalculationRequest;
import com.example.backend.dto.MemoryCalculationResult;
import com.example.backend.entity.AiModel;
import com.example.backend.entity.BenchmarkTest;
import com.example.backend.entity.Gpu;
import com.example.backend.entity.ServerPlatform;
import com.example.backend.entity.TestSourceType;
import com.example.backend.service.BenchmarkCalibrationService;
import com.example.backend.service.CalculationExecutionService;
import com.example.backend.service.MemoryCalculationService;

class CalculationExecutionServiceTcoTest {

    @Test
    void calculatesTcoForFiveYears() {
        MemoryCalculationService memoryService =
                mock(MemoryCalculationService.class);

        CalculationExecutionService service =
                new CalculationExecutionService(
                        null, null, null, null, null,
                        null, memoryService, null, null, null, new BenchmarkCalibrationService(), null
                , null);

        CalculationRequestDto request = request();
        AiModel model = model();
        Gpu gpu = gpu();
        ServerPlatform platform = platform();
        Map<String, BigDecimal> settings = settings(5);

        when(memoryService.calculateSnapshotVariants(
                any(MemoryCalculationRequest.class),
                eq(model),
                eq(List.of(gpu)),
                eq(settings)
        )).thenReturn(new GpuComparisonResult(
                "Test model",
                1,
                1,
                List.of(memoryResult())
        ));

        CalculationExecutionService.CalculationData calculation =
                service.calculate(
                        request,
                        model,
                        List.of(gpu),
                        List.of(platform),
                        settings,
                        List.of(),
                        List.of()
                );

        CalculationResponseDto.CostDto cost =
                calculation.result().cost();

        assertEquals(new BigDecimal("33600000"), cost.capexRub());
        assertEquals(new BigDecimal("462143"), cost.electricityPerYearRub());
        assertEquals(new BigDecimal("3360000"), cost.warrantyPerYearRub());

        BigDecimal expectedTco = new BigDecimal("49300000");
        BigDecimal actualTco = cost.totalTcoRub();
        BigDecimal tolerance = new BigDecimal("100000");

        assertTrue(
                actualTco.subtract(expectedTco).abs().compareTo(tolerance) <= 0,
                "TCO должен быть приблизительно равен 49,3 млн рублей. Фактически: " + actualTco
        );

        assertEquals(5, calculation.result().yearlyCosts().size());
    }

    @Test
    void rackHoldsFewerServersWhenSpaceRunsOutBeforePower() {
        MemoryCalculationService memoryService = mock(MemoryCalculationService.class);
        CalculationExecutionService service = new CalculationExecutionService(
                null, null, null, null, null,
                null, memoryService, null, null, null, new BenchmarkCalibrationService(), null
        , null);
        AiModel model = model();
        Gpu gpu = gpu();
        when(memoryService.calculateSnapshotVariants(any(MemoryCalculationRequest.class), eq(model), eq(List.of(gpu)), any()))
                .thenReturn(new GpuComparisonResult("Test model", 1, 1, List.of(memoryResult())));

        // Сервер 8 × 350 + 2 × 270 + 360 = 3,7 кВт: в 20 кВт по питанию влезает 5
        Map<String, BigDecimal> settings = new java.util.HashMap<>(settings(5));
        settings.put("rack_power_limit_kw", new BigDecimal("20"));
        settings.put("rack_units", new BigDecimal("42"));
        settings.put("rack_reserved_units", new BigDecimal("2"));

        ServerPlatform tall = platform();
        tall.setHeightU(10);
        CalculationResponseDto.PlacementDto byTall = service
                .calculate(request(), model, List.of(gpu), List.of(tall), settings, List.of(), List.of())
                .result().placement();
        assertEquals(5, byTall.serversPerRackByPower());
        assertEquals(4, byTall.serversPerRackBySpace());
        assertEquals(4, byTall.serversPerRack());
        assertEquals(false, byTall.serverHeightEstimated());

        // Высота не указана: PCIe на 8 карт – 4U, по месту 10, упираемся в питание
        CalculationResponseDto.PlacementDto byEstimate = service
                .calculate(request(), model, List.of(gpu), List.of(platform()), settings, List.of(), List.of())
                .result().placement();
        assertEquals(4, byEstimate.serverHeightU());
        assertEquals(true, byEstimate.serverHeightEstimated());
        assertEquals(10, byEstimate.serversPerRackBySpace());
        assertEquals(5, byEstimate.serversPerRack());
    }

    @Test
    void considersTwoGpusWhenOneFitsMemoryButMissesLatency() {
        MemoryCalculationService memoryService = new MemoryCalculationService(null, null, null, null, null);
        CalculationExecutionService service = new CalculationExecutionService(
                null, null, null, null, null, null, memoryService, null, null, null,
                new BenchmarkCalibrationService(), null
        , null);
        AiModel model = model();
        model.setPrecisions("FP16");
        Gpu gpu = gpu();
        gpu.setVramGb(192);
        gpu.setTflopsFp16(100.0);
        ServerPlatform platform = platform();

        var result = service.calculate(request(), model, List.of(gpu), List.of(platform),
                settings(5), List.of(), List.of());

        assertEquals(2, result.selected().tp());
        assertEquals(1, result.candidates().size());
        assertEquals(0, new BigDecimal("700").compareTo(result.selected().ttftP99Ms()));
        assertTrue(result.rejected().isEmpty());
    }

    @Test
    void measuredCorrectionReplacesConfiguredFormulaCoefficient() {
        MemoryCalculationService memoryService = new MemoryCalculationService(null, null, null, null, null);
        CalculationExecutionService service = new CalculationExecutionService(
                null, null, null, null, null, null, memoryService, null, null, null,
                new BenchmarkCalibrationService(), null
        , null);
        AiModel model = model();
        model.setPrecisions("FP16");
        Gpu gpu = gpu();
        gpu.setVramGb(192);
        ServerPlatform platform = platform();
        platform.setGpuSlots(1);
        Map<String, BigDecimal> settings = new java.util.HashMap<>(settings(5));
        settings.put("ttft_k", new BigDecimal("4"));

        var estimate = service.calculate(request(), model, List.of(gpu), List.of(platform), settings, List.of(), List.of());
        assertEquals(0, new BigDecimal("560").compareTo(estimate.selected().ttftP99Ms()));

        List<BenchmarkTest> tests = LongStream.rangeClosed(1, 3).mapToObj(id -> {
            BenchmarkTest test = new BenchmarkTest();
            test.setId(id);
            test.setModel(model);
            test.setGpu(gpu);
            test.setTp(1);
            test.setWeightsPrecision("FP16");
            test.setKvPrecision("FP16");
            test.setInputTokens(1000);
            test.setOutputTokens(1000);
            test.setConcurrency(2);
            test.setTtftP99Ms(300.0);
            test.setSourceType(TestSourceType.OUR_SERVICE);
            return test;
        }).toList();
        var corrected = service.calculate(request(), model, List.of(gpu), List.of(platform), settings, List.of(), tests);

        assertEquals("С поправкой", corrected.selected().performance().ttftLevel());
        assertTrue(new BigDecimal("300").subtract(corrected.selected().ttftP99Ms()).abs().compareTo(new BigDecimal("0.001")) < 0);
    }

    @Test
    void warnsWhenCustomerServerHasTooLittleRamOrDisk() {
        ServerPlatform server = platform();
        Gpu gpu = gpu();
        assertTrue(CalculationExecutionService.serverConfigWarnings(server, gpu, 8, new BigDecimal("140")).isEmpty());

        server.setRamGb(256);
        server.setStorageTb(new BigDecimal("0.15"));
        List<String> warnings = CalculationExecutionService.serverConfigWarnings(server, gpu, 8, new BigDecimal("140"));
        assertEquals(2, warnings.size());
        assertTrue(warnings.get(0).contains("256 ГБ") && warnings.get(0).contains("640 ГБ"));
        assertTrue(warnings.get(1).contains("0.15 ТБ"));

        server.setRamGb(1024);
        server.setStorageTb(new BigDecimal("3.84"));
        assertTrue(CalculationExecutionService.serverConfigWarnings(server, gpu, 8, new BigDecimal("140")).isEmpty());
    }

    private static CalculationRequestDto request() {
        return new CalculationRequestDto(
                CalculationRequestDto.Scenario.NEW_SELECTION,
                new CalculationRequestDto.ModelInput(
                        1L, null, null, null, null, null, null, 131072
                ),
                "FP16",
                "FP16",
                new CalculationRequestDto.LoadInput(
                        1000,
                        1000,
                        4096,
                        1,
                        1,
                        new BigDecimal("1.0"),
                        new BigDecimal("100"),
                        null
                ),
                null,
                null,
                null,
                "tco-test",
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
        gpu.setMemoryBandwidthTbS(2.0);
        gpu.setTflopsFp16(1000.0);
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

    private static Map<String, BigDecimal> settings(int years) {
        return Map.of(
                "tco_horizon_years", BigDecimal.valueOf(years),
                "pue", new BigDecimal("1.56"),
                "electricity_tariff", new BigDecimal("9.14"),
                "warranty_rate", new BigDecimal("0.10"),
                "rack_power_limit_kw", new BigDecimal("8")
        );
    }

    private static MemoryCalculationResult memoryResult() {
        return new MemoryCalculationResult(
                "Test model",
                "Test GPU",
                true,
                8,
                "помещается",
                null,
                new BigDecimal("100"),
                null,
                new BigDecimal("10"),
                new BigDecimal("110"),
                new BigDecimal("576"),
                new BigDecimal("466"),
                BigDecimal.ZERO,
                new BigDecimal("10"),
                "ok",
                new BigDecimal("0.1"),
                "ok",
                new BigDecimal("100"),
                "ok",
                new BigDecimal("3.7"),
                new BigDecimal("8"),
                "ok",
                List.of()
        );
    }
}
