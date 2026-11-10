package com.example.backend.service;

import java.math.BigDecimal;
import java.math.MathContext;
import java.math.RoundingMode;
import java.util.List;
import java.util.Locale;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import com.example.backend.calculator.GpuMemoryCalculator;
import com.example.backend.calculator.GpuMemoryCalculator.PlacementCalculation;
import com.example.backend.calculator.GpuPerformanceCalculator;
import com.example.backend.calculator.MemoryCalculation;
import com.example.backend.calculator.MemoryCalculationInput;
import com.example.backend.dto.MemoryCalculationRequest;
import com.example.backend.dto.MemoryCalculationResult;
import com.example.backend.entity.AiModel;
import com.example.backend.entity.Gpu;
import com.example.backend.repository.AiModelRepository;
import com.example.backend.repository.GpuRepository;
import com.example.backend.repository.SettingRepository;

import lombok.RequiredArgsConstructor;

@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class MemoryCalculationService {

    private static final BigDecimal BILLION = new BigDecimal("1000000000");

    private static final BigDecimal TRILLION = new BigDecimal("1000000000000");

    private static final BigDecimal THOUSAND = new BigDecimal("1000");

    private static final MathContext MC = MathContext.DECIMAL128;

    private final AiModelRepository modelRepository;
    private final GpuRepository gpuRepository;
    private final SettingRepository settingRepository;

    private final GpuMemoryCalculator calculator = new GpuMemoryCalculator();

    private final GpuPerformanceCalculator performanceCalculator = new GpuPerformanceCalculator();

    public MemoryCalculationResult calculate(MemoryCalculationRequest request) {

        // 1. Получаем модель и видеокарту из БД.

        AiModel model = modelRepository.findById(request.getModelId())
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.NOT_FOUND,
                        "Модель не найдена"
                ));

        Gpu gpu = gpuRepository.findById(request.getGpuId())
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.NOT_FOUND,
                        "Видеокарта не найдена"
                ));

        // 2. Проверяем архитектурные параметры модели.

        if (model.getLayersCount() == null
                || model.getAttentionHeads() == null
                || model.getKvHeads() == null
                || model.getHeadSize() == null) {

            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Для модели не заполнены архитектурные параметры: "
                            + "слои, головы внимания, KV-головы и размер головы"
            );
        }

        // 3. Проверяем длину контекста.

        if ((long) request.getInputTokens()
                + request.getOutputTokens()
                > request.getContextTokens()) {

            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Запрос и ответ вместе превышают длину контекста"
            );
        }

        if (model.getMaxContextTokens() == null
                || request.getContextTokens() > model.getMaxContextTokens()) {

            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Модель " + model.getName()
                            + " поддерживает контекст до "
                            + model.getMaxContextTokens() + " токенов"
            );
        }

        ensureModelPrecision(model, request.getWeightsPrecision());

        // 4. Читаем настройки сервера.

        BigDecimal reserve = setting("activation_runtime_reserve", "1.2");

        BigDecimal memoryShare = setting("card_memory_share", "0.92");

        BigDecimal cpuPowerW = setting("cpu_power_w", "270");

        BigDecimal otherPowerKw = setting("other_server_power_kw", "0.36");

        BigDecimal rackLimitKw = setting("rack_power_limit_kw", "8");

        // 5. Формируем входные данные для калькулятора памяти.

        MemoryCalculationInput input = new MemoryCalculationInput(
                BigDecimal.valueOf(model.getParamsMrd())
                        .multiply(BILLION),

                model.getLayersCount(),
                model.getAttentionHeads(),
                model.getKvHeads(),
                model.getHeadSize(),

                model.getMaxContextTokens(),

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

        // 6. Подбираем количество GPU по объёму памяти.

        PlacementCalculation placement;

        try {
            placement = calculator.calculatePlacement(input);
        } catch (IllegalArgumentException ex) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    ex.getMessage()
            );
        }

        List<MemoryCalculationResult.GpuPlacementAttemptDto> attempts =
                placement.attempts().stream()
                        .map(this::toAttemptDto)
                        .toList();

        MemoryCalculation selected = placement.selectedCalculation();

        // Если нет ни одного допустимого варианта размещения,
        // производительность по выбранному числу GPU не рассчитываем.

        if (selected == null) {
            return new MemoryCalculationResult(
                    model.getName(),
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
                    "оценка",

                    null,
                    rackLimitKw,
                    "не рассчитывается",

                    attempts
            );
        }

        // 7. Берём число GPU, выбранное калькулятором памяти.
        // Даже если модель не помещается, selected содержит
        // последний допустимый вариант для оценки нехватки памяти.

        int gpuCount = selected.gpuCount();

        // 8. Рассчитываем размер одного элемента весов.

        BigDecimal weightBytesPerElement = bytesPerElement(request.getWeightsPrecision());

        // 9. Получаем TFLOPS для выбранной точности.
        // Если данных нет, TTFT будет "нет данных".

        BigDecimal tflops = performanceForPrecision(gpu, request.getWeightsPrecision());

        // 10. Проверяем пропускную способность памяти видеокарты.

        BigDecimal bandwidth = gpu.getMemoryBandwidthTbS() == null
                ? null
                : BigDecimal.valueOf(gpu.getMemoryBandwidthTbS());

        // 11. Рассчитываем производительность и питание.

        GpuPerformanceCalculator.Result performance;

        try {
            performance = performanceCalculator.calculate(
                    new GpuPerformanceCalculator.Input(
                            input.parametersCount(),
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
                            otherPowerKw
                    )
            );
        } catch (IllegalArgumentException ex) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    ex.getMessage()
            );
        }

        // 12. Переводим TPOT из секунд в миллисекунды.

        BigDecimal tpotMs = performance.tpotSeconds() == null
                ? null
                : performance.tpotSeconds().multiply(THOUSAND, MC);

        BigDecimal ttftSeconds = performance.ttftSeconds();

        BigDecimal outputTokensPerSecond =
                performance.outputTokensPerSecond();

        BigDecimal serverPowerKw = performance.serverPowerKw();

        // 13. Сравниваем расчётные значения с требованиями.

        String tpotStatus;

        if (tpotMs == null) {
        tpotStatus = "нет данных";
        } else {
        tpotStatus = tpotMs.compareTo(request.getTargetTpotMs()) <= 0
                ? "укладывается"
                : "не укладывается";
        }

        String ttftStatus;

        if (ttftSeconds == null) {
        ttftStatus = "нет данных";
        } else {
        ttftStatus =
                ttftSeconds.compareTo(request.getTargetTtftSeconds()) <= 0
                        ? "укладывается"
                        : "не укладывается";
        }

        String speedStatus = outputTokensPerSecond == null
                ? "нет данных"
                : "оценка";

        // 14. Проверяем мощность сервера относительно лимита стойки.

        String rackPowerStatus;

        if (serverPowerKw == null) {
        rackPowerStatus = "нет данных";
        } else {
        rackPowerStatus = serverPowerKw.compareTo(rackLimitKw) <= 0
                ? "в пределах"
                : "превышает";
        }

        // 15. Формируем вердикт размещения.

        boolean memoryFits = selected.fits();

        String placementVerdict = memoryFits
                ? "помещается"
                : "не помещается";

        String message = placement.message();

        if (memoryFits && selected.freeBytes().compareTo(BILLION) < 0) {
        message += " ВНИМАНИЕ: запас видеопамяти меньше 1 ГБ. "
                + "Рекомендуется дополнительная проверка конфигурации.";
        }

        // 16. Формируем итоговый ответ API.

        BigDecimal shortage =
                selected.freeBytes().signum() < 0
                        ? selected.freeBytes().abs()
                        : BigDecimal.ZERO;

        return new MemoryCalculationResult(
                model.getName(),
                gpu.getName(),

                memoryFits,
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
                        : tpotMs.setScale(3, RoundingMode.HALF_UP),
                tpotStatus,

                ttftSeconds == null
                        ? null
                        : ttftSeconds.setScale(5, RoundingMode.HALF_UP),
                ttftStatus,

                outputTokensPerSecond == null
                        ? null
                        : outputTokensPerSecond.setScale(2, RoundingMode.HALF_UP),
                speedStatus,

                serverPowerKw == null
                        ? null
                        : serverPowerKw.setScale(3, RoundingMode.HALF_UP),
                rackLimitKw,
                rackPowerStatus,

                attempts
        );
    }

    // Преобразование попытки размещения в DTO.

    private MemoryCalculationResult.GpuPlacementAttemptDto toAttemptDto(MemoryCalculation calculation) {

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

    // Чтение настройки из БД с запасным значением.

    private BigDecimal setting(String key, String fallback) {
        return settingRepository.findById(key)
                .map(s -> s.getSettingValue())
                .orElse(new BigDecimal(fallback));
    }

    private BigDecimal decimal(Double value) {
        return value == null
                ? BigDecimal.ZERO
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

    private BigDecimal performanceForPrecision(Gpu gpu, String precision) {

    return switch (normalize(precision)) {
            case "FP16", "BF16" ->
                    gpu.getTflopsFp16() == null
                            ? null
                            : decimal(gpu.getTflopsFp16());

            case "FP8", "INT8" ->
                    gpu.getTflopsFp8() == null
                            ? null
                            : decimal(gpu.getTflopsFp8());

            case "FP4" ->
                    gpu.getTflopsFp4() == null
                            ? null
                            : decimal(gpu.getTflopsFp4());

            default -> null;
        };
    }

    private void ensureModelPrecision(AiModel model, String requested) {

        if (requested == null || requested.isBlank()) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Не указана точность весов"
            );
        }

        String normalized = normalize(requested);
        String available = normalize(model.getPrecisions());

        if (!available.contains(normalized)) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Модель не поддерживает точность весов " + requested
            );
        }
    }

    private String normalize(String value) {
        return value.toUpperCase(Locale.ROOT)
                .replace("16 БИТ", "FP16")
                .replace("16BIT", "FP16")
                .replace(" ", "");
    }
}