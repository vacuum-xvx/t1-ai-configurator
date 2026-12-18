package com.example.backend.calculator;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertTrue;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyMap;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import com.example.backend.dto.CalculationRequestDto;
import com.example.backend.dto.GpuComparisonResult;
import com.example.backend.dto.MemoryCalculationRequest;
import com.example.backend.dto.MemoryCalculationResult;
import com.example.backend.entity.AiModel;
import com.example.backend.entity.Gpu;
import com.example.backend.entity.ServerPlatform;
import com.example.backend.service.BenchmarkCalibrationService;
import com.example.backend.service.CalculationExecutionService;
import com.example.backend.service.MemoryCalculationService;

class CalculationExecutionServiceRejectionTest {

    private MemoryCalculationService memoryService;
    private CalculationExecutionService service;

    private AiModel model;
    private Gpu gpu;
    private ServerPlatform platform;

    @BeforeEach
    void setUp() {
        memoryService = mock(MemoryCalculationService.class);

        service = new CalculationExecutionService(
                null,
                null,
                null,
                null,
                null,
                null,
                memoryService,
                null,
                null,
                null,
                new BenchmarkCalibrationService(),
                null
        , null);

        model = new AiModel();
        model.setId(1L);
        model.setName("Test model");
        model.setParamsMrd(70.0);
        model.setLayersCount(80);
        model.setAttentionHeads(64);
        model.setKvHeads(8);
        model.setHeadSize(128);
        model.setMaxContextTokens(131072);
        model.setActiveParamsMrd(70.0);
        model.setPrecisions("FP16;FP8");

        gpu = new Gpu();
        gpu.setId(1L);
        gpu.setName("Test GPU");
        gpu.setVramGb(80);
        gpu.setMemoryBandwidthTbS(2.0);
        gpu.setTflopsFp16(1000.0);
        gpu.setTflopsFp8(2000.0);
        gpu.setPowerW(700);
        gpu.setPriceRub(new BigDecimal("4000000"));
        gpu.setFormFactor("PCIe");
        gpu.setSupportedPrecisions("FP16;FP8");

        platform = new ServerPlatform();
        platform.setId(1L);
        platform.setName("Test platform");
        platform.setGpuSlots(8);
        platform.setGpuFormFactor("PCIe");
        platform.setCpuCount(2);
        platform.setCpuTdpW(270);
        platform.setOtherPowerW(360);
        platform.setPriceWithoutGpuRub(new BigDecimal("1600000"));
    }

    private CalculationRequestDto request(String precision) {
        return new CalculationRequestDto(
                CalculationRequestDto.Scenario.NEW_SELECTION,
                new CalculationRequestDto.ModelInput(
                        1L, null, null, null, null, null, null, 131072
                ),
                precision,
                "FP16",
                new CalculationRequestDto.LoadInput(
                        4096,
                        1024,
                        8192,
                        16,
                        100,
                        new BigDecimal("1.0"),
                        new BigDecimal("100"),
                        new BigDecimal("10")
                ),
                null,
                null,
                null,
                "test",
                null
        );
    }

    private MemoryCalculationResult memoryResult(
            boolean fits,
            BigDecimal ttft,
            BigDecimal tpot,
            String message) {

        return new MemoryCalculationResult(
                "Test model",
                "Test GPU",
                fits,
                4,
                fits ? "помещается" : "не помещается",
                message,
                new BigDecimal("100"),
                new BigDecimal("327680"),
                new BigDecimal("10"),
                new BigDecimal("110"),
                new BigDecimal("288"),
                new BigDecimal(fits ? "178" : "-10"),
                new BigDecimal(fits ? "0" : "10"),
                tpot,
                "оценка",
                ttft,
                "оценка",
                new BigDecimal("100"),
                "оценка",
                new BigDecimal("3.7"),
                new BigDecimal("8"),
                "в пределах",
                List.of()
        );
    }

    private GpuComparisonResult comparison(MemoryCalculationResult result) {
        return new GpuComparisonResult(
                "Test model",
                1,
                result.fits() ? 1 : 0,
                List.of(result)
        );
    }

    private CalculationExecutionService.CalculationData calculate(
            CalculationRequestDto request,
            List<ServerPlatform> platforms) {

        when(memoryService.calculateSnapshotVariants(
                any(MemoryCalculationRequest.class),
                eq(model),
                eq(List.of(gpu)),
                anyMap()
        )).thenReturn(comparison(
                memoryResult(
                        true,
                        new BigDecimal("0.1"),
                        new BigDecimal("10"),
                        null
                )
        ));

        return service.calculate(
                request,
                model,
                List.of(gpu),
                platforms,
                Map.of(),
                List.of(),
                List.of()
        );
    }

