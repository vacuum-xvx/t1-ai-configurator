package com.example.backend.service;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import com.example.backend.dto.CalculationRequestDto;
import com.example.backend.dto.CalculationRerunResponseDto;
import com.example.backend.dto.CalculationResponseDto;
import com.example.backend.dto.GpuComparisonResult;
import com.example.backend.dto.MemoryCalculationRequest;
import com.example.backend.dto.MemoryCalculationResult;
import com.example.backend.entity.AiModel;
import com.example.backend.entity.Calculation;
import com.example.backend.entity.Gpu;
import com.example.backend.repository.CalculationRepository;

import lombok.RequiredArgsConstructor;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

@Service
@RequiredArgsConstructor
@Transactional
public class CalculationQueryService {

    private final CalculationRepository calculationRepository;
    private final MemoryCalculationService memoryCalculationService;
    private final ObjectMapper objectMapper;

    /**
     * Получение ранее сохранённого расчёта.
     */
    public CalculationResponseDto getById(Long id) {

        Calculation calculation = findCalculation(id);

        try {
            JsonNode savedResult = objectMapper.readTree(
                    calculation.getResult()
            );

            CalculationResponseDto.CandidateDto selected =
                    objectMapper.treeToValue(
                            savedResult.get("selected"),
                            CalculationResponseDto.CandidateDto.class
                    );

            CalculationResponseDto.ResultDto result =
                    objectMapper.treeToValue(
                            savedResult.get("result"),
                            CalculationResponseDto.ResultDto.class
                    );

            CalculationResponseDto.RejectedCandidateDto[] rejected =
                    objectMapper.treeToValue(
                            savedResult.get("rejectedCandidates"),
                            CalculationResponseDto.RejectedCandidateDto[].class
                    );

            return new CalculationResponseDto(
                    calculation.getId(),
                    calculation.getCreatedAt(),
                    calculation.getAuthor(),
                    calculation.getScenario(),
                    calculation.getSettingsVersionId(),
                    calculation.getApplicationVersion(),
                    selected,
                    rejected == null
                            ? List.of()
                            : List.of(rejected),
                    result
            );

        } catch (Exception ex) {
            throw new IllegalStateException(
                    "Не удалось прочитать результат расчёта ID " + id,
                    ex
            );
        }
    }

    /**
     * Повторный расчёт на основе сохранённого снимка.
     *
     * Важно: текущий каталог GPU и текущие настройки
     * для повторного расчёта не используются.
     */
    public CalculationRerunResponseDto rerun(Long id) {

        Calculation calculation = findCalculation(id);

        try {
            JsonNode input = objectMapper.readTree(
                    calculation.getInputData()
            );

            JsonNode snapshot = objectMapper.readTree(
                    calculation.getCatalogSnapshot()
            );

            JsonNode originalResult = objectMapper.readTree(
                    calculation.getResult()
            );

            // 1. Восстанавливаем исходный запрос.
            CalculationRequestDto request =
                    objectMapper.treeToValue(
                            input,
                            CalculationRequestDto.class
                    );

            // 2. Восстанавливаем модель из снимка.
            JsonNode modelNode = snapshot.get("model");

            if (modelNode == null || modelNode.isNull()) {
                throw new IllegalStateException(
                        "В снимке расчёта отсутствует модель"
                );
            }

            AiModel model = objectMapper.treeToValue(
                    modelNode,
                    AiModel.class
            );

            // 3. Восстанавливаем GPU из снимка.
            JsonNode gpuNodes = snapshot.get("gpus");

            if (gpuNodes == null || !gpuNodes.isArray()) {
                throw new IllegalStateException(
                        "В снимке расчёта отсутствует список GPU"
                );
            }

            List<Gpu> gpus = new ArrayList<>();

            for (JsonNode gpuNode : gpuNodes) {
                gpus.add(
                        objectMapper.treeToValue(
                                gpuNode,
                                Gpu.class
                        )
                );
            }

            if (gpus.isEmpty()) {
                throw new IllegalStateException(
                        "Список GPU в снимке пуст"
                );
            }

            // 4. Восстанавливаем параметры запроса
            // в формат существующего калькулятора памяти.
            MemoryCalculationRequest memoryRequest =
                    toMemoryRequest(request, model);

            // 5. Восстанавливаем настройки именно той версии,
            // которая использовалась при первоначальном расчёте.
            Map<String, BigDecimal> settings =
                    readSnapshotSettings(snapshot);

            // 6. Запускаем расчёт исключительно по снимку.
            GpuComparisonResult rerunResult =
                    memoryCalculationService.calculateSnapshot(
                            memoryRequest,
                            model,
                            gpus,
                            settings
                    );

            // 7. Сравниваем повторный результат с первоначальным.
            boolean identical = isIdentical(
                    originalResult,
                    rerunResult
            );

            return new CalculationRerunResponseDto(
                    calculation.getId(),
                    calculation.getSettingsVersionId(),
                    identical,
                    originalResult,
                    rerunResult
            );

        } catch (ResponseStatusException ex) {
            throw ex;
        } catch (Exception ex) {
            throw new IllegalStateException(
                    "Не удалось повторно выполнить расчёт ID " + id,
                    ex
            );
        }
    }

