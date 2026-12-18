package com.example.backend.calculator;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import org.springframework.test.util.ReflectionTestUtils;

import com.example.backend.dto.CalculationRequestDto;
import com.example.backend.dto.GpuComparisonResult;
import com.example.backend.dto.MemoryCalculationResult;
import com.example.backend.entity.AiModel;
import com.example.backend.entity.BenchmarkTest;
import com.example.backend.entity.ConfigurationType;
import com.example.backend.entity.Gpu;
import com.example.backend.entity.GpuConfiguration;
import com.example.backend.entity.ServerPlatform;
import com.example.backend.repository.ServerPlatformRepository;
import com.example.backend.service.BenchmarkCalibrationService;
import com.example.backend.service.CalculationExecutionService;
import com.example.backend.service.MemoryCalculationService;

class CalculationExecutionServiceOwnEquipmentTest {

    private MemoryCalculationService memoryService;
    private CalculationExecutionService service;

    private AiModel model;
    private Gpu gpu;
    private ServerPlatform platform;
    private BenchmarkCalibrationService benchmarkCalibrationService;
    private ServerPlatformRepository platformRepository;

    private Map<String, BigDecimal> settings;

    @BeforeEach
    void setUp() {
        memoryService = mock(MemoryCalculationService.class);
        benchmarkCalibrationService = mock(BenchmarkCalibrationService.class);
        platformRepository = mock(ServerPlatformRepository.class);

        service = new CalculationExecutionService(
                null,
                null,
                null,
                null,
                null,
                null,
                memoryService,
                null,
                platformRepository,
                null,
                null,
                null
        , null);

        ReflectionTestUtils.setField(
                service,
                "benchmarkCalibrationService",
                benchmarkCalibrationService
        );

        model = createModel();
        gpu = createGpu();
        platform = createPlatform();

        settings = Map.of(
                "memory_share", new BigDecimal("0.9"),
                "activation_reserve", new BigDecimal("1.2"),
                "rps_reserve", new BigDecimal("0.20"),
                "rack_power_limit_kw", new BigDecimal("8"),
                "pue", new BigDecimal("1.2"),
                "electricity_tariff", new BigDecimal("7"),
                "warranty_rate", new BigDecimal("0.10"),
                "tco_horizon_years", new BigDecimal("5")
        );

        BenchmarkCalibrationService.CalibrationResult calibration =
                mock(BenchmarkCalibrationService.CalibrationResult.class);

        when(calibration.ttftMs()).thenReturn(new BigDecimal("36.22"));
        when(calibration.tpotMs()).thenReturn(new BigDecimal("11.074"));
        when(calibration.level()).thenReturn("Оценка");
        when(calibration.status()).thenReturn("Используется формула");
        when(calibration.usedTests()).thenReturn(List.of());
        when(calibration.ttftK()).thenReturn(BigDecimal.ONE);
        when(calibration.tpotK()).thenReturn(BigDecimal.ONE);
        when(calibration.ttftLevel()).thenReturn("Оценка");
        when(calibration.ttftStatus()).thenReturn("Используется формула");
        when(calibration.tpotLevel()).thenReturn("Оценка");
        when(calibration.tpotStatus()).thenReturn("Используется формула");
        when(calibration.canSendToTest()).thenReturn(true);

        when(benchmarkCalibrationService.calibrate(
                any(),
                any(),
                any(),
                anyInt(),
                anyInt(),
                anyList(),
                any(),
                any()
        )).thenReturn(calibration);
    }

    @Test
    void ownEquipmentManualWithPlatform() {
        CalculationRequestDto request = request(
                CalculationRequestDto.Scenario.OWN_EQUIPMENT,
                8,
                2,
                1,
                1L,
                5
        );

        mockMemory(true, 4);

        var result = service.calculate(
                request,
                model,
                List.of(gpu),
                List.of(platform),
                settings,
                List.of(),
                List.of()
        );

        System.out.println("selected = " + result.selected());
        System.out.println("rejected = " + result.rejected());
        System.out.println("placement = " + result.result().placement());

        assertNotNull(result.result());
        assertNotNull(result.result().memory());
        assertNotNull(result.result().placement());

        assertNotNull(result.result().placement());

        System.out.println(
                "cardsPerCopy = "
                        + result.result().placement().cardsPerCopy()
        );

        assertEquals(
                4,
                result.result().placement().cardsPerCopy()
        );
    }

