package com.example.backend.service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.List;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import com.example.backend.dto.GpuModelCompatibilityDto;
import com.example.backend.dto.MemoryCalculationRequest;
import com.example.backend.dto.MemoryCalculationResult;
import com.example.backend.entity.AiModel;
import com.example.backend.entity.Gpu;
import com.example.backend.repository.AiModelRepository;
import com.example.backend.repository.GpuRepository;
import com.example.backend.util.PaginationSlice;

import lombok.RequiredArgsConstructor;

@Service
@RequiredArgsConstructor
public class GpuModelCompatibilityService {

    private static final String PERFORMANCE_NOTE =
            "Вердикт «помещается» означает только достаточность видеопамяти. "
                    + "Достижение целевых показателей TTFT и TPOT не гарантируется "
                    + "и требует отдельной оценки производительности.";

    private final AiModelRepository modelRepository;
    private final GpuRepository gpuRepository;
    private final MemoryCalculationService memoryCalculationService;

    public List<GpuModelCompatibilityDto> findModelsForGpu(Long gpuId, Integer cardsPerServer, Integer inputTokens, Integer outputTokens, Integer contextTokens, Integer sessions, String weightsPrecision, String kvPrecision) {
        return findModelsForGpu(gpuId, cardsPerServer, inputTokens, outputTokens, contextTokens, sessions, weightsPrecision, kvPrecision, null, null);
    }

    public List<GpuModelCompatibilityDto> findModelsForGpu(Long gpuId, Integer cardsPerServer, Integer inputTokens, Integer outputTokens, Integer contextTokens, Integer sessions, String weightsPrecision, String kvPrecision, Integer offset, Integer limit) {
        Gpu gpu = gpuRepository.findById(gpuId).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "GPU с ID " + gpuId + " не найдена"));
        validateInput(cardsPerServer, inputTokens, outputTokens, contextTokens, sessions);
        MemoryCalculationRequest request = new MemoryCalculationRequest();
        request.setCardsPerServer(cardsPerServer);
        request.setInputTokens(inputTokens);
        request.setOutputTokens(outputTokens);
        request.setContextTokens(contextTokens);
        request.setSessions(sessions);
        request.setWeightsPrecision(weightsPrecision);
        request.setKvPrecision(kvPrecision);

        java.util.Map<String, BigDecimal> settings = memoryCalculationService.loadCurrentSettings();
        List<AiModel> models = PaginationSlice.slice(modelRepository.findAll(), offset, limit);
        return models.stream().map(model -> evaluate(model, gpu, request, settings)).toList();
    }

    private GpuModelCompatibilityDto evaluate(
            AiModel model, Gpu gpu, MemoryCalculationRequest request, java.util.Map<String, BigDecimal> settings) {
        try {
            MemoryCalculationResult result = memoryCalculationService.calculateForModelAndGpu(request, model, gpu, settings);
            boolean compatible = result.fits();
            String reasonCode = null;
            String reason = null;

            if (!compatible) {
                reasonCode = determineReasonCode(result);
                reason = buildReason(result, reasonCode);
            }

            List<MemoryCalculationResult.GpuPlacementAttemptDto> attempts = result.attempts().stream().map(this::roundAttempt).toList();

            return new GpuModelCompatibilityDto(
                    model.getId(),
                    model.getName(),
                    compatible,
                    result.placementVerdict(),
                    result.selectedGpuCount(),
                    roundGb(result.requiredMemoryGb()),
                    roundGb(result.availableMemoryGb()),
                    roundGb(result.missingMemoryGb()),
                    roundGb(result.weightsGb()),
                    roundGb(result.kvCacheGb()),
                    round(result.ttftSeconds() == null ? null : result.ttftSeconds().multiply(new BigDecimal("1000")), 3),
                    round(result.tpotMs(), 3),
                    result.speedStatus(),
                    PERFORMANCE_NOTE,
                    reasonCode,
                    reason,
                    attempts
            );

        } catch (ResponseStatusException exception) {
            String reason = exception.getReason();
            String code = reason != null && reason.startsWith("Модель не поддерживает точность весов")
                    ? "MODEL_WEIGHTS_UNAVAILABLE"
                    : reason != null && reason.contains("максимальный контекст") ? "CONTEXT_LIMIT"
                    : "MODEL_DATA_OR_PRECISION_ERROR";
            return rejected(model, code, reason);
        } catch (IllegalArgumentException exception) {
            return rejected(model, "CALCULATION_ERROR", exception.getMessage());
        }
    }

    private String buildReason(MemoryCalculationResult result, String reasonCode) {
        if ("MEMORY_NOT_FIT".equals(reasonCode)) {
            BigDecimal missingMemory = roundGb(result.missingMemoryGb());
            return "Модель не помещается. Не хватает " + missingMemory.toPlainString() + " ГБ видеопамяти при размещении на " + result.selectedGpuCount() + " GPU.";
        }
        return result.message();
    }

    private MemoryCalculationResult.GpuPlacementAttemptDto roundAttempt(MemoryCalculationResult.GpuPlacementAttemptDto attempt) {
        return new MemoryCalculationResult.GpuPlacementAttemptDto(
                attempt.gpuCount(),
                attempt.divisible(),
                attempt.divisionError(),
                attempt.fits(),
                roundGb(attempt.requiredMemoryGb()),
                roundGb(attempt.availableMemoryGb()),
                roundGb(attempt.missingMemoryGb()),
                attempt.message()
        );
    }

    private BigDecimal roundGb(BigDecimal value) {
        return round(value, 1);
    }

    private BigDecimal round(BigDecimal value, int scale) {
        return value == null ? null : value.setScale(scale, RoundingMode.HALF_UP);
    }

    private String determineReasonCode(MemoryCalculationResult result) {
        String message = result.message() == null ? "" : result.message().toLowerCase();
        if (message.contains("не поддерживает точность") || message.contains("не указаны поддерживаемые точности")) {
            return "UNSUPPORTED_PRECISION";
        }
        if (message.contains("контекст")) {
            return "CONTEXT_LIMIT";
        }
        if (message.contains("видеопамят") || message.contains("памяти") || "не помещается".equalsIgnoreCase(result.placementVerdict())) {
            return "MEMORY_NOT_FIT";
        }
        return "NOT_COMPATIBLE";
    }

    private GpuModelCompatibilityDto rejected(AiModel model, String code, String reason) {
        return new GpuModelCompatibilityDto(
                model.getId(),
                model.getName(),
                false,
                "не удалось проверить",
                null,
                null,
                null,
                null,
                null,
                null,
                null,
                null,
                "не рассчитано",
                PERFORMANCE_NOTE,
                code,
                reason,
                List.of()
        );
    }

    private void validateInput(Integer cardsPerServer, Integer inputTokens, Integer outputTokens, Integer contextTokens, Integer sessions) {
        if (cardsPerServer == null || cardsPerServer <= 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Количество GPU должно быть больше нуля");
        }
        if (inputTokens == null || inputTokens <= 0 || outputTokens == null || outputTokens <= 0 || contextTokens == null || contextTokens <= 0 || sessions == null || sessions <= 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Токены, контекст и количество сессий должны быть больше нуля");
        }
        if ((long) inputTokens + outputTokens > contextTokens) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Сумма входных и выходных токенов не должна превышать контекст");
        }
    }
}