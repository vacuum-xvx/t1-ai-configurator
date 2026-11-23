package com.example.backend.service;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import com.example.backend.dto.CalculationRequestDto;
import com.example.backend.dto.CalculationRerunResponseDto;
import com.example.backend.dto.CalculationResponseDto;
import com.example.backend.entity.AiModel;
import com.example.backend.entity.Calculation;
import com.example.backend.entity.CostItem;
import com.example.backend.entity.Gpu;
import com.example.backend.entity.ServerPlatform;
import com.example.backend.repository.CalculationRepository;

import lombok.RequiredArgsConstructor;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.node.ObjectNode;

@Service
@RequiredArgsConstructor
@Transactional
public class CalculationQueryService {

    private final CalculationRepository calculationRepository;
    private final CalculationExecutionService calculationExecutionService;
    private final ObjectMapper objectMapper;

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

             CalculationResponseDto.CandidateDto[] candidates =
                    objectMapper.treeToValue(
                            savedResult.get("candidates"),
                            CalculationResponseDto.CandidateDto[].class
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
                    candidates == null
                            ? List.of()
                            : List.of(candidates),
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

            CalculationRequestDto request =
                    objectMapper.treeToValue(
                            input,
                            CalculationRequestDto.class
                    );

            // Восстановление модели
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

            // Восстановление GPU
            JsonNode gpuNodes = snapshot.get("gpus");

            if (gpuNodes == null || !gpuNodes.isArray()) {
                throw new IllegalStateException(
                        "В снимке расчёта отсутствует список GPU"
                );
            }

            List<Gpu> gpus = new ArrayList<>();

            for (JsonNode gpuNode : gpuNodes) {
                gpus.add(restoreGpuSnapshot(gpuNode));
            }

            if (gpus.isEmpty()) {
                throw new IllegalStateException(
                        "Список GPU в снимке пуст"
                );
            }

            // Восстановление серверных платформ
            JsonNode platformNodes = snapshot.get("platforms");

            if (platformNodes == null || !platformNodes.isArray()) {
                throw new IllegalStateException(
                        "В снимке расчёта отсутствует список серверных платформ"
                );
            }

            List<ServerPlatform> platforms = new ArrayList<>();

            for (JsonNode platformNode : platformNodes) {
                platforms.add(
                        objectMapper.treeToValue(
                                platformNode,
                                ServerPlatform.class
                        )
                );
            }

            if (platforms.isEmpty()) {
                throw new IllegalStateException(
                        "Список серверных платформ в снимке пуст"
                );
            }

            // Восстановление настроек и дополнительных расходов
            Map<String, BigDecimal> settings = readSnapshotSettings(snapshot);

            List<CostItem> costItems = readSnapshotCostItems(snapshot);

            // Повторный расчёт по сохранённым данным
            CalculationExecutionService.CalculationData data =
                    calculationExecutionService.calculate(
                            request,
                            model,
                            gpus,
                            platforms,
                            settings,
                            costItems
                    );

            Map<String, Object> rerunResultMap = new LinkedHashMap<>();

            rerunResultMap.put("selected", data.selected());
            rerunResultMap.put("candidates", data.candidates());
            rerunResultMap.put("rejectedCandidates", data.rejected());
            rerunResultMap.put("result", data.result());

            String rerunResultJson = objectMapper.writeValueAsString(rerunResultMap);

            JsonNode rerunResult = objectMapper.readTree(rerunResultJson);

            boolean identical = originalResult.equals(rerunResult);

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

            if (keyNode == null || keyNode.isNull()
                    || valueNode == null || valueNode.isNull()) {
                continue;
            }

            settings.put(
                    keyNode.asString(),
                    new BigDecimal(valueNode.asString())
            );
        }

        return settings;
    }

    private List<CostItem> readSnapshotCostItems(JsonNode snapshot)
            throws Exception {

        JsonNode costItemsNode = snapshot.get("costItems");

        if (costItemsNode == null || !costItemsNode.isArray()) {
            throw new IllegalStateException(
                    "В снимке отсутствуют дополнительные расходы"
            );
        }

        List<CostItem> costItems = new ArrayList<>();

        for (JsonNode itemNode : costItemsNode) {
            costItems.add(
                    objectMapper.treeToValue(itemNode, CostItem.class)
            );
        }

        return costItems;
    }

    private Calculation findCalculation(Long id) {

        return calculationRepository.findById(id)
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.NOT_FOUND,
                        "Расчёт с ID " + id + " не найден"
                ));
    }

    private Gpu restoreGpuSnapshot(JsonNode gpuNode) throws Exception {

        // Старые снимки хранили пропускную способность в ГБ/с.
        // Новая модель хранит значение в ТБ/с, поэтому конвертируем старые снимки.
        if (gpuNode.has("memoryBandwidthGbS")
                && !gpuNode.has("memoryBandwidthTbS")) {

            ObjectNode normalized = (ObjectNode) gpuNode.deepCopy();

            JsonNode oldBandwidth =
                    normalized.remove("memoryBandwidthGbS");

            if (oldBandwidth == null || oldBandwidth.isNull()) {
                normalized.putNull("memoryBandwidthTbS");
            } else {
                normalized.put(
                        "memoryBandwidthTbS",
                        oldBandwidth.doubleValue() / 1000.0
                );
            }

            return objectMapper.treeToValue(normalized, Gpu.class);
        }

        return objectMapper.treeToValue(gpuNode, Gpu.class);
    }
}