    @Test
    void ownEquipmentManualWithoutPlatform() {
        CalculationRequestDto request = request(
                CalculationRequestDto.Scenario.OWN_EQUIPMENT,
                8,
                2,
                1,
                null,
                5
        );

        mockMemory(true, 4);

        var result = service.calculate(
                request,
                model,
                List.of(gpu),
                List.of(),
                settings,
                List.of(),
                List.of()
        );

        System.out.println("selected = " + result.selected());
        System.out.println("rejected = " + result.rejected());
        System.out.println("placement = " + result.result().placement());

        assertNotNull(result.result());

        assertTrue(
                result.result().warnings().stream()
                        .anyMatch(w -> w.contains("Серверная платформа не указана"))
        );
    }

    @Test
    void modelDoesNotFitMemory() {
        CalculationRequestDto request = request(
                CalculationRequestDto.Scenario.OWN_EQUIPMENT,
                8,
                2,
                1,
                1L,
                5
        );

        mockMemory(false, 8);

        var result = service.calculate(
                request,
                model,
                List.of(gpu),
                List.of(platform),
                settings,
                List.of(),
                List.of()
        );
        System.out.println("selected = " + result.selected());
        System.out.println("rejected = " + result.rejected());
        System.out.println("placement = " + result.result().placement());

        assertNull(result.selected());

        assertTrue(
                result.rejected().stream()
                        .anyMatch(r -> "MEMORY_NOT_FIT".equals(r.code()))
        );
    }

    @Test
    void insufficientRpsRequiresAdditionalServers() {
        CalculationRequestDto request = request(
                CalculationRequestDto.Scenario.OWN_EQUIPMENT,
                8,
                2,
                1,
                1L,
                5
        );

        mockMemory(true, 4);

        var result = service.calculate(
                request,
                model,
                List.of(gpu),
                List.of(platform),
                settings,
                List.of(),
                List.of()
        );
        System.out.println("selected = " + result.selected());
        System.out.println("rejected = " + result.rejected());
        System.out.println("placement = " + result.result().placement());

        assertNotNull(result.result());

        assertNotNull(result.result().placement(), "Placement не сформирован");

        System.out.println(
                "additionalServers = "
                        + result.result().placement().additionalServers()
        );

        System.out.println(
                "equipmentSufficient = "
                        + result.result().placement().equipmentSufficient()
        );

        assertTrue(
                result.result().placement().additionalServers() > 0
        );

        assertFalse(
                result.result().placement().equipmentSufficient()
        );

        assertTrue(
                result.result().warnings().stream()
                        .anyMatch(w -> w.contains("Необходимо докупить серверов"))
        );
    }

    @Test
    void ownGpuWithoutPriceIsCheckedWhenNothingToBuy() {
        // Свои карты уже куплены: цена в каталоге не нужна, пока ничего не докупаем
        gpu.setPriceRub(null);
        CalculationRequestDto request = request(
                CalculationRequestDto.Scenario.OWN_EQUIPMENT,
                8,
                // Своих серверов заведомо больше нужного (нагрузке теста нужно около 285)
                1000,
                1,
                1L,
                5
        );
        mockMemory(true, 4);

        var result = service.calculate(request, model, List.of(gpu), List.of(platform), settings, List.of(), List.of());

        assertNotNull(result.selected(), "rejected = " + result.rejected());
        assertTrue(result.result().placement().equipmentSufficient());
    }

    @Test
    void ownGpuWithoutPriceExplainsWhyPurchaseCannotBeCosted() {
        gpu.setPriceRub(null);
        CalculationRequestDto request = request(
                CalculationRequestDto.Scenario.OWN_EQUIPMENT,
                8,
                2,
                1,
                1L,
                5
        );
        mockMemory(true, 4);

        var result = service.calculate(request, model, List.of(gpu), List.of(platform), settings, List.of(), List.of());

        assertNull(result.selected());
        assertTrue(
                result.rejected().stream().anyMatch(r -> r.reason() != null && r.reason().contains("нет цены")),
                "rejected = " + result.rejected()
        );
    }

    @Test
    void customerServerPresetWithPlatformIdIsAllowedInOwnEquipment() {
        GpuConfiguration customerServer = new GpuConfiguration();
        customerServer.setConfigurationType(ConfigurationType.PRESET);
        customerServer.setFromPlatformId(42L);
        customerServer.setGpu(gpu);

        CalculationExecutionService.validateOwnConfiguration(customerServer);

        GpuConfiguration plainPreset = new GpuConfiguration();
        plainPreset.setConfigurationType(ConfigurationType.PRESET);
        plainPreset.setFromPlatformId(null);
        plainPreset.setGpu(gpu);

        var ex = org.junit.jupiter.api.Assertions.assertThrows(
                org.springframework.web.server.ResponseStatusException.class,
                () -> CalculationExecutionService.validateOwnConfiguration(plainPreset)
        );
        assertEquals(org.springframework.http.HttpStatus.BAD_REQUEST, ex.getStatusCode());
    }

