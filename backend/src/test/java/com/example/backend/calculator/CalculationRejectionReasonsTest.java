package com.example.backend.calculator;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertTrue;
import org.junit.jupiter.api.Test;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.example.backend.dto.CalculationRequestDto;
import com.example.backend.dto.GpuComparisonResult;
import com.example.backend.dto.MemoryCalculationRequest;
import com.example.backend.dto.MemoryCalculationResult;
import com.example.backend.entity.AiModel;
import com.example.backend.entity.Gpu;
import com.example.backend.entity.ServerPlatform;
import com.example.backend.repository.AiModelRepository;
import com.example.backend.repository.BenchmarkTestRepository;
import com.example.backend.repository.CalculationRepository;
import com.example.backend.repository.CostItemRepository;
import com.example.backend.repository.GpuConfigurationRepository;
import com.example.backend.repository.GpuRepository;
import com.example.backend.repository.ServerPlatformRepository;
import com.example.backend.repository.SettingValueRepository;
import com.example.backend.repository.SettingsVersionRepository;
import com.example.backend.service.BenchmarkCalibrationService;
import com.example.backend.service.CalculationExecutionService;
import com.example.backend.service.MemoryCalculationService;

import tools.jackson.databind.ObjectMapper;

class CalculationRejectionReasonsTest {

    private static final Map<String, BigDecimal> SETTINGS = Map.of(
            "rps_reserve", new BigDecimal("0.20"),
            "n_plus_one", BigDecimal.ZERO,
            "tco_horizon_years", new BigDecimal("5"),
            "pue", new BigDecimal("1.56"),
            "electricity_tariff", new BigDecimal("9.14"),
            "warranty_rate", new BigDecimal("0.10"),
            "rack_power_limit_kw", new BigDecimal("8")
    );

    @Test
    void rejectsGpuWithMissingData() {
        Gpu gpu = gpu();
        gpu.setMemoryBandwidthTbS(null);

        assertRejected("MISSING_GPU_DATA", gpu, platform(),
                memoryResult(true, bd("0.1"), bd("10"), null),
                request("FP16"), SETTINGS);
    }

    @Test
    void rejectsUnsupportedPrecision() {
        Gpu gpu = gpu();

        assertRejected("UNSUPPORTED_PRECISION", gpu, platform(),
                memoryResult(true, bd("0.1"), bd("10"), null),
                request("FP8"), SETTINGS);
    }

    @Test
    void rejectsPlatformWithMissingData() {
        ServerPlatform platform = platform();
        platform.setCpuTdpW(null);

        assertRejected("MISSING_PLATFORM_DATA", gpu(), platform,
                memoryResult(true, bd("0.1"), bd("10"), null),
                request("FP16"), SETTINGS);
    }

    @Test
    void rejectsWhenCompatiblePlatformIsNotFound() {
        ServerPlatform platform = platform();
        platform.setGpuFormFactor("OAM");

        assertRejected("PLATFORM_NOT_FOUND", gpu(), platform,
                memoryResult(true, bd("0.1"), bd("10"), null),
                request("FP16"), SETTINGS);
    }

    @Test
    void rejectsWhenGpuMemoryDoesNotFit() {
        assertRejected("MEMORY_NOT_FIT", gpu(), platform(),
                memoryResult(false, bd("0.1"), bd("10"), null),
                request("FP16"), SETTINGS);
    }

    @Test
    void rejectsWhenPerformanceTargetsAreNotMet() {
        assertRejected("PERFORMANCE_NOT_FIT", gpu(), platform(),
                memoryResult(true, bd("2"), bd("10"), null),
                request("FP16"), SETTINGS);
    }