    private Calculation findCalculation(Long id) {

        return calculationRepository.findById(id)
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.NOT_FOUND,
                        "Расчёт с ID " + id + " не найден"
                ));
    }

    /**
     * Преобразует сохранённый запрос в DTO существующего
     * калькулятора памяти.
     */
    private MemoryCalculationRequest toMemoryRequest(
            CalculationRequestDto request,
            AiModel model) {

        MemoryCalculationRequest memoryRequest =
                new MemoryCalculationRequest();

        memoryRequest.setModelId(model.getId());

        memoryRequest.setModelName(model.getName());

        if (model.getParamsMrd() != null) {
            memoryRequest.setParamsMrd(
                    BigDecimal.valueOf(model.getParamsMrd())
            );
        }

        memoryRequest.setLayersCount(model.getLayersCount());
        memoryRequest.setAttentionHeads(model.getAttentionHeads());
        memoryRequest.setKvHeads(model.getKvHeads());
        memoryRequest.setHeadSize(model.getHeadSize());
        memoryRequest.setMaxContextTokens(model.getMaxContextTokens());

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

    /**
     * Извлекает коэффициенты из исторического снимка.
     *
     * Поддерживаются оба названия ключа:
     * key и settingKey.
     */
    private Map<String, BigDecimal> readSnapshotSettings(
            JsonNode snapshot) {

        Map<String, BigDecimal> settings = new HashMap<>();

        JsonNode settingsNode = snapshot.get("settings");

        if (settingsNode == null || !settingsNode.isArray()) {
            throw new IllegalStateException(
                    "В снимке отсутствуют настройки"
            );
        }

        for (JsonNode settingNode : settingsNode) {

            JsonNode keyNode = settingNode.get("key");

            if (keyNode == null || keyNode.isNull()) {
                keyNode = settingNode.get("settingKey");
            }

            JsonNode valueNode = settingNode.get("value");

            if (keyNode == null || valueNode == null
                    || keyNode.isNull() || valueNode.isNull()) {
                continue;
            }

            settings.put(
                    keyNode.asString(),
                    new BigDecimal(valueNode.asString())
            );
        }

        return settings;
    }

    /**
     * Сравнивает повторный результат с сохранёнными
     * основными показателями первоначального расчёта.
     */
    private boolean isIdentical(
            JsonNode original,
            GpuComparisonResult rerun) {

        JsonNode selected = original.get("selected");
        JsonNode result = original.get("result");

        if (selected == null || selected.isNull()
                || result == null || result.isNull()) {
            return false;
        }

        JsonNode originalGpuName = selected.get("gpuName");
        JsonNode originalGpuCount = selected.get("gpuCount");

        JsonNode originalMemory = result.get("memory");
        JsonNode originalPerformance = result.get("performance");

        if (originalGpuName == null
                || originalGpuCount == null
                || originalMemory == null
                || originalPerformance == null) {
            return false;
        }

        JsonNode originalTotalMemory = originalMemory.get("totalGb");
        JsonNode originalAvailableMemory =
                originalMemory.get("availableGb");

        JsonNode originalTtft = originalPerformance.get("ttftMs");
        JsonNode originalTpot = originalPerformance.get("tpotMs");

        MemoryCalculationResult recalculated = rerun.results().stream()
                .filter(MemoryCalculationResult::fits)
                .filter(candidate ->
                        candidate.gpuName().equalsIgnoreCase(
                                originalGpuName.asString()
                        )
                )
                .filter(candidate ->
                        candidate.selectedGpuCount() != null
                                && candidate.selectedGpuCount()
                                        .equals(originalGpuCount.asInt())
                )
                .findFirst()
                .orElse(null);

        if (recalculated == null) {
            return false;
        }

        BigDecimal recalculatedTotalMemory =
                recalculated.requiredMemoryGb();

        BigDecimal recalculatedAvailableMemory =
                recalculated.availableMemoryGb();

        BigDecimal recalculatedTtft =
                recalculated.ttftSeconds() == null
                        ? null
                        : recalculated.ttftSeconds()
                                .multiply(new BigDecimal("1000"));

        BigDecimal recalculatedTpot = recalculated.tpotMs();

        return equalDecimal(
                    originalTotalMemory,
                    recalculatedTotalMemory
                )
                && equalDecimal(
                    originalAvailableMemory,
                    recalculatedAvailableMemory
                )
                && equalDecimal(
                    originalTtft,
                    recalculatedTtft
                )
                && equalDecimal(
                    originalTpot,
                    recalculatedTpot
                );
    }

    private boolean equalDecimal(
            JsonNode original,
            BigDecimal recalculated) {

        if (original == null || original.isNull()) {
            return recalculated == null;
        }

        if (recalculated == null) {
            return false;
        }

        return new BigDecimal(original.asString())
                .compareTo(recalculated) == 0;
    }
}