    @Test
    void ownConfigurationMergesCatalogTestsWithoutDuplicates() {
        BenchmarkTest catalogOnly = new BenchmarkTest();
        catalogOnly.setId(10L);
        BenchmarkTest shared = new BenchmarkTest();
        shared.setId(20L);
        BenchmarkTest buildExtra = new BenchmarkTest();
        buildExtra.setId(30L);

        GpuConfiguration ownBuild = new GpuConfiguration();
        ownBuild.setConfigurationType(ConfigurationType.BUILD);
        ownBuild.setGpu(gpu);
        ownBuild.setTests(java.util.Set.of(shared, buildExtra));

        List<BenchmarkTest> merged = CalculationExecutionService.mergeBenchmarkTests(
                List.of(catalogOnly, shared),
                ownBuild
        );

        assertEquals(List.of(10L, 20L, 30L), merged.stream().map(BenchmarkTest::getId).toList());
    }

    private void mockMemory(boolean fits, int cards) {
        MemoryCalculationResult memory = mock(MemoryCalculationResult.class);

        when(memory.fits()).thenReturn(fits);
        when(memory.selectedGpuCount()).thenReturn(cards);
        when(memory.gpuName()).thenReturn(gpu.getName());

        when(memory.weightsGb()).thenReturn(new BigDecimal("100"));
        when(memory.kvCacheGb()).thenReturn(new BigDecimal("10"));
        when(memory.requiredMemoryGb()).thenReturn(new BigDecimal("110"));
        when(memory.availableMemoryGb()).thenReturn(new BigDecimal("288"));

        when(memory.message()).thenReturn(
                fits ? null : "Недостаточно видеопамяти"
        );

        var comparison = new GpuComparisonResult(model.getName(), 1, 1, List.of(memory));
        when(memoryService.calculateSnapshot(
                any(), eq(model), anyList(), eq(settings)
        )).thenReturn(comparison);
        when(memoryService.calculateSnapshotVariants(
                any(),
                eq(model),
                anyList(),
                eq(settings)
        )).thenReturn(comparison);
    }

    private CalculationRequestDto request(
            CalculationRequestDto.Scenario scenario,
            int cardsPerServer,
            int servers,
            int sessionsPerCopy,
            Long platformId,
            int totalSessions
    ) {
        return new CalculationRequestDto(
                scenario,
                new CalculationRequestDto.ModelInput(
                        model.getId(),
                        model.getName(),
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
                        sessionsPerCopy,
                        totalSessions,
                        new BigDecimal("10"),
                        new BigDecimal("100"),
                        new BigDecimal("100")
                ),
                new CalculationRequestDto.EquipmentInput(
                        cardsPerServer,
                        servers,
                        servers
                ),
                gpu.getId(),
                platformId,
                null,
                "test",
                null
        );
    }

    private AiModel createModel() {
        AiModel value = new AiModel();
        value.setId(1L);
        value.setName("Test model");
        value.setParamsMrd(70.0);
        value.setActiveParamsMrd(70.0);
        value.setLayersCount(80);
        value.setAttentionHeads(64);
        value.setKvHeads(8);
        value.setHeadSize(128);
        value.setMaxContextTokens(128000);
        return value;
    }

    private Gpu createGpu() {
        Gpu value = new Gpu();
        value.setId(1L);
        value.setName("Test GPU");
        value.setVramGb(80);
        value.setMemoryBandwidthTbS(3.35);
        value.setTflopsFp16(1979.0);
        value.setPowerW(350);
        value.setPriceRub(new BigDecimal("1000000"));
        value.setFormFactor("SXM");
        value.setSupportedPrecisions("FP16;FP8");
        return value;
    }

    private ServerPlatform createPlatform() {
        ServerPlatform value = new ServerPlatform();
        value.setId(1L);
        value.setName("Test platform");
        value.setGpuSlots(8);
        value.setGpuFormFactor("SXM");
        value.setCpuCount(2);
        value.setCpuTdpW(350);
        value.setOtherPowerW(1000);
        value.setPriceWithoutGpuRub(new BigDecimal("2000000"));
        return value;
    }
}