    @Test
    void rejectsWhenCalculationFails() {
        Map<String, BigDecimal> settings = Map.of(
                "rps_reserve", bd("0.20"),
                "n_plus_one", BigDecimal.ZERO,
                "tco_horizon_years", bd("5"),
                "pue", bd("1.56"),
                "electricity_tariff", bd("9.14"),
                "warranty_rate", bd("0.10"),
                "rack_power_limit_kw", bd("1")
        );

        assertRejected("CALCULATION_ERROR", gpu(), platform(),
                memoryResult(true, bd("0.1"), bd("10"), null),
                request("FP16"), settings);
    }

    private void assertRejected(
            String expectedCode,
            Gpu gpu,
            ServerPlatform platform,
            MemoryCalculationResult memoryResult,
            CalculationRequestDto request,
            Map<String, BigDecimal> settings
    ) {
        MemoryCalculationService memoryService =
                mock(MemoryCalculationService.class);

        var comparison = new GpuComparisonResult("Test model", 1, 1, List.of(memoryResult));
        when(memoryService.calculateSnapshot(
                any(MemoryCalculationRequest.class), any(AiModel.class), any(), any()
        )).thenReturn(comparison);
        when(memoryService.calculateSnapshotVariants(
                any(MemoryCalculationRequest.class),
                any(AiModel.class),
                any(),
                any()
        )).thenReturn(comparison);

        CalculationExecutionService service =
                new CalculationExecutionService(
                        mock(CalculationRepository.class),
                        mock(AiModelRepository.class),
                        mock(GpuRepository.class),
                        mock(SettingsVersionRepository.class),
                        mock(SettingValueRepository.class),
                        mock(CostItemRepository.class),
                        memoryService,
                        mock(ObjectMapper.class),
                        mock(ServerPlatformRepository.class),
                        mock(BenchmarkTestRepository.class),
                        new BenchmarkCalibrationService(),
                        mock(GpuConfigurationRepository.class)
                , null);

        var result = service.calculate(
                request,
                model(),
                List.of(gpu),
                List.of(platform),
                settings,
                List.of(),
                List.of()
        );

        assertTrue(
                result.rejected().stream()
                        .anyMatch(item -> expectedCode.equals(item.code())),
                () -> "Ожидалась причина отсева " + expectedCode
                        + ", фактически: "
                        + result.rejected().stream()
                                .map(item -> item.code() + ": " + item.reason())
                                .toList()
        );
    }

    private static CalculationRequestDto request(String precision) {
        return new CalculationRequestDto(
                CalculationRequestDto.Scenario.NEW_SELECTION,
                new CalculationRequestDto.ModelInput(
                        1L,
                        null,
                        null,
                        null,
                        null,
                        null,
                        null,
                        128000
                ),
                precision,
                "FP16",
                new CalculationRequestDto.LoadInput(
                        1000,
                        1000,
                        128000,
                        10,
                        10,
                        bd("1"),
                        bd("100"),
                        null
                ),
                null,
                null,
                null,
                "test",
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
        model.setMaxContextTokens(128000);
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
        gpu.setPriceRub(bd("4000000"));
        gpu.setFormFactor("PCIe");
        gpu.setSupportedPrecisions("FP16;BF16");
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
        platform.setPriceWithoutGpuRub(bd("1600000"));
        return platform;
    }

    private static MemoryCalculationResult memoryResult(
            boolean fits,
            BigDecimal ttft,
            BigDecimal tpot,
            String message
    ) {
        return new MemoryCalculationResult(
                "Test model",
                "Test GPU",
                fits,
                1,
                fits ? "помещается" : "не помещается",
                message,
                bd("100"),
                bd("327680"),
                bd("10"),
                bd("110"),
                bd("576"),
                fits ? bd("466") : bd("-10"),
                fits ? BigDecimal.ZERO : bd("10"),
                tpot,
                "ok",
                ttft,
                "ok",
                bd("100"),
                "ok",
                bd("3.7"),
                bd("8"),
                "ok",
                List.of()
        );
    }

    private static BigDecimal bd(String value) {
        return new BigDecimal(value);
    }
}
