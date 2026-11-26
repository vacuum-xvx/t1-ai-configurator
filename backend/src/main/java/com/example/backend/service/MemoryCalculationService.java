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
import java.util.stream.Collectors;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import com.example.backend.calculator.GpuMemoryCalculator;
import com.example.backend.calculator.GpuMemoryCalculator.PlacementCalculation;
import com.example.backend.calculator.GpuPerformanceCalculator;
import com.example.backend.calculator.MemoryCalculation;
import com.example.backend.calculator.MemoryCalculationInput;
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
@Transactional(readOnly = true)
public class MemoryCalculationService {

    private static final BigDecimal BILLION = new BigDecimal("1000000000");
    private static final BigDecimal THOUSAND = new BigDecimal("1000");
    private static final BigDecimal MAX_PARAMS_MRD = new BigDecimal("2000");
    private static final MathContext MC = MathContext.DECIMAL128;

    private final AiModelRepository modelRepository;
        private final GpuRepository gpuRepository;
        private final SettingRepository settingRepository;
        private final SettingValueRepository settingValueRepository;
        private final SettingsVersionRepository settingsVersionRepository;

    private final GpuMemoryCalculator calculator = new GpuMemoryCalculator();

    private final GpuPerformanceCalculator performanceCalculator = new GpuPerformanceCalculator();

        private MemoryCalculationResult calculateForGpu(
                MemoryCalculationRequest request,
                ModelParameters model,
                Gpu gpu,
                Map<String, BigDecimal> settings) {

        // Проверяем архитектурные параметры.
        if (model.layersCount() <= 0
                || model.attentionHeads() <= 0
                || model.kvHeads() <= 0
                || model.headSize() <= 0) {

            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Архитектурные параметры модели должны быть больше нуля"
            );
        }

        // Проверяем длину контекста.
        // Суммарная длина входа и ответа не должна превышать
        // максимальный контекст, поддерживаемый моделью.
        long totalTokens = (long) request.getInputTokens()
                + request.getOutputTokens();

