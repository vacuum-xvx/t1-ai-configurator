package com.example.backend.service;

import java.math.BigDecimal;
import java.math.MathContext;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import com.example.backend.calculator.GpuMemoryCalculator;
import com.example.backend.calculator.GpuMemoryCalculator.PlacementMode;
import com.example.backend.calculator.GpuMemoryCalculator.PlacementCalculation;
import com.example.backend.calculator.GpuPerformanceCalculator;
import com.example.backend.calculator.MemoryCalculation;
import com.example.backend.calculator.MemoryCalculationInput;
import com.example.backend.calculator.PrecisionSupport;
import com.example.backend.dto.GpuComparisonResult;
import com.example.backend.dto.MemoryCalculationRequest;
import com.example.backend.dto.MemoryCalculationResult;
import com.example.backend.entity.AiModel;
import com.example.backend.entity.Gpu;
import com.example.backend.entity.SettingValue;
import com.example.backend.entity.SettingsVersion;
import com.example.backend.repository.AiModelRepository;
import com.example.backend.repository.GpuRepository;
import com.example.backend.repository.SettingRepository;
import com.example.backend.repository.SettingValueRepository;
import com.example.backend.repository.SettingsVersionRepository;

import lombok.RequiredArgsConstructor;

@Service
@RequiredArgsConstructor
public class MemoryCalculationService {

    private static final Pattern PRECISION_SPLIT = Pattern.compile("[,;/|\\s]+");

    private static final BigDecimal BILLION = new BigDecimal("1000000000");
    private static final BigDecimal THOUSAND = new BigDecimal("1000");
    private static final BigDecimal MAX_PARAMS_MRD = new BigDecimal("2000");
    private static final MathContext MC = MathContext.DECIMAL128;
    /** Больше серверов на одну копию не пробуем – столько же узлов допускает тест на кластере. */
    static final int MAX_PIPELINE_SERVERS = 16;

    private final AiModelRepository modelRepository;
    private final GpuRepository gpuRepository;
    private final SettingRepository settingRepository;
    private final SettingValueRepository settingValueRepository;
    private final SettingsVersionRepository settingsVersionRepository;

    private final GpuMemoryCalculator calculator = new GpuMemoryCalculator();

    private final GpuPerformanceCalculator performanceCalculator = new GpuPerformanceCalculator();

    private MemoryCalculationResult calculateForGpu(MemoryCalculationRequest request, ModelParameters model, Gpu gpu, Map<String, BigDecimal> settings) {
        return calculateForGpu(request, model, gpu, settings, PlacementMode.FIRST, false).getFirst();
    }

    private List<MemoryCalculationResult> calculateForGpu(MemoryCalculationRequest request, ModelParameters model,
            Gpu gpu, Map<String, BigDecimal> settings, PlacementMode mode, boolean allowPipeline) {

        if (model.layersCount() <= 0 || model.attentionHeads() <= 0 || model.kvHeads() <= 0 || model.headSize() <= 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Архитектурные параметры модели должны быть больше нуля");
        }

        long totalTokens = (long) request.getInputTokens() + request.getOutputTokens();

        if (totalTokens > model.maxContextTokens()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Суммарная длина входа и ответа (" + totalTokens + " токенов) превышает максимальный контекст модели (" + model.maxContextTokens() + " токенов)");
        }

        if (totalTokens > request.getContextTokens()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Суммарная длина входа и ответа (" + totalTokens + " токенов) превышает заданный контекст (" + request.getContextTokens() + " токенов)");
        }

        if (request.getContextTokens() > model.maxContextTokens()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Заданный контекст (" + request.getContextTokens() + " токенов) превышает максимальный контекст модели (" + model.maxContextTokens() + " токенов)");
        }

        BigDecimal reserve = setting("activation_runtime_reserve", "1.2", settings);
        BigDecimal memoryShare = setting("card_memory_share", "0.9", settings);
        BigDecimal rackLimitKw = setting("rack_power_limit_kw", "8", settings);

        MemoryCalculationInput input = new MemoryCalculationInput(
                model.parametersCount(),
                model.layersCount(),
                model.attentionHeads(),
                model.kvHeads(),
                model.headSize(),
                model.maxContextTokens(),
                request.getSessions(),
                request.getInputTokens(),
                request.getOutputTokens(),
                request.getContextTokens(),
                request.getWeightsPrecision(),
                request.getKvPrecision(),
                request.getCardsPerServer(),
                gpu.getVramGb(),
                gpu.getSupportedPrecisions(),
                reserve,
                memoryShare,
                model.totalLayersCount()
        );

        List<PlacementCalculation> placements;

        try {
            placements = calculator.calculatePlacements(input, mode);
        } catch (IllegalArgumentException ex) {
            if (isGpuPrecisionError(ex)) {
                    return List.of(createRejectedGpuResult(
                            model,
                            gpu,
                            request,
                            rackLimitKw,
                            ex.getMessage()
                    ));
            }
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, ex.getMessage());
        }

