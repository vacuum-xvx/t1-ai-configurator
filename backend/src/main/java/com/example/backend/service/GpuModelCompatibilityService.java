package com.example.backend.service;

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

import lombok.RequiredArgsConstructor;

@Service
@RequiredArgsConstructor
public class GpuModelCompatibilityService {

    private final AiModelRepository modelRepository;
    private final GpuRepository gpuRepository;
    private final MemoryCalculationService memoryCalculationService;

    public List<GpuModelCompatibilityDto> findModelsForGpu(Long gpuId, Integer cardsPerServer, Integer inputTokens, Integer outputTokens, Integer contextTokens, Integer sessions, String weightsPrecision, String kvPrecision) {
        Gpu gpu = gpuRepository.findById(gpuId).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "GPU с ID " + gpuId + " не найдена"));
        validateInput(
                cardsPerServer,
                inputTokens,
                outputTokens,
                contextTokens,
                sessions
        );

        MemoryCalculationRequest request = new MemoryCalculationRequest();
        request.setCardsPerServer(cardsPerServer);
        request.setInputTokens(inputTokens);
        request.setOutputTokens(outputTokens);
        request.setContextTokens(contextTokens);
        request.setSessions(sessions);
        request.setWeightsPrecision(weightsPrecision);
        request.setKvPrecision(kvPrecision);

        return modelRepository.findAll().stream().map(model -> evaluate(model, gpu, request)).toList();
    }

    private GpuModelCompatibilityDto evaluate(AiModel model, Gpu gpu, MemoryCalculationRequest request) {
        try {
            MemoryCalculationResult result = memoryCalculationService.calculateForModelAndGpu(request, model, gpu);
            boolean compatible = result.fits();
            String reasonCode = null;
            String reason = null;

            if (!compatible) {
                reasonCode = determineReasonCode(result);
                reason = result.message();
            }

            return new GpuModelCompatibilityDto(
                    model.getId(),
                    model.getName(),
                    compatible,
                    result.placementVerdict(),
                    result.selectedGpuCount(),
                    result.requiredMemoryGb(),
                    result.availableMemoryGb(),
                    result.missingMemoryGb(),
                    result.weightsGb(),
                    result.kvCacheGb(),
                    result.ttftSeconds() == null ? null : result.ttftSeconds().multiply(new java.math.BigDecimal("1000")),
                    result.tpotMs(),
                    result.speedStatus(),
                    reasonCode,
                    reason,
                    result.attempts()
            );

        } catch (ResponseStatusException exception) {
            return rejected(model, "MODEL_DATA_OR_PRECISION_ERROR", exception.getReason());
        } catch (IllegalArgumentException exception) {
            return rejected(model, "CALCULATION_ERROR", exception.getMessage());
        }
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