        if (totalTokens > model.maxContextTokens()) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Суммарная длина входа и ответа (" + totalTokens
                            + " токенов) превышает максимальный контекст модели ("
                            + model.maxContextTokens() + " токенов)"
            );
        }

        // Дополнительно проверяем заданный пользователем контекст.
        if (totalTokens > request.getContextTokens()) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Суммарная длина входа и ответа (" + totalTokens
                            + " токенов) превышает заданный контекст ("
                            + request.getContextTokens() + " токенов)"
            );
        }

        if (request.getContextTokens() > model.maxContextTokens()) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Заданный контекст (" + request.getContextTokens()
                            + " токенов) превышает максимальный контекст модели ("
                            + model.maxContextTokens() + " токенов)"
            );
        }

        // Читаем настройки сервера.
        BigDecimal reserve = setting("activation_runtime_reserve", "1.2", settings);

        BigDecimal memoryShare = setting("card_memory_share", "0.9", settings);

        BigDecimal cpuPowerW = setting("cpu_power_w", "270", settings);

        BigDecimal otherPowerKw = setting("other_server_power_kw", "0.36", settings);

        BigDecimal rackLimitKw = setting("rack_power_limit_kw", "8", settings);

        BigDecimal ttftK = setting("ttft_k", "1.0", settings);

        BigDecimal tpotK = setting("tpot_k", "1.0", settings);

        // Формируем входные данные для калькулятора памяти.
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
                memoryShare
        );

        // Подбираем количество GPU по объёму памяти.
        PlacementCalculation placement;

        try {
                placement = calculator.calculatePlacement(input);

                } catch (IllegalArgumentException ex) {

                if (isGpuPrecisionError(ex)) {
                        return createRejectedGpuResult(
                                model,
                                gpu,
                                request,
                                rackLimitKw,
                                ex.getMessage()
                        );
                }

                throw new ResponseStatusException(
                        HttpStatus.BAD_REQUEST,
                        ex.getMessage()
                );
        }

        List<MemoryCalculationResult.GpuPlacementAttemptDto> attempts =
                placement.attempts().stream()
                        .map(this::toAttemptDto)
                        .toList();

        MemoryCalculation selected =
                placement.selectedCalculation();

        // Если нет ни одного допустимого варианта размещения,
        // производительность по выбранному числу GPU не рассчитываем.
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

        // Берём число GPU, выбранное калькулятором памяти.
        // Даже если модель не помещается, selected содержит
        // последний допустимый вариант для оценки нехватки памяти.
        int gpuCount = selected.gpuCount();

        // Рассчитываем размер одного элемента весов.
        BigDecimal weightBytesPerElement =
                bytesPerElement(request.getWeightsPrecision());

        // Получаем TFLOPS для выбранной точности.
        // Если данных нет, TTFT будет "нет данных".
        BigDecimal tflops =
                performanceForPrecision(
                        gpu,
                        request.getWeightsPrecision()
                );

        // Проверяем пропускную способность памяти видеокарты.
        BigDecimal bandwidth =
                gpu.getMemoryBandwidthTbS() == null
                        ? null
                        : BigDecimal.valueOf(
                                gpu.getMemoryBandwidthTbS()
                        );

        // Рассчитываем производительность и питание.
        GpuPerformanceCalculator.Result performance;

        try {
            performance = performanceCalculator.calculate(
                    new GpuPerformanceCalculator.Input(
                            model.activeParametersCount(),
                            weightBytesPerElement,
                            selected.totalKvBytes(),
                            gpuCount,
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
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    ex.getMessage()
            );
        }

        // Переводим TPOT из секунд в миллисекунды.
        BigDecimal tpotMs =
                performance.tpotSeconds() == null
                        ? null
                        : performance.tpotSeconds()
                                .multiply(THOUSAND, MC);

        BigDecimal ttftSeconds = performance.ttftSeconds();

        BigDecimal outputTokensPerSecond =
                performance.outputTokensPerSecond();

        BigDecimal serverPowerKw = performance.serverPowerKw();

        // Сравниваем расчётные значения с пользовательскими нормами.
        String tpotStatus;
        String ttftStatus;

        List<String> rejectionReasons = new ArrayList<>();

        if (tpotMs == null) {
            tpotStatus = "нет данных";
            rejectionReasons.add(
                    "TPOT невозможно оценить: отсутствуют данные "
                            + "о пропускной способности памяти GPU"
            );
        } else {
            tpotStatus =
                    tpotMs.compareTo(request.getTargetTpotMs()) <= 0
                            ? "укладывается"
                            : "не укладывается";

            if ("не укладывается".equals(tpotStatus)) {
                rejectionReasons.add(
                        "TPOT превышает допустимое значение: рассчитано "
                                + tpotMs.setScale(3, RoundingMode.HALF_UP)
                                + " мс, допустимо "
                                + request.getTargetTpotMs()
                                + " мс"
                );
            }
        }

        if (ttftSeconds == null) {
            ttftStatus = "нет данных";
            rejectionReasons.add(
                    "TTFT невозможно оценить: отсутствуют данные "
                            + "о производительности GPU для выбранной точности"
            );
        } else {
            ttftStatus =
                    ttftSeconds.compareTo(
                            request.getTargetTtftSeconds()
                    ) <= 0
                            ? "укладывается"
                            : "не укладывается";

            if ("не укладывается".equals(ttftStatus)) {
                BigDecimal actualTtftMs =
                        ttftSeconds.multiply(THOUSAND, MC);

                BigDecimal targetTtftMs =
                        request.getTargetTtftSeconds()
                                .multiply(THOUSAND, MC);

                rejectionReasons.add(
                        "TTFT превышает допустимое значение: рассчитано "
                                + actualTtftMs.setScale(
                                        3, RoundingMode.HALF_UP
                                )
                                + " мс, допустимо "
                                + targetTtftMs.setScale(
                                        3, RoundingMode.HALF_UP
                                )
                                + " мс"
                );
            }
        }

        // Оценка скорости доступна только при наличии обеих задержек.
        String speedStatus =
                tpotMs == null || ttftSeconds == null
                        ? "нет данных"
                        : "оценка";

        // Проверяем мощность сервера относительно лимита стойки.
        String rackPowerStatus;

        if (serverPowerKw == null) {
            rackPowerStatus = "нет данных";
        } else {
            rackPowerStatus =
                    serverPowerKw.compareTo(rackLimitKw) <= 0
                            ? "в пределах"
                            : "превышает";
        }

        // Формируем вердикт по памяти.
        boolean memoryFits = selected.fits();

        String placementVerdict =
                memoryFits ? "помещается" : "не помещается";

        String message = placement.message();

        if (memoryFits && selected.freeBytes().compareTo(BILLION) < 0) {

            message += " ВНИМАНИЕ: запас видеопамяти меньше 1 ГБ. Рекомендуется дополнительная проверка конфигурации.";
        }

        // Если нарушена хотя бы одна норма производительности
        // или отсутствуют необходимые данные, GPU не считается подходящей.
        boolean candidateFits = memoryFits;

        if (!rejectionReasons.isEmpty()) {
            message += " Замечания по производительности: " + String.join("; ", rejectionReasons) + ".";
        }

        // Формируем итоговый ответ API.
        BigDecimal shortage =
                selected.freeBytes().signum() < 0
                        ? selected.freeBytes().abs()
                        : BigDecimal.ZERO;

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
                attempts
        );
    }

        /**
         * Проверяет, связана ли ошибка с неподдерживаемой точностью GPU.
         */
        private boolean isGpuPrecisionError(IllegalArgumentException ex) {

        String message = ex.getMessage();

        if (message == null) {
                return false;
        }

        return message.contains("Карта не поддерживает точность")
                || message.contains(
                        "В каталоге GPU не указаны поддерживаемые точности"
                );
        }

        /**
         * Создаёт результат отклонения конкретной видеокарты.
         * Ошибка одной GPU не должна останавливать сравнение остальных.
         */
        private MemoryCalculationResult createRejectedGpuResult(
                ModelParameters model,
                Gpu gpu,
                MemoryCalculationRequest request,
                BigDecimal rackLimitKw,
                String reason) {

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

    /**
     * Вычисляет максимальную суммарную длину входа и ответа,
     * которая помещается в видеопамять выбранной конфигурации.
     */
    public Integer calculateMaxFittingContext(
            MemoryCalculationRequest originalRequest,
            AiModel model,
            Gpu gpu,
            Map<String, BigDecimal> settings
    ) {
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

        // Сохраняем соотношение входных и выходных токенов.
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

            MemoryCalculationRequest testRequest =
                    new MemoryCalculationRequest();

            testRequest.setModelId(originalRequest.getModelId());
            testRequest.setCardsPerServer(originalRequest.getCardsPerServer());
            testRequest.setSessions(originalRequest.getSessions());

            testRequest.setInputTokens(inputTokens);
            testRequest.setOutputTokens(outputTokens);
            testRequest.setContextTokens(total);

            testRequest.setWeightsPrecision(
                    originalRequest.getWeightsPrecision()
            );
            testRequest.setKvPrecision(
                    originalRequest.getKvPrecision()
            );

            testRequest.setTargetTtftSeconds(
                    originalRequest.getTargetTtftSeconds()
            );
            testRequest.setTargetTpotMs(
                    originalRequest.getTargetTpotMs()
            );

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
                        model.getLayersCount(),
                        model.getAttentionHeads(),
                        model.getKvHeads(),
                        model.getHeadSize(),
                        maxContext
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

    public GpuComparisonResult calculateAll(
                MemoryCalculationRequest request) {

        return calculateAll(request, null);
        }

        /**
         * Выполняет расчёт по конкретной версии настроек.
         * Если settings == null, используется текущая версия настроек.
         * Если settings передана, текущая версия больше не запрашивается.
         */
        public GpuComparisonResult calculateAll(
                MemoryCalculationRequest request,
                Map<String, BigDecimal> settings) {

        ModelParameters model = resolveModelParameters(request);

        List<Gpu> gpus = gpuRepository.findAll();

        if (gpus.isEmpty()) {
                throw new ResponseStatusException(
                        HttpStatus.NOT_FOUND,
                        "В каталоге нет видеокарт для расчёта"
                );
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

    private ModelParameters resolveModelParameters(
            MemoryCalculationRequest request) {

        if (request.getModelId() != null) {

            AiModel model = modelRepository
                    .findById(request.getModelId())
                    .orElseThrow(() -> new ResponseStatusException(
                            HttpStatus.NOT_FOUND,
                            "Модель не найдена"
                    ));

            if (model.getParamsMrd() == null
                    || model.getLayersCount() == null
                    || model.getAttentionHeads() == null
                    || model.getKvHeads() == null
                    || model.getHeadSize() == null
                    || model.getMaxContextTokens() == null) {

                throw new ResponseStatusException(
                        HttpStatus.BAD_REQUEST,
                        "В каталоге модели заполнены не все необходимые характеристики"
                );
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
                    model.getLayersCount(),
                    model.getAttentionHeads(),
                    model.getKvHeads(),
                    model.getHeadSize(),
                    model.getMaxContextTokens()
            );
        }

        // При ручном вводе используем характеристики из запроса.
        if (request.getParamsMrd() == null
                || request.getLayersCount() == null
                || request.getAttentionHeads() == null
                || request.getKvHeads() == null
                || request.getHeadSize() == null
                || request.getMaxContextTokens() == null) {

            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Для ручного ввода модели необходимо указать: "
                            + "число параметров, число слоёв, "
                            + "головы внимания, KV-головы, "
                            + "размер головы и максимальный контекст"
            );
        }

        if (request.getParamsMrd().compareTo(
                new BigDecimal("0.1")) < 0
                || request.getParamsMrd().compareTo(
                        MAX_PARAMS_MRD) > 0) {

            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Количество параметров должно быть от 0,1 до 2000 млрд"
            );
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

    // Преобразование попытки размещения в DTO.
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

        BigDecimal shortage =
                calculation.freeBytes().signum() < 0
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

    public GpuComparisonResult calculateSnapshot(
                MemoryCalculationRequest request,
                AiModel model,
                List<Gpu> gpus,
                Map<String, BigDecimal> settings) {

        if (model == null) {
                throw new ResponseStatusException(
                        HttpStatus.BAD_REQUEST,
                        "В снимке отсутствует модель"
                );
        }

        if (gpus == null || gpus.isEmpty()) {
                throw new ResponseStatusException(
                        HttpStatus.BAD_REQUEST,
                        "В снимке отсутствует каталог GPU"
                );
        }

        if (model.getParamsMrd() == null
                || model.getLayersCount() == null
                || model.getAttentionHeads() == null
                || model.getKvHeads() == null
                || model.getHeadSize() == null
                || model.getMaxContextTokens() == null) {

                throw new ResponseStatusException(
                        HttpStatus.BAD_REQUEST,
                        "В снимке отсутствуют характеристики модели"
                );
        }

        ensureModelPrecision(
                model,
                request.getWeightsPrecision()
        );

        ModelParameters parameters = new ModelParameters(
                model.getName(),
                BigDecimal.valueOf(model.getParamsMrd())
                        .multiply(BILLION),
                model.getActiveParamsMrd() == null
                        ? BigDecimal.valueOf(model.getParamsMrd())
                                .multiply(BILLION)
                        : BigDecimal.valueOf(model.getActiveParamsMrd())
                                .multiply(BILLION),
                model.getLayersCount(),
                model.getAttentionHeads(),
                model.getKvHeads(),
                model.getHeadSize(),
                model.getMaxContextTokens()
        );

        List<MemoryCalculationResult> results = gpus.stream()
                .map(gpu -> calculateForGpu(
                        request,
                        parameters,
                        gpu,
                        settings == null ? Map.of() : settings
                ))
                .toList();

        int suitableCount = (int) results.stream()
                .filter(MemoryCalculationResult::fits)
                .count();

        return new GpuComparisonResult(
                model.getName(),
                gpus.size(),
                suitableCount,
                results
        );
        }

    // Чтение настройки из БД с запасным значением.
        private BigDecimal setting(
                String key,
                String fallback,
                Map<String, BigDecimal> overrides) {

        // Если карта настроек передана, используем только её.
        // Это обеспечивает воспроизводимость расчёта по снимку.
        if (overrides != null) {
                BigDecimal value = overrides.get(key);

                return value != null
                        ? value
                        : new BigDecimal(fallback);
        }

        // Если настройки не переданы, используем последнюю версию.
        SettingsVersion version = settingsVersionRepository
                .findTopByOrderByVersionNumberDesc()
                .orElse(null);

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

        // Совместимость со старой таблицей настроек.
        return settingRepository.findById(key)
                .map(item -> item.getSettingValue())
                .orElse(new BigDecimal(fallback));
        }

    private BigDecimal decimal(Double value) {
        return value == null
                ? null
                : BigDecimal.valueOf(value);
    }

    // Перевод байтов в десятичные гигабайты.
    private BigDecimal gb(BigDecimal bytes) {
        return bytes.divide(
                BILLION,
                6,
                RoundingMode.HALF_UP
        );
    }

    // Размер элемента в зависимости от точности.
    private BigDecimal bytesPerElement(String precision) {
        return switch (normalize(precision)) {
            case "FP16", "BF16" -> new BigDecimal("2");
            case "FP8", "INT8" -> BigDecimal.ONE;
            case "FP4" -> new BigDecimal("0.5");

            default -> throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Неизвестная точность: " + precision
            );
        };
    }

    // Производительность GPU для выбранной точности.
    // null означает, что соответствующих данных в каталоге нет.
    private BigDecimal performanceForPrecision(
            Gpu gpu,
            String precision) {

        return switch (normalize(precision)) {
            case "FP16", "BF16" ->
                    decimal(gpu.getTflopsFp16());

            case "FP8", "INT8" ->
                    decimal(gpu.getTflopsFp8());

            case "FP4" ->
                    decimal(gpu.getTflopsFp4());

            default -> null;
        };
    }

    private void ensureModelPrecision(
            AiModel model,
            String requested) {

        if (requested == null || requested.isBlank()) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Не указана точность весов"
            );
        }

        if (model.getPrecisions() == null
                || model.getPrecisions().isBlank()) {

            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "В каталоге не указаны поддерживаемые точности модели"
            );
        }

        Set<String> available = Arrays.stream(
                        model.getPrecisions().split("[,;/|\\s]+")
                )
                .map(this::normalize)
                .filter(value -> !value.isBlank())
                .collect(Collectors.toSet());

        if (!available.contains(normalize(requested))) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Модель не поддерживает точность весов " + requested
            );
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

    private record ModelParameters(
            String name,
            BigDecimal parametersCount,
            BigDecimal activeParametersCount,
            int layersCount,
            int attentionHeads,
            int kvHeads,
            int headSize,
            int maxContextTokens
    ) {}
}