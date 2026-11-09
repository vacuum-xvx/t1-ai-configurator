package com.example.backend.service;

import com.example.backend.calculator.GpuMemoryCalculator;
import com.example.backend.calculator.MemoryCalculation;
import com.example.backend.calculator.MemoryCalculationInput;
import com.example.backend.calculator.GpuMemoryCalculator.PlacementCalculation;
import com.example.backend.dto.MemoryCalculationRequest;
import com.example.backend.dto.MemoryCalculationResult;
import com.example.backend.entity.AiModel;
import com.example.backend.entity.Gpu;
import com.example.backend.repository.AiModelRepository;
import com.example.backend.repository.GpuRepository;
import com.example.backend.repository.SettingRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.List;
import java.util.Locale;

@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class MemoryCalculationService {
    private static final BigDecimal BILLION = new BigDecimal("1000000000");
    private final AiModelRepository modelRepository;
    private final GpuRepository gpuRepository;
    private final SettingRepository settingRepository;
    private final GpuMemoryCalculator calculator = new GpuMemoryCalculator();

    public MemoryCalculationResult calculate(MemoryCalculationRequest request) {
        AiModel model = modelRepository.findById(request.getModelId())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Модель не найдена"));
        Gpu gpu = gpuRepository.findById(request.getGpuId())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Видеокарта не найдена"));

        if (model.getLayersCount() == null || model.getAttentionHeads() == null
                || model.getKvHeads() == null || model.getHeadSize() == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Для модели не заполнены архитектурные параметры: слои, головы внимания, KV-головы и размер головы");
        }
        if ((long) request.getInputTokens() + request.getOutputTokens() > request.getContextTokens()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Запрос и ответ вместе превышают длину контекста");
        }
        if (request.getContextTokens() > model.getMaxContextTokens()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Модель " + model.getName() + " поддерживает контекст до " + model.getMaxContextTokens() + " токенов");
        }
        ensureModelPrecision(model, request.getWeightsPrecision());

        BigDecimal reserve = setting("activation_runtime_reserve", "1.2");
        BigDecimal memoryShare = setting("card_memory_share", "0.92");
        MemoryCalculationInput input = new MemoryCalculationInput(
                BigDecimal.valueOf(model.getParamsMrd()).multiply(BILLION),
                model.getLayersCount(), model.getAttentionHeads(), model.getKvHeads(), model.getHeadSize(),
                model.getMaxContextTokens(), request.getSessions(), request.getInputTokens(),
                request.getOutputTokens(), request.getContextTokens(), request.getWeightsPrecision(),
                request.getKvPrecision(), request.getCardsPerServer(), gpu.getVramGb(),
                gpu.getSupportedPrecisions(), reserve, memoryShare
        );
        PlacementCalculation placement;
        try {
            placement = calculator.calculatePlacement(input);
        } catch (IllegalArgumentException ex) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, ex.getMessage());
        }

        MemoryCalculation summary = placement.selectedCalculation();
        List<MemoryCalculationResult.GpuPlacementAttemptDto> attempts = placement.attempts().stream()
                .map(this::toAttemptDto).toList();
        if (summary == null) {
            return new MemoryCalculationResult(model.getName(), gpu.getName(), false, null,
                    placement.message(), null, null, null, null, null, null, null, attempts);
        }
        BigDecimal shortage = summary.freeBytes().signum() < 0 ? summary.freeBytes().abs() : BigDecimal.ZERO;
        return new MemoryCalculationResult(model.getName(), gpu.getName(), placement.fits(),
                placement.selectedGpuCount(), placement.message(), gb(summary.weightBytes()),
                summary.kvBytesPerToken(), gb(summary.totalKvBytes()), gb(summary.requiredBytes()),
                gb(summary.availableBytes()), gb(summary.freeBytes()), gb(shortage), attempts);
    }

    private MemoryCalculationResult.GpuPlacementAttemptDto toAttemptDto(MemoryCalculation c) {
        if (!c.divisible()) return new MemoryCalculationResult.GpuPlacementAttemptDto(
                c.gpuCount(), false, c.divisionError(), false, null, null, null, null, null, null, null, c.message());
        BigDecimal shortage = c.freeBytes().signum() < 0 ? c.freeBytes().abs() : BigDecimal.ZERO;
        return new MemoryCalculationResult.GpuPlacementAttemptDto(c.gpuCount(), true, null, c.fits(),
                gb(c.weightBytes()), c.kvBytesPerToken(), gb(c.totalKvBytes()), gb(c.requiredBytes()),
                gb(c.availableBytes()), gb(c.freeBytes()), gb(shortage), c.message());
    }

    private BigDecimal setting(String key, String fallback) {
        return settingRepository.findById(key).map(s -> s.getSettingValue())
                .orElse(new BigDecimal(fallback));
    }

    private BigDecimal gb(BigDecimal bytes) {
        return bytes.divide(BILLION, 6, RoundingMode.HALF_UP);
    }

    private void ensureModelPrecision(AiModel model, String requested) {
        if (requested == null || requested.isBlank()) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Не указана точность весов");
        String normalized = normalize(requested);
        String modelPrecisions = normalize(model.getPrecisions());
        if (!modelPrecisions.contains(normalized)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                    "Модель не поддерживает точность весов " + requested);
        }
    }

    private String normalize(String value) {
        return value.toUpperCase(Locale.ROOT).replace("16 БИТ", "FP16").replace("16BIT", "FP16").replace(" ", "");
    }
}