    @Test
    void rejectsGpuWhenPrecisionIsUnsupported() {
        gpu.setSupportedPrecisions("FP16");

        var result = service.calculate(
                request("FP8"),
                model,
                List.of(gpu),
                List.of(platform),
                Map.of(),
                List.of(),
                List.of()
        );

        assertTrue(result.rejected().stream().anyMatch(
                item -> "UNSUPPORTED_PRECISION".equals(item.code())
        ));

        verifyNoInteractions(memoryService);
    }

    @Test
    void rejectsInt8WhenOnlyFp8PerformanceIsKnown() {
        // FP8 TFLOPS не подставляем вместо INT8 TOPS: у Blackwell Ultra они сильно расходятся
        gpu.setSupportedPrecisions("FP16;FP8;INT8");

        var result = service.calculate(
                request("INT8"),
                model,
                List.of(gpu),
                List.of(platform),
                Map.of(),
                List.of(),
                List.of()
        );

        assertTrue(result.rejected().stream().anyMatch(
                item -> "MISSING_GPU_DATA".equals(item.code())
                        && item.reason().contains("INT8")
                        && item.reason().contains("TOPS")
        ));

        verifyNoInteractions(memoryService);
    }

    @Test
    void rejectsGpuWhenMemoryDoesNotFit() {
        var comparison = comparison(memoryResult(false, new BigDecimal("0.1"), new BigDecimal("10"), "Не хватает 10 ГБ"));
        when(memoryService.calculateSnapshot(
                any(MemoryCalculationRequest.class), eq(model), eq(List.of(gpu)), anyMap()
        )).thenReturn(comparison);
        when(memoryService.calculateSnapshotVariants(
                any(MemoryCalculationRequest.class),
                eq(model),
                eq(List.of(gpu)),
                anyMap()
        )).thenReturn(comparison);

        var result = service.calculate(
                request("FP16"),
                model,
                List.of(gpu),
                List.of(platform),
                Map.of(),
                List.of(),
                List.of()
        );

        assertTrue(result.rejected().stream().anyMatch(
                item -> "MEMORY_NOT_FIT".equals(item.code())
        ));
    }

    @Test
    void rejectsGpuWhenTtftExceedsTarget() {
        when(memoryService.calculateSnapshotVariants(
                any(MemoryCalculationRequest.class),
                eq(model),
                eq(List.of(gpu)),
                anyMap()
        )).thenReturn(comparison(
                memoryResult(
                        true,
                        new BigDecimal("2.0"),
                        new BigDecimal("10"),
                        null
                )
        ));

        var result = service.calculate(
                request("FP16"),
                model,
                List.of(gpu),
                List.of(platform),
                Map.of(),
                List.of(),
                List.of()
        );

        assertTrue(result.rejected().stream().anyMatch(
                item -> "PERFORMANCE_NOT_FIT".equals(item.code())
        ));
    }

    @Test
    void rejectsGpuWhenTpotExceedsTarget() {
        when(memoryService.calculateSnapshotVariants(
                any(MemoryCalculationRequest.class),
                eq(model),
                eq(List.of(gpu)),
                anyMap()
        )).thenReturn(comparison(
                memoryResult(
                        true,
                        new BigDecimal("0.1"),
                        new BigDecimal("200"),
                        null
                )
        ));

        var result = service.calculate(
                request("FP16"),
                model,
                List.of(gpu),
                List.of(platform),
                Map.of(),
                List.of(),
                List.of()
        );

        assertTrue(result.rejected().stream().anyMatch(
                item -> "PERFORMANCE_NOT_FIT".equals(item.code())
        ));
    }

    @Test
    void rejectsGpuWhenNoPlatformHasCompatibleFormFactor() {
        ServerPlatform incompatible = new ServerPlatform();
        incompatible.setId(2L);
        incompatible.setName("SXM platform");
        incompatible.setGpuSlots(8);
        incompatible.setGpuFormFactor("SXM");
        incompatible.setCpuCount(2);
        incompatible.setCpuTdpW(270);
        incompatible.setOtherPowerW(360);
        incompatible.setPriceWithoutGpuRub(new BigDecimal("1600000"));

        var result = calculate(
                request("FP16"),
                List.of(incompatible)
        );

        assertTrue(result.rejected().stream().anyMatch(
                item -> "PLATFORM_NOT_FOUND".equals(item.code())
        ));
    }
}