        // Копия на нескольких серверах (TP внутри сервера, PP между ними) – её можно запустить на кластере.
        // В подборе (ALL) – все такие варианты наравне с обычными; иначе – только если в один сервер не влезло
        if (allowPipeline) {
            boolean anyFits = placements.stream().anyMatch(PlacementCalculation::fits);
            List<PlacementCalculation> pipeline = mode == PlacementMode.ALL
                    ? calculator.calculatePipelineVariants(input, MAX_PIPELINE_SERVERS)
                    : anyFits ? List.of() : java.util.stream.Stream.ofNullable(
                            calculator.calculatePipelinePlacement(input, MAX_PIPELINE_SERVERS)).toList();
            if (!pipeline.isEmpty()) {
                List<PlacementCalculation> merged = new ArrayList<>();
                if (anyFits) {
                    merged.addAll(placements);
                }
                merged.addAll(pipeline);
                placements = merged;
            }
        }

        return placements.stream()
                .map(placement -> toResult(request, model, gpu, settings, rackLimitKw, placement))
                .toList();
    }

    private MemoryCalculationResult toResult(MemoryCalculationRequest request, ModelParameters model, Gpu gpu,
            Map<String, BigDecimal> settings, BigDecimal rackLimitKw, PlacementCalculation placement) {
        List<MemoryCalculationResult.GpuPlacementAttemptDto> attempts = placement.attempts().stream().map(this::toAttemptDto).toList();
        MemoryCalculation selected = placement.selectedCalculation();

        if (selected == null) {
            return new MemoryCalculationResult(
                    model.name(),
                    gpu.getName(),
                    false,
                    null,
                    "не помещается",
                    placement.message(),
                    null,
                    null,
                    null,
                    null,
                    null,
                    null,
                    null,
                    null,
                    "не рассчитывается",
                    null,
                    "не рассчитывается",
                    null,
                    "нет данных",
                    null,
                    rackLimitKw,
                    "не рассчитывается",
                    attempts
            );
        }

        int gpuCount = selected.gpuCount();
        boolean memoryFits = selected.fits();
        String placementVerdict = memoryFits ? "помещается" : "не помещается";

        if (!memoryFits) {
            BigDecimal shortage = selected.freeBytes().abs();
            return new MemoryCalculationResult(
                    model.name(),
                    gpu.getName(),
                    false,
                    gpuCount,
                    placementVerdict,
                    placement.message(),
                    gb(selected.weightBytes()),
                    selected.kvBytesPerToken(),
                    gb(selected.totalKvBytes()),
                    gb(selected.requiredBytes()),
                    gb(selected.availableBytes()),
                    gb(selected.freeBytes()),
                    gb(shortage),
                    null,
                    "не рассчитывается",
                    null,
                    "не рассчитывается",
                    null,
                    "не рассчитывается",
                    null,
                    rackLimitKw,
                    "не рассчитывается",
                    attempts
            );
        }

        BigDecimal weightBytesPerElement = bytesPerElement(request.getWeightsPrecision());
        BigDecimal tflops = performanceForPrecision(gpu, request.getWeightsPrecision());
        BigDecimal cpuPowerW = setting("cpu_power_w", "270", settings);
        BigDecimal otherPowerKw = setting("other_server_power_kw", "0.36", settings);
        BigDecimal ttftK = setting("ttft_k", "1.0", settings);
        BigDecimal tpotK = setting("tpot_k", "1.0", settings);

        BigDecimal bandwidth = gpu.getMemoryBandwidthTbS() == null ? null : BigDecimal.valueOf(gpu.getMemoryBandwidthTbS());

        GpuPerformanceCalculator.Result performance;

        try {
            performance = performanceCalculator.calculate(
                    new GpuPerformanceCalculator.Input(
                            model.activeParametersCount(),
                            weightBytesPerElement,
                            selected.totalKvBytes(),
                            selected.tensorParallel(),
                            request.getSessions(),
                            request.getInputTokens(),
                            bandwidth,
                            tflops,
                            gpu.getPowerW() == null
                                    ? null
                                    : BigDecimal.valueOf(gpu.getPowerW()),
                            cpuPowerW,
                            otherPowerKw,
                            ttftK,
                            tpotK
                    )
            );
        } catch (IllegalArgumentException ex) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, ex.getMessage());
        }

        BigDecimal tpotMs = performance.tpotSeconds() == null ? null : performance.tpotSeconds().multiply(THOUSAND, MC);
        BigDecimal ttftSeconds = performance.ttftSeconds();
        BigDecimal outputTokensPerSecond = performance.outputTokensPerSecond();
        int stages = selected.pipelineStages();
        if (stages > 1) {
            // Серверы копии работают по очереди: каждый токен проходит все, между ними – сеть
            PipelineNetwork network = pipelineNetwork(model, request, stages, settings);
            if (tpotMs != null) {
                tpotMs = tpotMs.add(network.decodeMs(), MC);
                outputTokensPerSecond = BigDecimal.valueOf(request.getSessions())
                        .multiply(THOUSAND, MC).divide(tpotMs, MC);
            }
            if (ttftSeconds != null) {
                ttftSeconds = ttftSeconds.add(network.prefillMs().divide(THOUSAND, MC), MC);
            }
        }
        BigDecimal serverPowerKw = performance.serverPowerKw();

        String tpotStatus;
        String ttftStatus;

        List<String> rejectionReasons = new ArrayList<>();

        if (tpotMs == null) {
            tpotStatus = "нет данных";
            rejectionReasons.add("TPOT невозможно оценить: отсутствуют данные о пропускной способности памяти GPU");
        } else {
            tpotStatus = tpotMs.compareTo(request.getTargetTpotMs()) <= 0 ? "укладывается" : "не укладывается";

            if ("не укладывается".equals(tpotStatus)) {
                rejectionReasons.add("TPOT превышает допустимое значение: рассчитано " + tpotMs.setScale(3, RoundingMode.HALF_UP) + " мс, допустимо " + request.getTargetTpotMs() + " мс");
            }
        }

        if (ttftSeconds == null) {
            ttftStatus = "нет данных";
            rejectionReasons.add("TTFT невозможно оценить: отсутствуют данные о производительности GPU для выбранной точности"
            );
        } else {
            ttftStatus = ttftSeconds.compareTo(request.getTargetTtftSeconds()) <= 0 ? "укладывается" : "не укладывается";
            if ("не укладывается".equals(ttftStatus)) {
                BigDecimal actualTtftMs = ttftSeconds.multiply(THOUSAND, MC);
                BigDecimal targetTtftMs = request.getTargetTtftSeconds().multiply(THOUSAND, MC);
                rejectionReasons.add("TTFT превышает допустимое значение: рассчитано " + actualTtftMs.setScale(3, RoundingMode.HALF_UP) + " мс, допустимо " + targetTtftMs.setScale(3, RoundingMode.HALF_UP) + " мс");
            }
        }
        String speedStatus = tpotMs == null || ttftSeconds == null ? "нет данных" : "оценка";
        String rackPowerStatus;

        if (serverPowerKw == null) {
            rackPowerStatus = "нет данных";
        } else {
            rackPowerStatus = serverPowerKw.compareTo(rackLimitKw) <= 0 ? "в пределах" : "превышает";
        }

        String message = placement.message();

        if (memoryFits && selected.freeBytes().compareTo(BILLION) < 0) {
            message += " ВНИМАНИЕ: запас видеопамяти меньше 1 ГБ. Рекомендуется дополнительная проверка конфигурации.";
        }

        boolean candidateFits = memoryFits;

        if (!rejectionReasons.isEmpty()) {
            message += " Замечания по производительности: " + String.join("; ", rejectionReasons) + ".";
        }

        BigDecimal shortage = selected.freeBytes().signum() < 0 ? selected.freeBytes().abs() : BigDecimal.ZERO;

        return new MemoryCalculationResult(
                model.name(),
                gpu.getName(),
                candidateFits,
                gpuCount,
                placementVerdict,
                message,
                gb(selected.weightBytes()),
                selected.kvBytesPerToken(),
                gb(selected.totalKvBytes()),
                gb(selected.requiredBytes()),
                gb(selected.availableBytes()),
                gb(selected.freeBytes()),
                gb(shortage),
                tpotMs == null
                        ? null
                        : tpotMs.setScale(
                                3,
                                RoundingMode.HALF_UP
                        ),
                tpotStatus,
                ttftSeconds == null
                        ? null
                        : ttftSeconds.setScale(
                                5,
                                RoundingMode.HALF_UP
                        ),
                ttftStatus,
                outputTokensPerSecond == null
                        ? null
                        : outputTokensPerSecond.setScale(
                                2,
                                RoundingMode.HALF_UP
                        ),
                speedStatus,
                serverPowerKw == null
                        ? null
                        : serverPowerKw.setScale(
                                3,
                                RoundingMode.HALF_UP
                        ),
                rackLimitKw,
                rackPowerStatus,
                attempts,
                stages
        );
    }

    record PipelineNetwork(BigDecimal prefillMs, BigDecimal decodeMs) {}

    /**
     * Сеть между серверами копии – та же оценка, что у теста на кластере (StandJobService.previewCluster):
     * на каждом из (PP − 1) переходов задержка плюс передача активаций всех сессий в BF16.
     * Скорость и задержка сети берутся из настроек.
     */
    PipelineNetwork pipelineNetwork(ModelParameters model, MemoryCalculationRequest request, int stages,
            Map<String, BigDecimal> settings) {
        BigDecimal gbps = setting("cluster_network_gbps", "100", settings);
        BigDecimal latencyMs = setting("cluster_network_latency_us", "10", settings).divide(THOUSAND, MC);
        BigDecimal hops = BigDecimal.valueOf(stages - 1L);
        BigDecimal bytes = BigDecimal.valueOf(2L * model.attentionHeads() * model.headSize() * request.getSessions());
        // байты → биты, Гбит/с → бит/мс
        BigDecimal transmitMs = gbps.signum() <= 0 ? BigDecimal.ZERO
                : bytes.multiply(BigDecimal.valueOf(8)).divide(gbps.multiply(new BigDecimal("1000000")), MC);
        return new PipelineNetwork(
                hops.multiply(latencyMs.add(transmitMs.multiply(BigDecimal.valueOf(request.getInputTokens()), MC)), MC),
                hops.multiply(latencyMs.add(transmitMs), MC));
    }

    private boolean isGpuPrecisionError(IllegalArgumentException ex) {
        String message = ex.getMessage();
        if (message == null) {
                return false;
        }
        return message.contains("Карта не поддерживает точность") || message.contains("В каталоге GPU не указаны поддерживаемые точности");
    }

    private MemoryCalculationResult createRejectedGpuResult(ModelParameters model, Gpu gpu, MemoryCalculationRequest request, BigDecimal rackLimitKw, String reason) {

        return new MemoryCalculationResult(
                model.name(),
                gpu.getName(),

                false,
                null,
                "не поддерживается",
                reason,

                null,
                null,
                null,
                null,
                null,
                null,
                null,

                null,
                "не рассчитывается",
                null,
                "не рассчитывается",
                null,
                "нет данных",

                null,
                rackLimitKw,
                "не рассчитывается",

                List.of()
        );
    }

    public Integer calculateMaxFittingContext(MemoryCalculationRequest originalRequest, AiModel model, Gpu gpu, Map<String, BigDecimal> settings) {
        if (model == null || gpu == null) {
            return null;
        }

        int maxContext = model.getMaxContextTokens();

        if (maxContext <= 0) {
            return null;
        }

        int originalInput = originalRequest.getInputTokens();
        int originalOutput = originalRequest.getOutputTokens();

        long originalTotal = (long) originalInput + originalOutput;

        if (originalTotal <= 0) {
            return null;
        }

        BigDecimal inputRatio = BigDecimal.valueOf(originalInput)
                .divide(
                        BigDecimal.valueOf(originalTotal),
                        12,
                        RoundingMode.HALF_UP
                );

        int left = 1;
        int right = maxContext;
        int best = 0;

        while (left <= right) {
            int total = left + (right - left) / 2;

            int inputTokens = BigDecimal.valueOf(total)
                    .multiply(inputRatio)
                    .setScale(0, RoundingMode.DOWN)
                    .intValue();

            int outputTokens = total - inputTokens;

            MemoryCalculationRequest testRequest = new MemoryCalculationRequest();

            testRequest.setModelId(originalRequest.getModelId());
            testRequest.setCardsPerServer(originalRequest.getCardsPerServer());
            testRequest.setSessions(originalRequest.getSessions());
            testRequest.setInputTokens(inputTokens);
            testRequest.setOutputTokens(outputTokens);
            testRequest.setContextTokens(total);
            testRequest.setWeightsPrecision(originalRequest.getWeightsPrecision());
            testRequest.setKvPrecision(originalRequest.getKvPrecision());
            testRequest.setTargetTtftSeconds(originalRequest.getTargetTtftSeconds());
            testRequest.setTargetTpotMs(originalRequest.getTargetTpotMs());

            MemoryCalculationResult result;

            try {
                ModelParameters parameters = new ModelParameters(
                        model.getName(),
                        BigDecimal.valueOf(model.getParamsMrd())
                                .multiply(BILLION),
                        model.getActiveParamsMrd() == null
                                ? BigDecimal.valueOf(model.getParamsMrd())
                                        .multiply(BILLION)
                                : BigDecimal.valueOf(model.getActiveParamsMrd())
                                        .multiply(BILLION),
                        kvLayersCount(model),
                        model.getAttentionHeads(),
                        model.getKvHeads(),
                        model.getHeadSize(),
                        maxContext,
                        model.getLayersCount()
                );

                result = calculateForGpu(
                        testRequest,
                        parameters,
                        gpu,
                        settings == null ? Map.of() : settings
                );

            } catch (Exception exception) {
                result = null;
            }

            if (result != null && result.fits()) {
                best = total;
                left = total + 1;
            } else {
                right = total - 1;
            }
        }

        return best == 0 ? null : best;
    }

    @Transactional(readOnly = true)
    public GpuComparisonResult calculateAll(MemoryCalculationRequest request) {
        return calculateAll(request, null);
    }

    @Transactional(readOnly = true)
    public GpuComparisonResult calculateAll(MemoryCalculationRequest request, Map<String, BigDecimal> settings) {
        ModelParameters model = resolveModelParameters(request);

        List<Gpu> gpus = gpuRepository.findAll();

        if (gpus.isEmpty()) {
                throw new ResponseStatusException(HttpStatus.NOT_FOUND, "В каталоге нет видеокарт для расчёта");
        }

        List<MemoryCalculationResult> results = gpus.stream()
                .map(gpu -> calculateForGpu(
                        request,
                        model,
                        gpu,
                        settings
                ))
                .toList();

        int suitableCount = (int) results.stream()
                .filter(MemoryCalculationResult::fits)
                .count();

        return new GpuComparisonResult(
                model.name(),
                gpus.size(),
                suitableCount,
                results
        );
    }

    private ModelParameters resolveModelParameters(MemoryCalculationRequest request) {

        if (request.getModelId() != null) {

            AiModel model = modelRepository
                    .findById(request.getModelId())
                    .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Модель не найдена"));

            if (model.getParamsMrd() == null
                    || model.getLayersCount() == null
                    || model.getAttentionHeads() == null
                    || model.getKvHeads() == null
                    || model.getHeadSize() == null
                    || model.getMaxContextTokens() == null) {

                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "В каталоге модели заполнены не все необходимые характеристики");
            }

            ensureModelPrecision(
                    model,
                    request.getWeightsPrecision()
            );

            return new ModelParameters(
                    model.getName(),
                    BigDecimal.valueOf(model.getParamsMrd())
                            .multiply(BILLION),
                    model.getActiveParamsMrd() == null
                            ? BigDecimal.valueOf(model.getParamsMrd())
                                    .multiply(BILLION)
                            : BigDecimal.valueOf(model.getActiveParamsMrd())
                                    .multiply(BILLION),
                    kvLayersCount(model),
                    model.getAttentionHeads(),
                    model.getKvHeads(),
                    model.getHeadSize(),
                    model.getMaxContextTokens(),
                    model.getLayersCount()
            );
        }

        if (request.getParamsMrd() == null
                || request.getLayersCount() == null
                || request.getAttentionHeads() == null
                || request.getKvHeads() == null
                || request.getHeadSize() == null
                || request.getMaxContextTokens() == null) {

            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Для ручного ввода модели необходимо указать: число параметров, число слоёв, головы внимания, KV-головы, размер головы и максимальный контекст");
        }

        if (request.getParamsMrd().compareTo(new BigDecimal("0.1")) < 0 || request.getParamsMrd().compareTo(MAX_PARAMS_MRD) > 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Количество параметров должно быть от 0,1 до 2000 млрд");
        }

        return new ModelParameters(
                request.getModelName() == null
                        || request.getModelName().isBlank()
                        ? "Модель (ручной ввод)"
                        : request.getModelName().trim(),
                request.getParamsMrd().multiply(BILLION),
                request.getParamsMrd().multiply(BILLION),
                request.getLayersCount(),
                request.getAttentionHeads(),
                request.getKvHeads(),
                request.getHeadSize(),
                request.getMaxContextTokens()
        );
    }

    private MemoryCalculationResult.GpuPlacementAttemptDto toAttemptDto(
            MemoryCalculation calculation) {

        if (!calculation.divisible()) {
            return new MemoryCalculationResult.GpuPlacementAttemptDto(
                    calculation.gpuCount(),
                    false,
                    calculation.divisionError(),
                    false,
                    null,
                    null,
                    null,
                    calculation.message()
            );
        }

        BigDecimal shortage = calculation.freeBytes().signum() < 0
                        ? calculation.freeBytes().abs()
                        : BigDecimal.ZERO;

        return new MemoryCalculationResult.GpuPlacementAttemptDto(
                calculation.gpuCount(),
                true,
                null,
                calculation.fits(),
                gb(calculation.requiredBytes()),
                gb(calculation.availableBytes()),
                gb(shortage),
                calculation.message()
        );
    }

    public GpuComparisonResult calculateSnapshot(MemoryCalculationRequest request, AiModel model, List<Gpu> gpus, Map<String, BigDecimal> settings) {
        return calculateSnapshot(request, model, gpus, settings, false);
    }

    public GpuComparisonResult calculateSnapshotVariants(MemoryCalculationRequest request, AiModel model, List<Gpu> gpus, Map<String, BigDecimal> settings) {
        // Подбор применяет либо поправку по тестам к исходной формуле, либо коэффициент из настроек.
        Map<String, BigDecimal> formulaSettings = new java.util.HashMap<>(settings == null ? Map.of() : settings);
        formulaSettings.remove("ttft_k");
        formulaSettings.remove("tpot_k");
        return calculateSnapshot(request, model, gpus, formulaSettings, true);
    }

    private GpuComparisonResult calculateSnapshot(MemoryCalculationRequest request, AiModel model, List<Gpu> gpus,
            Map<String, BigDecimal> settings, boolean includeGpuVariants) {

        if (model == null) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "В снимке отсутствует модель");
        }

        if (gpus == null || gpus.isEmpty()) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "В снимке отсутствует каталог GPU");
        }

        if (model.getParamsMrd() == null
                || model.getLayersCount() == null
                || model.getAttentionHeads() == null
                || model.getKvHeads() == null
                || model.getHeadSize() == null
                || model.getMaxContextTokens() == null) {

                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "В снимке отсутствуют характеристики модели");
        }

        ensureModelPrecision(model, request.getWeightsPrecision());

        ModelParameters parameters = new ModelParameters(
                model.getName(),
                BigDecimal.valueOf(model.getParamsMrd())
                        .multiply(BILLION),
                model.getActiveParamsMrd() == null
                        ? BigDecimal.valueOf(model.getParamsMrd())
                                .multiply(BILLION)
                        : BigDecimal.valueOf(model.getActiveParamsMrd())
                                .multiply(BILLION),
                kvLayersCount(model),
                model.getAttentionHeads(),
                model.getKvHeads(),
                model.getHeadSize(),
                model.getMaxContextTokens(),
                model.getLayersCount()
        );

        List<MemoryCalculationResult> results = gpus.stream()
                .flatMap(gpu -> calculateForGpu(
                        request,
                        parameters,
                        gpu,
                        settings == null ? Map.of() : settings,
                        includeGpuVariants ? PlacementMode.ALL : PlacementMode.FIRST,
                        true
                ).stream())
                .toList();

        int suitableCount = (int) results.stream()
                .filter(MemoryCalculationResult::fits)
                .map(MemoryCalculationResult::gpuName)
                .distinct()
                .count();

        return new GpuComparisonResult(
                model.getName(),
                gpus.size(),
                suitableCount,
                results
        );
    }

    private BigDecimal setting(String key, String fallback, Map<String, BigDecimal> overrides) {

        if (overrides != null) {
            BigDecimal value = overrides.get(key);
            return value != null ? value : new BigDecimal(fallback);
        }

        SettingsVersion version = settingsVersionRepository.findTopByOrderByVersionNumberDesc().orElse(null);

        if (version != null) {
            BigDecimal value = settingValueRepository
                    .findAllBySettingsVersionId(version.getId())
                    .stream()
                    .filter(item -> item.getSettingKey().equals(key))
                    .map(SettingValue::getValue)
                    .findFirst()
                    .orElse(null);

            if (value != null) {
                return value;
            }
        }

        return settingRepository.findById(key).map(item -> item.getSettingValue()).orElse(new BigDecimal(fallback));
    }

    private BigDecimal decimal(Double value) {
        return value == null ? null : BigDecimal.valueOf(value);
    }

    private BigDecimal gb(BigDecimal bytes) {
        return bytes.divide(BILLION, 6, RoundingMode.HALF_UP);
    }

    private BigDecimal bytesPerElement(String precision) {
        return switch (normalize(precision)) {
            case "FP16", "BF16" -> new BigDecimal("2");
            case "FP8", "INT8" -> BigDecimal.ONE;
            // INT4 – веса, сжатые AWQ или GPTQ; NVFP4 – 4-битный формат NVIDIA Blackwell
            case "FP4", "NVFP4", "INT4" -> new BigDecimal("0.5");

            default -> throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Неизвестная точность: " + precision);
        };
    }

    private BigDecimal performanceForPrecision(Gpu gpu, String precision) {
        return switch (normalize(precision)) {
            case "FP16", "BF16" ->
                    decimal(gpu.getTflopsFp16());

            case "FP8" ->
                    decimal(gpu.getTflopsFp8());

            // INT8 – целочисленные ядра, скорость своя (у A100 FP8 нет, у Blackwell Ultra INT8 медленнее)
            case "INT8" ->
                    decimal(gpu.getTopsInt8());

            case "FP4", "NVFP4" ->
                    decimal(gpu.getTflopsFp4());

            // AWQ и GPTQ сжимают только веса: перед умножением они распаковываются, считается в FP16 (W4A16)
            case "INT4" ->
                    decimal(gpu.getTflopsFp16());

            default -> null;
        };
    }

    private void ensureModelPrecision(AiModel model, String requested) {

        if (requested == null || requested.isBlank()) {
            throw new ResponseStatusException( HttpStatus.BAD_REQUEST, "Не указана точность весов");
        }

        if (model.getPrecisions() == null || model.getPrecisions().isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "В каталоге не указаны поддерживаемые точности модели");
        }

        Set<String> available = Arrays.stream(PRECISION_SPLIT.split(model.getPrecisions()))
                .map(this::normalize)
                .filter(value -> !value.isBlank())
                .collect(Collectors.toSet());

        if (!PrecisionSupport.modelOffers(available, normalize(requested))) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Модель не поддерживает точность весов " + requested);
        }
    }

    private String normalize(String value) {
        if (value == null) {
            return "";
        }
        return value.toUpperCase(Locale.ROOT)
                .replace("16 БИТ", "FP16")
                .replace("16BIT", "FP16")
                .replace("8 БИТ", "FP8")
                .replace("8BIT", "FP8")
                .replace(" ", "");
    }

    @Transactional(readOnly = true)
    public Map<String, BigDecimal> loadCurrentSettings() {
        Map<String, BigDecimal> map = new java.util.HashMap<>();
        settingRepository.findAll().forEach(item -> {
            if (item.getSettingKey() != null && item.getSettingValue() != null) {
                map.put(item.getSettingKey(), item.getSettingValue());
            }
        });
        SettingsVersion version = settingsVersionRepository.findTopByOrderByVersionNumberDesc().orElse(null);
        if (version != null) {
            for (SettingValue sv : settingValueRepository.findAllBySettingsVersionId(version.getId())) {
                if (sv.getSettingKey() != null && sv.getValue() != null) {
                    map.put(sv.getSettingKey(), sv.getValue());
                }
            }
        }
        return map;
    }

    @Transactional(readOnly = true)
    public MemoryCalculationResult calculateForModelAndGpu(MemoryCalculationRequest request, AiModel model, Gpu gpu) {
        return calculateForModelAndGpu(request, model, gpu, loadCurrentSettings());
    }

    public MemoryCalculationResult calculateForModelAndGpu(
            MemoryCalculationRequest request,
            AiModel model,
            Gpu gpu,
            Map<String, BigDecimal> settings
    ) {
        if (model == null || gpu == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Модель и GPU должны быть указаны");
        }
        if (model.getParamsMrd() == null
                || model.getLayersCount() == null
                || model.getAttentionHeads() == null
                || model.getKvHeads() == null
                || model.getHeadSize() == null
                || model.getMaxContextTokens() == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "В каталоге модели заполнены не все необходимые характеристики");
        }
        String effectivePrecision = resolveModelPrecision(model, request.getWeightsPrecision());
        MemoryCalculationRequest calculationRequest = copyRequestWithWeightsPrecision(request, effectivePrecision);

        ModelParameters parameters = new ModelParameters(
                model.getName(),
                BigDecimal.valueOf(model.getParamsMrd()).multiply(BILLION),
                model.getActiveParamsMrd() == null
                        ? BigDecimal.valueOf(model.getParamsMrd()).multiply(BILLION)
                        : BigDecimal.valueOf(model.getActiveParamsMrd()).multiply(BILLION),
                kvLayersCount(model),
                model.getAttentionHeads(),
                model.getKvHeads(),
                model.getHeadSize(),
                model.getMaxContextTokens(),
                model.getLayersCount()
        );
        return calculateForGpu(calculationRequest, parameters, gpu, settings, PlacementMode.CATALOG, false).getFirst();
    }

    private String resolveModelPrecision(AiModel model, String requested) {
        if (requested == null || requested.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Не указана точность весов");
        }
        if (model.getPrecisions() == null || model.getPrecisions().isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "В каталоге не указаны поддерживаемые точности модели");
        }

        Set<String> available = Arrays.stream(PRECISION_SPLIT.split(model.getPrecisions())).map(this::normalize).filter(value -> !value.isBlank()).collect(Collectors.toSet());
        String normalizedRequested = normalize(requested);

        if (available.contains(normalizedRequested)) {
            return normalizedRequested;
        }
        if ("FP16".equals(normalizedRequested) && available.contains("BF16")) {
            return "BF16";
        }
        if ("BF16".equals(normalizedRequested) && available.contains("FP16")) {
            return "FP16";
        }
        // FP8 из 16-битных весов движок делает сам при запуске
        if ("FP8".equals(normalizedRequested) && PrecisionSupport.quantizableToFp8(available)) {
            return "FP8";
        }
        throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Модель не поддерживает точность весов " + requested + ". Доступные точности: " + String.join(", ", available));
    }

    private MemoryCalculationRequest copyRequestWithWeightsPrecision(MemoryCalculationRequest source, String weightsPrecision) {
        MemoryCalculationRequest copy = new MemoryCalculationRequest();

        copy.setModelId(source.getModelId());
        copy.setModelName(source.getModelName());
        copy.setParamsMrd(source.getParamsMrd());
        copy.setLayersCount(source.getLayersCount());
        copy.setAttentionHeads(source.getAttentionHeads());
        copy.setKvHeads(source.getKvHeads());
        copy.setHeadSize(source.getHeadSize());
        copy.setMaxContextTokens(source.getMaxContextTokens());
        copy.setCardsPerServer(source.getCardsPerServer());
        copy.setSessions(source.getSessions());
        copy.setInputTokens(source.getInputTokens());
        copy.setOutputTokens(source.getOutputTokens());
        copy.setContextTokens(source.getContextTokens());
        copy.setWeightsPrecision(weightsPrecision);
        copy.setKvPrecision(source.getKvPrecision());
        copy.setTargetTtftSeconds(source.getTargetTtftSeconds());
        copy.setTargetTpotMs(source.getTargetTpotMs());

        return copy;
    }

    private int kvLayersCount(AiModel model) {
        return model.getFullAttentionLayersCount() != null ? model.getFullAttentionLayersCount() : model.getLayersCount();
    }

    /** layersCount – слои с KV-кэшем (у гибридной модели только с полным вниманием), totalLayersCount – все. */
    private record ModelParameters(
            String name,
            BigDecimal parametersCount,
            BigDecimal activeParametersCount,
            int layersCount,
            int attentionHeads,
            int kvHeads,
            int headSize,
            int maxContextTokens,
            int totalLayersCount
    ) {
        ModelParameters(String name, BigDecimal parametersCount, BigDecimal activeParametersCount, int layersCount,
                int attentionHeads, int kvHeads, int headSize, int maxContextTokens) {
            this(name, parametersCount, activeParametersCount, layersCount, attentionHeads, kvHeads, headSize,
                    maxContextTokens, layersCount);
        }
    }
}
