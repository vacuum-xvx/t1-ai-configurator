package com.example.backend.service;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import com.example.backend.dto.BenchmarkTestSnapshot;
import com.example.backend.dto.CalculationHistoryResponseDto;
import com.example.backend.dto.CalculationRequestDto;
import com.example.backend.dto.CalculationRerunResponseDto;
import com.example.backend.dto.CalculationResponseDto;
import com.example.backend.entity.AiModel;
import com.example.backend.entity.BenchmarkTest;
import com.example.backend.entity.Calculation;
import com.example.backend.entity.CostItem;
import com.example.backend.entity.Gpu;
import com.example.backend.entity.ServerPlatform;
import com.example.backend.entity.TestSourceType;
import com.example.backend.repository.CalculationRepository;

import jakarta.persistence.criteria.Predicate;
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
    private final com.example.backend.repository.BenchmarkTestRepository benchmarkTestRepository;

    /** Тесты, которых не было в каталоге на момент расчёта: та же модель на тех же картах. */
    public record NewTestsDto(int count, java.util.List<Long> testIds) {
    }

    /**
     * Сохранённый расчёт не меняется, но человек должен знать, что для его модели и карт
     * появились замеры: тогда стоит посчитать заново. Сравниваем с тестами из снимка каталога,
     * поэтому учитываются и тесты со стендов, и импортированные позже.
     */
    @Transactional(readOnly = true)
    public NewTestsDto getNewTests(Long id) {
        Calculation calculation = findCalculation(id);
        try {
            JsonNode result = objectMapper.readTree(calculation.getResult());
            JsonNode snapshot = calculation.getCatalogSnapshot() != null
                    ? objectMapper.readTree(calculation.getCatalogSnapshot())
                    : null;
            JsonNode input = calculation.getInputData() != null
                    ? objectMapper.readTree(calculation.getInputData())
                    : null;
            java.util.Set<Long> modelIds = new java.util.HashSet<>();
            java.util.Set<Long> gpuIds = new java.util.HashSet<>();
            java.util.List<JsonNode> candidates = new java.util.ArrayList<>();
            if (result != null && result.get("selected") != null) {
                candidates.add(result.get("selected"));
            }
            if (result != null && result.get("candidates") != null && result.get("candidates").isArray()) {
                result.get("candidates").forEach(candidates::add);
            }
            if (result != null && result.get("rejectedCandidates") != null && result.get("rejectedCandidates").isArray()) {
                result.get("rejectedCandidates").forEach(candidates::add);
            }
            for (JsonNode candidate : candidates) {
                if (candidate.hasNonNull("modelId")) {
                    modelIds.add(candidate.get("modelId").asLong());
                }
                if (candidate.hasNonNull("gpuId")) {
                    gpuIds.add(candidate.get("gpuId").asLong());
                }
            }
            if (snapshot != null && snapshot.hasNonNull("model") && snapshot.get("model").hasNonNull("id")) {
                modelIds.add(snapshot.get("model").get("id").asLong());
            }
            if (input != null) {
                if (input.hasNonNull("model") && input.get("model").hasNonNull("modelId")) {
                    modelIds.add(input.get("model").get("modelId").asLong());
                }
                if (input.hasNonNull("gpuId")) {
                    gpuIds.add(input.get("gpuId").asLong());
                }
            }
            java.util.Set<Long> known = new java.util.HashSet<>();
            if (snapshot != null) {
                JsonNode tests = snapshot.get("tests");
                if (tests != null && tests.isArray()) {
                    tests.forEach(test -> {
                        if (test.hasNonNull("id")) {
                            known.add(test.get("id").asLong());
                        }
                    });
                }
            }
            java.util.List<Long> fresh = benchmarkTestRepository.findAllByOrderByMeasuredAtDescIdDesc().stream()
                    .filter(test -> !known.contains(test.getId()))
                    .filter(test -> test.getSourceType() != TestSourceType.SIMULATOR
                            && test.getSourceType() != TestSourceType.UNVERIFIED_API)
                    .filter(test -> modelIds.contains(test.getModel().getId()))
                    .filter(test -> gpuIds.contains(test.getGpu().getId()))
                    .map(com.example.backend.entity.BenchmarkTest::getId)
                    .sorted()
                    .toList();
            return new NewTestsDto(fresh.size(), fresh);
        } catch (ResponseStatusException exception) {
            throw exception;
        } catch (Exception exception) {
            // Старый расчёт без снимка тестов – сравнивать не с чем, молчим
            return new NewTestsDto(0, java.util.List.of());
        }
    }

    public CalculationHistoryResponseDto getHistory(String author, String scenario, Long settingsVersionId, Instant fromDate, Instant toDate, int page, int size) {
        if (page < 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Номер страницы не может быть отрицательным");
        }
        if (size < 1 || size > 100) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Размер страницы должен быть от 1 до 100");
        }
        if (fromDate != null && toDate != null && fromDate.isAfter(toDate)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Начальная дата не может быть позже конечной");
        }
        String normalizedAuthor = author == null || author.isBlank() ? null : author.trim();
        String normalizedScenario = scenario == null || scenario.isBlank() ? null : scenario.trim().toUpperCase();

        if (normalizedScenario != null && !List.of("NEW_SELECTION", "OWN_EQUIPMENT").contains(normalizedScenario)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Недопустимый сценарий. Допустимые значения: NEW_SELECTION, OWN_EQUIPMENT");
        }

        Pageable pageable = PageRequest.of(page, size, Sort.by(Sort.Direction.DESC, "createdAt"));
        Specification<Calculation> specification = (root, query, criteriaBuilder) -> {
            List<Predicate> predicates = new ArrayList<>();

            if (normalizedAuthor != null) {
                predicates.add(criteriaBuilder.like(criteriaBuilder.lower(root.get("author")), "%" + normalizedAuthor.toLowerCase(Locale.ROOT) + "%"));
            }
            if (normalizedScenario != null) {
                predicates.add(criteriaBuilder.equal(root.get("scenario"), normalizedScenario));
            }
            if (settingsVersionId != null) {
                predicates.add(criteriaBuilder.equal(root.get("settingsVersionId"), settingsVersionId));
            }
            if (fromDate != null) {
                predicates.add(criteriaBuilder.greaterThanOrEqualTo(root.get("createdAt"), fromDate));
            }
            if (toDate != null) {
                predicates.add(criteriaBuilder.lessThanOrEqualTo(root.get("createdAt"), toDate));
            }
            return criteriaBuilder.and(
                    predicates.toArray(new Predicate[0])
            );
        };

        Page<Calculation> calculations = calculationRepository.findAll(specification, pageable);
        List<CalculationHistoryResponseDto.Item> items = calculations.getContent().stream().map(this::toHistoryItem).toList();
        return new CalculationHistoryResponseDto(
                items,
                calculations.getNumber(),
                calculations.getSize(),
                calculations.getTotalElements(),
                calculations.getTotalPages(),
                calculations.isFirst(),
                calculations.isLast()
        );
    }

    private CalculationHistoryResponseDto.Item toHistoryItem(Calculation calculation) {
        try {
            JsonNode snapshot = objectMapper.readTree(calculation.getCatalogSnapshot());
            JsonNode model = snapshot == null ? null : snapshot.get("model");
            String modelName = textValue(model == null ? null : model.get("name"));
            JsonNode savedResult = objectMapper.readTree(calculation.getResult());
            JsonNode selected = savedResult == null ? null : savedResult.get("selected");

            if (selected == null || selected.isNull()) {
                JsonNode candidates = savedResult == null ? null : savedResult.get("candidates");

                selected = candidates != null
                        && candidates.isArray()
                        && candidates.size() > 0
                        ? candidates.get(0)
                        : null;
            }

            String gpuName = textValue(selected == null ? null : selected.get("gpuName"));

            BigDecimal totalTcoRub = decimalValue(selected == null ? null : selected.get("totalTcoRub"));

            return new CalculationHistoryResponseDto.Item(
                    calculation.getId(),
                    calculation.getCreatedAt(),
                    calculation.getAuthor(),
                    calculation.getScenario(),
                    calculation.getSettingsVersionId(),
                    calculation.getApplicationVersion(),
                    modelName,
                    gpuName,
                    totalTcoRub
            );

        } catch (Exception ex) {
            throw new IllegalStateException("Не удалось прочитать краткую информацию расчёта ID " + calculation.getId(), ex);
        }
    }

    private String textValue(JsonNode node) {
        return node == null || node.isNull() ? null : node.asString();
    }

    private BigDecimal decimalValue(JsonNode node) {
        return node == null || node.isNull() ? null : node.decimalValue();
    }

    public CalculationResponseDto getById(Long id) {

        Calculation calculation = findCalculation(id);
        try {
            JsonNode savedResult = objectMapper.readTree(calculation.getResult());
            CalculationResponseDto.CandidateDto selected =objectMapper.treeToValue(savedResult.get("selected"),CalculationResponseDto.CandidateDto.class);
            CalculationResponseDto.CandidateDto[] candidates = objectMapper.treeToValue(savedResult.get("candidates"), CalculationResponseDto.CandidateDto[].class);
            JsonNode resultNode = savedResult.get("result");

            if (resultNode != null && resultNode.isObject()) {
                JsonNode performanceNode = resultNode.get("performance");

                if (performanceNode instanceof ObjectNode performanceObject) {
                    JsonNode canSendToTest =
                            performanceObject.get("canSendToTest");

                    if (canSendToTest == null || canSendToTest.isNull()) {
                        performanceObject.put("canSendToTest", false);
                    }
                }
            }

            CalculationRequestDto request = objectMapper.readValue(calculation.getInputData(), CalculationRequestDto.class);

            CalculationResponseDto.ResultDto result = objectMapper.treeToValue(resultNode, CalculationResponseDto.ResultDto.class);
            CalculationResponseDto.RejectedCandidateDto[] rejected = objectMapper.treeToValue(savedResult.get("rejectedCandidates"), CalculationResponseDto.RejectedCandidateDto[].class);
            return new CalculationResponseDto(
                    calculation.getId(),
                    calculation.getCreatedAt(),
                    calculation.getAuthor(),
                    calculation.getScenario(),
                    calculation.getSettingsVersionId(),
                    calculation.getApplicationVersion(),
                    selected,
                    candidates == null ? List.of() : List.of(candidates),
                    rejected == null ? List.of() : List.of(rejected),
                    result,
                    request
            );

        } catch (Exception ex) {
            throw new IllegalStateException("Не удалось прочитать результат расчёта ID " + id, ex);
        }
    }

    public CalculationRerunResponseDto rerun(Long id) {
        Calculation calculation = findCalculation(id);
        try {
            JsonNode input = objectMapper.readTree(calculation.getInputData());
            JsonNode snapshot = objectMapper.readTree(calculation.getCatalogSnapshot());
            JsonNode originalResult = objectMapper.readTree(calculation.getResult());
            CalculationRequestDto request = objectMapper.treeToValue(input, CalculationRequestDto.class);
            JsonNode modelNode = snapshot.get("model");
            if (modelNode == null || modelNode.isNull()) {
                throw new IllegalStateException("В снимке расчёта отсутствует модель");
            }

            AiModel model = objectMapper.treeToValue(modelNode, AiModel.class);
            JsonNode gpuNodes = snapshot.get("gpus");

            if (gpuNodes == null || !gpuNodes.isArray()) {
                throw new IllegalStateException("В снимке расчёта отсутствует список GPU");
            }
            List<Gpu> gpus = new ArrayList<>();

            for (JsonNode gpuNode : gpuNodes) {
                gpus.add(restoreGpuSnapshot(gpuNode));
            }

            if (gpus.isEmpty()) {
                throw new IllegalStateException("Список GPU в снимке пуст");
            }

            JsonNode platformNodes = snapshot.get("platforms");
            boolean isOwnEquipment = request.scenario() == CalculationRequestDto.Scenario.OWN_EQUIPMENT;

            if (!isOwnEquipment && (platformNodes == null || !platformNodes.isArray())) {
                throw new IllegalStateException("В снимке расчёта отсутствует список серверных платформ");
            }

            List<ServerPlatform> platforms = new ArrayList<>();

            if (platformNodes != null && platformNodes.isArray()) {
                for (JsonNode platformNode : platformNodes) {
                    platforms.add(objectMapper.treeToValue(platformNode, ServerPlatform.class));
                }
            }

            if (platforms.isEmpty() && !isOwnEquipment) {
                throw new IllegalStateException("Список серверных платформ в снимке пуст");
            }

            Map<String, BigDecimal> settings = readSnapshotSettings(snapshot);
            List<CostItem> costItems = readSnapshotCostItems(snapshot);
            List<BenchmarkTest> benchmarkTests = restoreBenchmarkTests(snapshot, gpus, model);

            CalculationExecutionService.CalculationData data =
                    calculationExecutionService.calculate(
                            request,
                            model,
                            gpus,
                            platforms,
                            settings,
                            costItems,
                            benchmarkTests
                    );

            Map<String, Object> rerunResultMap = new LinkedHashMap<>();

            rerunResultMap.put("selected", data.selected());
            rerunResultMap.put("candidates", data.candidates());
            rerunResultMap.put("rejectedCandidates", data.rejected());
            rerunResultMap.put("result", data.result());

            String rerunResultJson = objectMapper.writeValueAsString(rerunResultMap);

            JsonNode rerunResult = objectMapper.readTree(rerunResultJson);

            boolean identical = normalizePowerFormatting(originalResult).equals(normalizePowerFormatting(rerunResult));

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
            throw new IllegalStateException("Не удалось повторно выполнить расчёт ID " + id, ex);
        }
    }

    private Map<String, BigDecimal> readSnapshotSettings(JsonNode snapshot) {

        Map<String, BigDecimal> settings = new HashMap<>();
        JsonNode settingsNode = snapshot.get("settings");

        if (settingsNode == null || !settingsNode.isArray()) {
            throw new IllegalStateException("В снимке отсутствуют настройки");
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

            settings.put(keyNode.asString(), new BigDecimal(valueNode.asString()));
        }

        return settings;
    }

    private List<CostItem> readSnapshotCostItems(JsonNode snapshot) throws Exception {

        JsonNode costItemsNode = snapshot.get("costItems");

        if (costItemsNode == null || !costItemsNode.isArray()) {
            throw new IllegalStateException("В снимке отсутствуют дополнительные расходы");
        }

        List<CostItem> costItems = new ArrayList<>();

        for (JsonNode itemNode : costItemsNode) {
            costItems.add(objectMapper.treeToValue(itemNode, CostItem.class));
        }

        return costItems;
    }

    private Calculation findCalculation(Long id) {

        return calculationRepository.findById(id).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Расчёт с ID " + id + " не найден"));
    }

    private Gpu restoreGpuSnapshot(JsonNode gpuNode) throws Exception {

        if (gpuNode.has("memoryBandwidthGbS") && !gpuNode.has("memoryBandwidthTbS")) {

            ObjectNode normalized = (ObjectNode) gpuNode.deepCopy();
            JsonNode oldBandwidth = normalized.remove("memoryBandwidthGbS");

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

    private List<BenchmarkTest> restoreBenchmarkTests(JsonNode snapshot, List<Gpu> gpus, AiModel snapshotModel) throws Exception {

        JsonNode testsNode = snapshot.get("tests");

        if (testsNode == null || !testsNode.isArray()) {
            throw new IllegalStateException("В снимке расчёта отсутствует каталог нагрузочных тестов");
        }

        List<BenchmarkTest> tests = new ArrayList<>();

        for (JsonNode node : testsNode) {
            BenchmarkTestSnapshot saved = objectMapper.treeToValue(node, BenchmarkTestSnapshot.class);

            Gpu gpu = gpus.stream()
                    .filter(item -> item.getId().equals(saved.gpuId()))
                    .findFirst()
                    .orElse(null);

            if (gpu == null) {
                continue;
            }

            BenchmarkTest test = new BenchmarkTest();

            test.setId(saved.id());

            AiModel testModel = new AiModel();
            testModel.setId(saved.modelId());
            testModel.setParamsMrd(saved.modelParamsMrd());
            testModel.setActiveParamsMrd(saved.modelActiveParamsMrd());
            testModel.setLayersCount(saved.modelLayersCount());
            testModel.setKvHeads(saved.modelKvHeads());
            testModel.setHeadSize(saved.modelHeadSize());
            Integer fullAttentionLayers = saved.modelFullAttentionLayersCount();
            if (fullAttentionLayers == null
                    && snapshotModel != null
                    && Objects.equals(snapshotModel.getId(), saved.modelId())) {
                fullAttentionLayers = snapshotModel.getFullAttentionLayersCount();
            }
            testModel.setFullAttentionLayersCount(fullAttentionLayers);

            test.setModel(testModel);
            test.setGpu(gpu);
            test.setGpuCount(saved.gpuCount());
            test.setTp(saved.tp());
            test.setWeightsPrecision(saved.weightsPrecision());
            test.setKvPrecision(saved.kvPrecision());

            test.setInputTokens(saved.inputTokens());
            test.setOutputTokens(saved.outputTokens());
            test.setConcurrency(saved.concurrency());

            test.setTtftP50Ms(saved.ttftP50Ms());
            test.setTtftP90Ms(saved.ttftP90Ms());
            test.setTtftP99Ms(saved.ttftP99Ms());

            test.setTpotP50Ms(saved.tpotP50Ms());
            test.setTpotP90Ms(saved.tpotP90Ms());
            test.setTpotP99Ms(saved.tpotP99Ms());

            test.setRequestRate(saved.requestRate());
            test.setOutputThroughput(saved.outputThroughput());

            test.setSourceType(
                    TestSourceType.valueOf(saved.sourceType())
            );

            test.setRuntime(saved.runtime());
            test.setRuntimeVersion(saved.runtimeVersion());
            test.setMeasuredAt(saved.measuredAt());

            tests.add(test);
        }

        return tests;
    }

    private JsonNode normalizePowerFormatting(JsonNode node) throws Exception {
        String json = objectMapper.writeValueAsString(node);
        java.util.regex.Pattern pattern = java.util.regex.Pattern.compile("(-?\\d+(?:\\.\\d+)?)(?= кВт)");
        java.util.regex.Matcher matcher = pattern.matcher(json);
        StringBuffer normalized = new StringBuffer();

        while (matcher.find()) {
            String normalizedNumber = new BigDecimal(matcher.group(1)).stripTrailingZeros().toPlainString();
            matcher.appendReplacement(normalized,java.util.regex.Matcher.quoteReplacement(normalizedNumber));
        }
        matcher.appendTail(normalized);
        return objectMapper.readTree(normalized.toString());
    }
}