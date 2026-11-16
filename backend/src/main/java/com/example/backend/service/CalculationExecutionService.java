package com.example.backend.service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import com.example.backend.dto.CalculationRequestDto;
import com.example.backend.dto.CalculationResponseDto;
import com.example.backend.dto.GpuComparisonResult;
import com.example.backend.dto.MemoryCalculationRequest;
import com.example.backend.dto.MemoryCalculationResult;
import com.example.backend.entity.AiModel;
import com.example.backend.entity.Calculation;
import com.example.backend.entity.CostItem;
import com.example.backend.entity.Gpu;
import com.example.backend.entity.SettingValue;
import com.example.backend.entity.SettingsVersion;
import com.example.backend.repository.AiModelRepository;
import com.example.backend.repository.CalculationRepository;
import com.example.backend.repository.CostItemRepository;
import com.example.backend.repository.GpuRepository;
import com.example.backend.repository.SettingValueRepository;
import com.example.backend.repository.SettingsVersionRepository;

import lombok.RequiredArgsConstructor;
import tools.jackson.databind.ObjectMapper;

@Service
@RequiredArgsConstructor
@Transactional
public class CalculationExecutionService {

    private final CalculationRepository calculationRepository;
    private final AiModelRepository modelRepository;
    private final GpuRepository gpuRepository;
    private final SettingsVersionRepository settingsVersionRepository;
    private final SettingValueRepository settingValueRepository;
    private final CostItemRepository costItemRepository;
    private final MemoryCalculationService memoryCalculationService;
    private final ObjectMapper objectMapper;

    @Value("${info.app.version:0.0.1-SNAPSHOT}")
    private String applicationVersion;

    public CalculationResponseDto create(CalculationRequestDto request) {

        SettingsVersion settingsVersion = settingsVersionRepository
                .findTopByOrderByVersionNumberDesc()
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.INTERNAL_SERVER_ERROR,
                        "В базе данных отсутствуют версии настроек"
                ));

        AiModel model = resolveModel(request);

        MemoryCalculationRequest memoryRequest =
                toMemoryRequest(request, model);

        Map<String, BigDecimal> settings =
                loadSettings(settingsVersion);

        GpuComparisonResult comparison =
                memoryCalculationService.calculateAll(
                        memoryRequest,
                        settings
                );

        List<Gpu> catalogGpus = gpuRepository.findAll();

        MemoryCalculationResult selectedResult =
                selectBestCandidate(
                        comparison.results(),
                        request
                );

        Gpu selectedGpu = selectedResult == null
                ? null
                : findGpu(catalogGpus, selectedResult.gpuName());

        CalculationResponseDto.CandidateDto selected =
                selectedGpu == null
                        ? null
                        : toCandidate(model, selectedGpu, selectedResult);

        List<CalculationResponseDto.RejectedCandidateDto> rejected =
                buildRejectedCandidates(
                        comparison.results(),
                        selectedResult,
                        catalogGpus
                );

        CalculationResponseDto.ResultDto result =
            buildResult(
                    request,
                    selectedResult,
                    selectedGpu,
                    settingsVersion
            );

        Calculation calculation = new Calculation();
        calculation.setCreatedAt(LocalDateTime.now());
        calculation.setAuthor(
                request.author() == null || request.author().isBlank()
                        ? "user"
                        : request.author().trim()
        );
        calculation.setScenario(request.scenario().name());
        calculation.setSettingsVersionId(settingsVersion.getId());
        calculation.setApplicationVersion(applicationVersion);

        try {
            calculation.setInputData(
                    objectMapper.writeValueAsString(request)
            );

            calculation.setCatalogSnapshot(
                    objectMapper.writeValueAsString(
                            buildCatalogSnapshot(
                                    model,
                                    selectedGpu,
                                    settingsVersion,
                                    catalogGpus
                            )
                    )
            );

            Map<String, Object> resultSnapshot = new LinkedHashMap<>();
            resultSnapshot.put("selected", selected);
            resultSnapshot.put("rejectedCandidates", rejected);
            resultSnapshot.put("result", result);

            calculation.setResult(
                    objectMapper.writeValueAsString(resultSnapshot)
            );

        } catch (Exception exception) {
            throw new IllegalStateException(
                    "Не удалось сохранить снимок расчёта",
                    exception
            );
        }

        Calculation saved = calculationRepository.save(calculation);

        return new CalculationResponseDto(
                saved.getId(),
                saved.getCreatedAt(),
                saved.getAuthor(),
                saved.getScenario(),
                saved.getSettingsVersionId(),
                saved.getApplicationVersion(),
                selected,
                rejected,
                result
        );
    }

    private Map<String, BigDecimal> loadSettings(SettingsVersion settingsVersion) {

        Map<String, BigDecimal> result = new LinkedHashMap<>();

        settingValueRepository
                .findAllBySettingsVersionId(settingsVersion.getId())
                .forEach(setting ->
                        result.put(
                                setting.getSettingKey(),
                                setting.getValue()
                        )
                );

        return result;
    }

    private AiModel resolveModel(CalculationRequestDto request) {

        if (request.model().modelId() == null) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Для расчёта необходимо выбрать модель из каталога"
            );
        }

        return modelRepository.findById(request.model().modelId())
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.NOT_FOUND,
                        "Модель с ID "
                                + request.model().modelId()
                                + " не найдена"
                ));
    }

    private MemoryCalculationRequest toMemoryRequest(
            CalculationRequestDto request,
            AiModel model) {

        MemoryCalculationRequest memoryRequest =
                new MemoryCalculationRequest();

        memoryRequest.setModelId(model.getId());

        memoryRequest.setCardsPerServer(
                request.equipment() != null
                        && request.equipment().cardsPerServer() != null
                        ? request.equipment().cardsPerServer()
                        : 8
        );

        memoryRequest.setSessions(request.load().sessions());
        memoryRequest.setInputTokens(request.load().inputTokens());
        memoryRequest.setOutputTokens(request.load().outputTokens());
        memoryRequest.setContextTokens(request.load().contextTokens());

        memoryRequest.setWeightsPrecision(request.weightsPrecision());
        memoryRequest.setKvPrecision(request.kvPrecision());

        memoryRequest.setTargetTtftSeconds(
                request.load().targetTtftSeconds()
        );

        memoryRequest.setTargetTpotMs(
                request.load().targetTpotMs()
        );

        return memoryRequest;
    }

    private MemoryCalculationResult selectBestCandidate(
            List<MemoryCalculationResult> results,
            CalculationRequestDto request) {

        return results.stream()
                .filter(MemoryCalculationResult::fits)
                .sorted((first, second) -> {

                    boolean firstMeetsTargets = meetsTargets(first, request);
                    boolean secondMeetsTargets = meetsTargets(second, request);

                    if (firstMeetsTargets != secondMeetsTargets) {
                        return firstMeetsTargets ? -1 : 1;
                    }

                    return Integer.compare(
                            first.selectedGpuCount(),
                            second.selectedGpuCount()
                    );
                })
                .findFirst()
                .orElse(null);
    }

    private boolean meetsTargets(
            MemoryCalculationResult candidate,
            CalculationRequestDto request) {

        boolean ttftOk = candidate.ttftSeconds() != null
                && candidate.ttftSeconds().compareTo(
                        request.load().targetTtftSeconds()
                ) <= 0;

        boolean tpotOk = candidate.tpotMs() != null
                && candidate.tpotMs().compareTo(
                        request.load().targetTpotMs()
                ) <= 0;

        return ttftOk && tpotOk;
    }

    private Gpu findGpu(List<Gpu> gpus, String name) {

        return gpus.stream()
                .filter(gpu -> gpu.getName().equalsIgnoreCase(name))
                .findFirst()
                .orElse(null);
    }

    private CalculationResponseDto.CandidateDto toCandidate(
            AiModel model,
            Gpu gpu,
            MemoryCalculationResult result) {

        return new CalculationResponseDto.CandidateDto(
                model.getId(),
                model.getName(),
                gpu.getId(),
                gpu.getName(),
                null,
                null,
                result.selectedGpuCount(),
                result.selectedGpuCount(),
                List.of()
        );
    }

    private List<CalculationResponseDto.RejectedCandidateDto>
    buildRejectedCandidates(
            List<MemoryCalculationResult> results,
            MemoryCalculationResult selected,
            List<Gpu> gpus) {

        List<CalculationResponseDto.RejectedCandidateDto> rejected =
                new ArrayList<>();

        for (MemoryCalculationResult candidate : results) {

            if (selected != null
                    && candidate.gpuName().equals(selected.gpuName())) {
                continue;
            }

            Gpu gpu = findGpu(gpus, candidate.gpuName());

            String code;

                if (candidate.message() != null
                        && (candidate.message().contains(
                                "Карта не поддерживает точность")
                        || candidate.message().contains(
                                "В каталоге GPU не указаны поддерживаемые точности"))) {

                code = "UNSUPPORTED_PRECISION";

                } else if (candidate.fits()) {

                code = "NOT_SELECTED";

                } else {

                code = "MEMORY_NOT_FIT";
                }

            rejected.add(
                    new CalculationResponseDto.RejectedCandidateDto(
                            gpu == null ? null : gpu.getId(),
                            candidate.gpuName(),
                            null,
                            null,
                            candidate.selectedGpuCount(),
                            code,
                            candidate.message()
                    )
            );
        }

        return rejected;
    }

    private CalculationResponseDto.ResultDto buildResult(
            CalculationRequestDto request,
            MemoryCalculationResult selected,
            Gpu selectedGpu,
            SettingsVersion settingsVersion) {

        if (selected == null || selectedGpu == null) {
            return new CalculationResponseDto.ResultDto(
                    new CalculationResponseDto.MemoryDto(
                            null, null, null, null
                    ),
                    new CalculationResponseDto.PerformanceDto(
                            null, null,
                            "Нет подходящей конфигурации",
                            "Не укладывается",
                            null, null,
                            request.load().targetRps(),
                            null,
                            List.of(),
                            BigDecimal.ONE,
                            BigDecimal.ONE
                    ),
                    new CalculationResponseDto.PlacementDto(
                            null, null, null, null, null, null,
                            null, null, null, null, null
                    ),
                    new CalculationResponseDto.CostDto(
                            null, null, null, null, null, null
                    ),
                    List.of()
            );
        }

        Map<String, BigDecimal> settings = loadSettings(settingsVersion);

        // ---------------------------------------------------------
        // 1. ПАМЯТЬ
        // ---------------------------------------------------------

        CalculationResponseDto.MemoryDto memory =
                new CalculationResponseDto.MemoryDto(
                        selected.weightsGb(),
                        selected.kvCacheGb(),
                        selected.requiredMemoryGb(),
                        selected.availableMemoryGb()
                );

        // ---------------------------------------------------------
        // 2. ПРОИЗВОДИТЕЛЬНОСТЬ И RPS
        // ---------------------------------------------------------

        BigDecimal ttftMs = selected.ttftSeconds() == null
                ? null
                : selected.ttftSeconds()
                        .multiply(new BigDecimal("1000"))
                        .setScale(2, RoundingMode.HALF_UP);

        BigDecimal tpotMs = selected.tpotMs();

        BigDecimal outputTokensPerSecond =
                selected.outputTokensPerSecond();

        BigDecimal rpsPerCopy = null;

        if (outputTokensPerSecond != null
                && request.load().outputTokens() != null
                && request.load().outputTokens() > 0) {

            rpsPerCopy = outputTokensPerSecond.divide(
                    BigDecimal.valueOf(request.load().outputTokens()),
                    6,
                    RoundingMode.HALF_UP
            );
        }

        BigDecimal targetRps = request.load().targetRps();

        CalculationResponseDto.PerformanceDto performance =
                new CalculationResponseDto.PerformanceDto(
                        ttftMs,
                        tpotMs,
                        selected.speedStatus(),
                        buildSpeedStatus(selected, request),
                        rpsPerCopy,
                        outputTokensPerSecond,
                        targetRps,
                        null,
                        List.of(),
                        BigDecimal.ONE,
                        BigDecimal.ONE
                );

        // ---------------------------------------------------------
        // 3. КОЛИЧЕСТВО КОПИЙ
        // ---------------------------------------------------------

        int copiesBySessions = 1;

        int copiesByRps = 0;

        BigDecimal reserveRate = setting(
                settings,
                new BigDecimal("0.20"),
                "rps_reserve",
                "rps_reserve_percent"
        );

        if (reserveRate.compareTo(BigDecimal.ONE) > 0) {
        reserveRate = reserveRate.divide(
                new BigDecimal("100"),
                6,
                RoundingMode.HALF_UP
        );
        }

        if (targetRps != null && targetRps.signum() > 0) {

        if (rpsPerCopy == null || rpsPerCopy.signum() <= 0) {
                throw new ResponseStatusException(
                        HttpStatus.BAD_REQUEST,
                        "Невозможно рассчитать количество копий: "
                                + "производительность RPS не определена"
                );
        }

        BigDecimal requiredRps = targetRps.multiply(
                BigDecimal.ONE.add(reserveRate)
        );

        copiesByRps = divideCeiling(
                requiredRps,
                rpsPerCopy
        );
        }

        int baseCopies = Math.max(
                copiesBySessions,
                copiesByRps
        );

        // N+1 выключен по методике.
        int reserveCopies = 0;

        // Рабочие копии без резерва.
        int totalCopies = baseCopies;

        // ---------------------------------------------------------
        // 4. РАЗМЕЩЕНИЕ ПО СЕРВЕРАМ
        // ---------------------------------------------------------

        int cardsPerCopy = selected.selectedGpuCount();

        int cardsPerServer =
                request.equipment() != null
                        && request.equipment().cardsPerServer() != null
                        ? request.equipment().cardsPerServer()
                        : 8;

        if (cardsPerCopy <= 0 || cardsPerServer <= 0) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Количество GPU должно быть больше нуля"
            );
        }

        int copiesPerServer = cardsPerServer / cardsPerCopy;

        if (copiesPerServer <= 0) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Для выбранной конфигурации недостаточно GPU "
                            + "в одном сервере"
            );
        }

        int calculatedServers = divideCeiling(
                BigDecimal.valueOf(totalCopies),
                BigDecimal.valueOf(copiesPerServer)
        );

        // ---------------------------------------------------------
        // 5. МОЩНОСТЬ СЕРВЕРА
        // ---------------------------------------------------------

        BigDecimal gpuPowerW = decimalObject(selectedGpu.getPowerW());

        if (gpuPowerW == null) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "В каталоге GPU не указана мощность видеокарты"
            );
        }

        BigDecimal cpuPowerW = setting(
                settings,
                new BigDecimal("270"),
                "cpu_power_w"
        );

        BigDecimal otherPowerKw = setting(
                settings,
                new BigDecimal("0.36"),
                "other_server_power_kw"
        );

        // В одном сервере размещается copiesPerServer копий.
        // Каждая копия использует cardsPerCopy GPU.
        BigDecimal gpuCountInServer = BigDecimal.valueOf(
                (long) copiesPerServer * cardsPerCopy
        );

        BigDecimal serverPowerKw = gpuPowerW
                .multiply(gpuCountInServer)
                .add(cpuPowerW.multiply(new BigDecimal("2")))
                .divide(
                        new BigDecimal("1000"),
                        6,
                        RoundingMode.HALF_UP
                )
                .add(otherPowerKw);

        BigDecimal rackPowerLimitKw = setting(
                settings,
                new BigDecimal("8"),
                "rack_power_limit_kw"
        );

        if (serverPowerKw.compareTo(rackPowerLimitKw) > 0) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Мощность одного сервера (" + serverPowerKw
                            + " кВт) превышает лимит стойки ("
                            + rackPowerLimitKw + " кВт)"
            );
        }

        // Число серверов, которое можно поставить в одну стойку.
        int serversPerRack = rackPowerLimitKw
                .divideToIntegralValue(serverPowerKw)
                .intValue();

        if (serversPerRack <= 0) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Невозможно разместить сервер в стойке "
                            + "с заданным лимитом мощности"
            );
        }

        int calculatedRacks = divideCeiling(
                BigDecimal.valueOf(calculatedServers),
                BigDecimal.valueOf(serversPerRack)
        );

        // Для сценария собственного оборудования используем
        // количество серверов и стоек, введённое пользователем.
        int servers = calculatedServers;
        int racks = calculatedRacks;

        if (request.scenario()
                == CalculationRequestDto.Scenario.OWN_EQUIPMENT
                && request.equipment() != null) {

            if (request.equipment().servers() != null) {
                servers = request.equipment().servers();
            }

            if (request.equipment().racks() != null) {
                racks = request.equipment().racks();
            }

            if (servers * copiesPerServer < totalCopies) {
                throw new ResponseStatusException(
                        HttpStatus.BAD_REQUEST,
                        "Имеющегося количества серверов недостаточно "
                                + "для размещения всех копий модели"
                );
            }

            if (racks * serversPerRack < servers) {
                throw new ResponseStatusException(
                        HttpStatus.BAD_REQUEST,
                        "Имеющегося количества стоек недостаточно "
                                + "для размещения серверов"
                );
            }
        }

        // Общее количество установленных GPU.
        BigDecimal totalGpuPowerW = gpuPowerW.multiply(
                BigDecimal.valueOf((long) totalCopies * cardsPerCopy)
        );

        // Мощность CPU и прочего оборудования на каждый сервер.
        BigDecimal perServerBasePowerW = cpuPowerW
                .multiply(new BigDecimal("2"))
                .add(otherPowerKw.multiply(new BigDecimal("1000")));

        // Суммарная мощность всех серверов.
        BigDecimal totalPowerKw = totalGpuPowerW
                .add(perServerBasePowerW.multiply(
                        BigDecimal.valueOf(servers)
                ))
                .divide(
                        new BigDecimal("1000"),
                        6,
                        RoundingMode.HALF_UP
                );

        BigDecimal achievedRps = rpsPerCopy == null
                ? null
                : rpsPerCopy.multiply(BigDecimal.valueOf(baseCopies));

        performance = new CalculationResponseDto.PerformanceDto(
                ttftMs,
                tpotMs,
                selected.speedStatus(),
                buildSpeedStatus(selected, request),
                rpsPerCopy,
                outputTokensPerSecond,
                targetRps,
                achievedRps,
                List.of(),
                BigDecimal.ONE,
                BigDecimal.ONE
        );

        CalculationResponseDto.PlacementDto placement =
                new CalculationResponseDto.PlacementDto(
                        copiesByRps,
                        copiesBySessions,
                        reserveCopies,
                        totalCopies,
                        cardsPerCopy,
                        copiesPerServer,
                        servers,
                        serverPowerKw.setScale(
                                3,
                                RoundingMode.HALF_UP
                        ),
                        serversPerRack,
                        racks,
                        totalPowerKw.setScale(
                                3,
                                RoundingMode.HALF_UP
                        )
                );

        // ---------------------------------------------------------
        // 6. CAPEX
        // ---------------------------------------------------------

        BigDecimal gpuPrice = decimalObject(selectedGpu.getPriceRub());

        if (gpuPrice == null || gpuPrice.signum() < 0) {
        throw new ResponseStatusException(
                HttpStatus.BAD_REQUEST,
                "Для расчёта CAPEX необходимо указать "
                        + "неотрицательную цену GPU в каталоге"
        );
        }

        BigDecimal totalGpuCount = BigDecimal.valueOf(
                (long) totalCopies * cardsPerCopy
        );

        // Подтверждённая часть CAPEX — только GPU.
        // Цена серверных платформ пока отсутствует.
        BigDecimal capex = gpuPrice.multiply(totalGpuCount);

        // ---------------------------------------------------------
        // 7. ГАРАНТИЯ И ДОПОЛНИТЕЛЬНЫЕ РАСХОДЫ
        // ---------------------------------------------------------

        BigDecimal warrantyRate = setting(
                settings,
                new BigDecimal("0.10"),
                "warranty_rate",
                "warranty_percent"
        );

        if (warrantyRate.compareTo(BigDecimal.ONE) > 0) {
            warrantyRate = warrantyRate.divide(
                    new BigDecimal("100"),
                    6,
                    RoundingMode.HALF_UP
            );
        }

        int horizonYears = setting(
                settings,
                BigDecimal.valueOf(5),
                "tco_horizon_years",
                "horizon_years"
        ).intValue();

        if (horizonYears < 1) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Горизонт расчёта должен быть не меньше одного года"
            );
        }

        BigDecimal warrantyPerYear = capex.multiply(warrantyRate);

        List<CostItem> costItems =
                costItemRepository.findAllBySettingsVersionId(
                        settingsVersion.getId()
                );

        BigDecimal otherCostsPerYear = calculateOtherCosts(
                costItems,
                capex,
                servers,
                racks
        );

        // ---------------------------------------------------------
        // ЭЛЕКТРОЭНЕРГИЯ
        // ---------------------------------------------------------

        // PUE и тариф согласно методике.
        BigDecimal pue = setting(
                settings,
                new BigDecimal("1.56"),
                "pue"
        );

        BigDecimal electricityTariff = setting(
                settings,
                new BigDecimal("8.05507"),
                "electricity_tariff",
                "electricity_tariff_rub_kwh"
        );

        // Коэффициент загрузки должен быть задан в настройках.
        // Если его нет — стоимость электроэнергии неизвестна.
        BigDecimal loadFactor = settings.get("load_factor");

        if (loadFactor == null) {
        loadFactor = settings.get("load_factor_percent");
        }

        if (loadFactor != null
                && loadFactor.compareTo(BigDecimal.ONE) > 0) {
        loadFactor = loadFactor.divide(
                new BigDecimal("100"),
                6,
                RoundingMode.HALF_UP
        );
        }

        BigDecimal electricityPerYear = null;

        if (totalPowerKw != null && loadFactor != null
                && loadFactor.signum() > 0
                && loadFactor.compareTo(BigDecimal.ONE) <= 0) {

        electricityPerYear = totalPowerKw
                .multiply(new BigDecimal("8760"))
                .multiply(loadFactor)
                .multiply(pue)
                .multiply(electricityTariff);
        }

        // ---------------------------------------------------------
        // ГАРАНТИЯ И TCO
        // ---------------------------------------------------------

        BigDecimal totalWarranty = warrantyPerYear.multiply(
                BigDecimal.valueOf(Math.max(horizonYears - 1, 0))
        );

        BigDecimal totalOtherCosts = otherCostsPerYear
                .multiply(BigDecimal.valueOf(horizonYears));

        BigDecimal totalElectricity = electricityPerYear == null
                ? null
                : electricityPerYear.multiply(
                        BigDecimal.valueOf(horizonYears)
                );

        // Полный CAPEX пока неизвестен: отсутствует цена платформы.
        // Полный TCO также неизвестен, если нет коэффициента загрузки.
        boolean completeTco = false;

        BigDecimal totalTco = null;

        List<CalculationResponseDto.YearCostDto> yearlyCosts =
                new ArrayList<>();

        for (int year = 1; year <= horizonYears; year++) {

        BigDecimal warrantyForYear =
                year == 1
                        ? BigDecimal.ZERO
                        : warrantyPerYear;

        BigDecimal electricityForYear = electricityPerYear;

        BigDecimal capexForYear =
                year == 1 ? capex : BigDecimal.ZERO;

        BigDecimal yearTotal = null;

        yearlyCosts.add(
                new CalculationResponseDto.YearCostDto(
                        year,
                        capexForYear,
                        electricityForYear,
                        warrantyForYear,
                        otherCostsPerYear,
                        yearTotal
                )
        );
        }

        CalculationResponseDto.CostDto cost =
                new CalculationResponseDto.CostDto(
                        capex,
                        electricityPerYear,
                        warrantyPerYear,
                        otherCostsPerYear,
                        horizonYears,
                        totalTco
                );

        return new CalculationResponseDto.ResultDto(
                memory,
                performance,
                placement,
                cost,
                yearlyCosts
        );
    }

    private BigDecimal calculateOtherCosts(
            List<CostItem> costItems,
            BigDecimal capex,
            int servers,
            int racks) {

        BigDecimal result = BigDecimal.ZERO;

        for (CostItem item : costItems) {

            if (!Boolean.TRUE.equals(item.getEnabled())
                    || item.getValue() == null
                    || item.getCalculationType() == null) {
                continue;
            }

            BigDecimal itemCost;

            switch (item.getCalculationType().name()) {

                case "FIXED_PER_YEAR" ->
                        itemCost = item.getValue();

                case "PER_SERVER_PER_YEAR" ->
                        itemCost = item.getValue()
                                .multiply(BigDecimal.valueOf(servers));

                case "PER_RACK_PER_YEAR" ->
                        itemCost = item.getValue()
                                .multiply(BigDecimal.valueOf(racks));

                case "CAPEX_PERCENT_PER_YEAR" -> {
                    BigDecimal rate = item.getValue();

                    if (rate.compareTo(BigDecimal.ONE) > 0) {
                        rate = rate.divide(
                                new BigDecimal("100"),
                                6,
                                RoundingMode.HALF_UP
                        );
                    }

                    itemCost = capex.multiply(rate);
                }

                default -> itemCost = BigDecimal.ZERO;
            }

            result = result.add(itemCost);
        }

        return result;
    }

    private int divideCeiling(
            BigDecimal dividend,
            BigDecimal divisor) {

        if (divisor == null || divisor.signum() <= 0) {
            throw new IllegalArgumentException(
                    "Делитель должен быть больше нуля"
            );
        }

        return dividend.divide(
                divisor,
                0,
                RoundingMode.CEILING
        ).intValueExact();
    }

    private BigDecimal setting(
            Map<String, BigDecimal> settings,
            BigDecimal fallback,
            String... keys) {

        for (String key : keys) {
            BigDecimal value = settings.get(key);

            if (value != null) {
                return value;
            }
        }

        return fallback;
    }

    private BigDecimal decimalObject(Object value) {

        if (value == null) {
            return null;
        }

        if (value instanceof BigDecimal decimal) {
            return decimal;
        }

        if (value instanceof Number number) {
            return new BigDecimal(number.toString());
        }

        return new BigDecimal(value.toString());
    }

    private String buildSpeedStatus(
            MemoryCalculationResult selected,
            CalculationRequestDto request) {

        boolean ttftOk = selected.ttftSeconds() != null
                && selected.ttftSeconds().compareTo(
                        request.load().targetTtftSeconds()
                ) <= 0;

        boolean tpotOk = selected.tpotMs() != null
                && selected.tpotMs().compareTo(
                        request.load().targetTpotMs()
                ) <= 0;

        if (ttftOk && tpotOk) {
            return "Укладывается в целевые показатели";
        }

        return "Не укладывается в целевые показатели";
    }

    private Map<String, Object> buildCatalogSnapshot(
            AiModel model,
            Gpu selectedGpu,
            SettingsVersion settingsVersion,
            List<Gpu> allGpus) {

        Map<String, Object> snapshot = new LinkedHashMap<>();

        snapshot.put("model", modelSnapshot(model));

        snapshot.put(
                "gpus",
                allGpus.stream()
                        .map(this::gpuSnapshot)
                        .toList()
        );

        snapshot.put("selectedGpuId",
                selectedGpu == null ? null : selectedGpu.getId());

        snapshot.put("platforms", List.of());
        snapshot.put("tests", List.of());

        snapshot.put("settingsVersionId", settingsVersion.getId());
        snapshot.put("settingsVersionNumber",
                settingsVersion.getVersionNumber());

        snapshot.put(
                "settings",
                settingValueRepository
                        .findAllBySettingsVersionId(settingsVersion.getId())
                        .stream()
                        .map(this::settingSnapshot)
                        .toList()
        );

        snapshot.put(
                "costItems",
                costItemRepository
                        .findAllBySettingsVersionId(settingsVersion.getId())
                        .stream()
                        .map(this::costItemSnapshot)
                        .toList()
        );

        return snapshot;
    }

    private Map<String, Object> modelSnapshot(AiModel model) {

        Map<String, Object> value = new LinkedHashMap<>();

        value.put("id", model.getId());
        value.put("name", model.getName());
        value.put("developer", model.getDeveloper());
        value.put("paramsMrd", model.getParamsMrd());
        value.put("maxContextTokens", model.getMaxContextTokens());
        value.put("modality", model.getModality());
        value.put("precisions", model.getPrecisions());
        value.put("layersCount", model.getLayersCount());
        value.put("attentionHeads", model.getAttentionHeads());
        value.put("kvHeads", model.getKvHeads());
        value.put("headSize", model.getHeadSize());
        value.put("source", model.getSource());
        value.put("sourceDate", model.getSourceDate());

        return value;
    }

    private Map<String, Object> gpuSnapshot(Gpu gpu) {

        Map<String, Object> value = new LinkedHashMap<>();

        value.put("id", gpu.getId());
        value.put("name", gpu.getName());
        value.put("vramGb", gpu.getVramGb());
        value.put("memoryBandwidthTbS", gpu.getMemoryBandwidthTbS());
        value.put("tflopsFp16", gpu.getTflopsFp16());
        value.put("tflopsFp8", gpu.getTflopsFp8());
        value.put("tflopsFp4", gpu.getTflopsFp4());
        value.put("powerW", gpu.getPowerW());
        value.put("formFactor", gpu.getFormFactor());
        value.put("priceRub", gpu.getPriceRub());
        value.put("supportedPrecisions", gpu.getSupportedPrecisions());
        value.put("source", gpu.getSource());
        value.put("sourceDate", gpu.getSourceDate());
        value.put("priceSource", gpu.getPriceSource());
        value.put("priceDate", gpu.getPriceDate());

        return value;
    }

    private Map<String, Object> settingSnapshot(SettingValue setting) {

        Map<String, Object> value = new LinkedHashMap<>();

        value.put("key", setting.getSettingKey());
        value.put("value", setting.getValue());
        value.put("unit", setting.getUnit());
        value.put("source", setting.getSource());
        value.put("sourceDate", setting.getSourceDate());
        value.put("comment", setting.getComment());

        return value;
    }

    private Map<String, Object> costItemSnapshot(CostItem item) {

        Map<String, Object> value = new LinkedHashMap<>();

        value.put("name", item.getName());
        value.put("calculationType", item.getCalculationType());
        value.put("value", item.getValue());
        value.put("enabled", item.getEnabled());

        return value;
    }
}