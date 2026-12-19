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
import com.example.backend.dto.CalculationCandidatesPageDto;
import com.example.backend.dto.CalculationHistoryResponseDto;
import com.example.backend.dto.CalculationRequestDto;
import com.example.backend.dto.CalculationRerunResponseDto;
import com.example.backend.dto.CalculationResponseDto;
import com.example.backend.entity.AiModel;
import com.example.backend.entity.BenchmarkTest;
import com.example.backend.entity.Calculation;
import com.example.backend.entity.CalculationSummary;
import com.example.backend.entity.CostItem;
import com.example.backend.entity.Gpu;
import com.example.backend.entity.ServerPlatform;
import com.example.backend.entity.TestSourceType;
import com.example.backend.repository.CalculationCandidateStore;
import com.example.backend.repository.CalculationRepository;
import com.example.backend.repository.CalculationSummaryRepository;
import com.example.backend.security.DemoMasking;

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
    private final CalculationSummaryRepository calculationSummaryRepository;
    private final CalculationCandidateStore candidateStore;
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
            // Выбранный вариант и начало списков – из result, номера по всем вариантам – запросом к таблице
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
            CalculationCandidateStore.CandidateIds stored = candidateStore.distinctIds(calculation.getId());
            gpuIds.addAll(stored.gpuIds());
            modelIds.addAll(stored.modelIds());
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
            if (modelIds.isEmpty() || gpuIds.isEmpty()) {
                return new NewTestsDto(0, java.util.List.of());
            }
            java.util.List<Long> fresh = benchmarkTestRepository
                    .findEligibleIdsByModelIdInAndGpuIdIn(modelIds, gpuIds).stream()
                    .filter(testId -> !known.contains(testId))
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
        Specification<CalculationSummary> specification = (root, query, criteriaBuilder) -> {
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

        Page<CalculationSummary> calculations = calculationSummaryRepository.findAll(specification, pageable);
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

    private CalculationHistoryResponseDto.Item toHistoryItem(CalculationSummary calculation) {
        return new CalculationHistoryResponseDto.Item(
                calculation.getId(),
                calculation.getCreatedAt(),
                DemoMasking.maskAuthor(calculation.getAuthor()),
                calculation.getScenario(),
                calculation.getSettingsVersionId(),
                calculation.getApplicationVersion(),
                calculation.getModelName(),
                calculation.getGpuName(),
                calculation.getTotalTcoRub()
        );
    }

    public CalculationResponseDto getById(Long id) {
        return getById(id, null);
    }

    /** candidateLimit – сколько вариантов каждого вида отдать сразу; null – все. */
    @Transactional(readOnly = true)
    public CalculationResponseDto getById(Long id, Integer candidateLimit) {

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
            if (request != null && DemoMasking.isDemo() && request.author() != null) {
                request = new CalculationRequestDto(
                        request.scenario(),
                        request.model(),
                        request.weightsPrecision(),
                        request.kvPrecision(),
                        request.load(),
                        request.equipment(),
                        request.gpuId(),
                        request.platformId(),
                        request.configurationId(),
                        DemoMasking.maskAuthor(request.author()),
                        request.comment()
                );
            }
            String visibleAuthor = DemoMasking.maskAuthor(calculation.getAuthor());

            CalculationResponseDto.ResultDto result = objectMapper.treeToValue(resultNode, CalculationResponseDto.ResultDto.class);
            CalculationResponseDto.RejectedCandidateDto[] rejected = objectMapper.treeToValue(savedResult.get("rejectedCandidates"), CalculationResponseDto.RejectedCandidateDto[].class);
            boolean limited = candidateLimit != null && candidateLimit > 0;
            if (!candidateStore.isReady(calculation.getId())) {
                if (limited) {
                    // Сборки ещё пишутся в фоне - отдаём первые варианты из result, остальное догрузится
                    return new CalculationResponseDto(
                            calculation.getId(), calculation.getCreatedAt(), visibleAuthor,
                            calculation.getScenario(), calculation.getSettingsVersionId(),
                            calculation.getApplicationVersion(), selected,
                            candidates == null ? List.of() : List.of(candidates),
                            rejected == null ? List.of() : List.of(rejected),
                            result, request,
                            calculation.getTotalCandidates(), calculation.getTotalRejected());
                }
                candidateStore.awaitReady(calculation.getId());
            }
            return new CalculationResponseDto(
                    calculation.getId(),
                    calculation.getCreatedAt(),
                    visibleAuthor,
                    calculation.getScenario(),
                    calculation.getSettingsVersionId(),
                    calculation.getApplicationVersion(),
                    selected,
                    candidatePage(calculation.getId(), false, candidates, candidateLimit, CalculationResponseDto.CandidateDto.class),
                    candidatePage(calculation.getId(), true, rejected, candidateLimit, CalculationResponseDto.RejectedCandidateDto.class),
                    result,
                    request,
                    candidateTotal(calculation.getId(), false, candidates),
                    candidateTotal(calculation.getId(), true, rejected)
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
            JsonNode originalResult = candidateStore.fullResult(calculation);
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

    /**
     * Расчёт только с нужными вариантами (по номерам в полном списке) и без отброшенных - для
     * сравнения и КП: им нужны два варианта, а не тысячи. Вариант 0 добавляем всегда - на случай,
     * если номер в сравнении не задан (берётся выбранный или первый).
     */
    @Transactional(readOnly = true)
    public CalculationResponseDto getWithCandidates(Long id, java.util.Collection<Integer> indexes) {
        CalculationResponseDto base = getById(id, 1);
        java.util.SortedSet<Integer> positions = new java.util.TreeSet<>();
        positions.add(0);
        for (Integer index : indexes) {
            if (index != null && index >= 0) {
                positions.add(index);
            }
        }
        candidateStore.awaitReady(id);
        List<CalculationResponseDto.CandidateDto> picked = new ArrayList<>();
        if (candidateStore.count(id, false) == 0) {
            // Расчёт до переноса сборок в таблицу - выбираем из полного списка в result
            for (CalculationResponseDto.CandidateDto candidate : getById(id).candidates()) {
                if (candidate.candidateIndex() != null && positions.contains(candidate.candidateIndex())) {
                    picked.add(candidate);
                }
            }
        } else {
            for (int position : positions) {
                picked.addAll(withIndexesFrom(candidateStore.page(id, false, position, 1,
                        CalculationResponseDto.CandidateDto.class), null, position));
            }
        }
        return new CalculationResponseDto(
                base.id(), base.createdAt(), base.author(), base.scenario(), base.settingsVersionId(),
                base.applicationVersion(), base.selected(), picked, List.of(), base.result(), base.request(),
                base.totalCandidates(), base.totalRejectedCandidates());
    }

    /** Следующая часть вариантов сохранённого расчёта – для догрузки после первого ответа. */
    @Transactional(readOnly = true)
    public CalculationCandidatesPageDto getCandidates(Long id, int offset, int limit, boolean includeRejected, int rejectedOffset) {
        if (offset < 0 || rejectedOffset < 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Смещение не может быть отрицательным");
        }
        if (limit < 1 || limit > 1000) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Размер части должен быть от 1 до 1000");
        }
        Calculation calculation = findCalculation(id);
        long calculationId = calculation.getId();
        // Сразу после «Подобрать» сборки могут ещё писаться в фоне - ждём, чтобы не отдать пустую порцию
        candidateStore.awaitReady(calculationId);
        int total = candidateStore.count(calculationId, false);
        int totalRejected = candidateStore.count(calculationId, true);
        List<CalculationResponseDto.CandidateDto> candidates = withIndexesFrom(
                candidateStore.page(calculationId, false, offset, limit, CalculationResponseDto.CandidateDto.class),
                null, offset);
        List<CalculationResponseDto.RejectedCandidateDto> rejected = includeRejected
                ? candidateStore.page(calculationId, true, rejectedOffset, limit, CalculationResponseDto.RejectedCandidateDto.class)
                : List.of();
        return new CalculationCandidatesPageDto(
                candidates, total, offset + candidates.size() < total,
                rejected, totalRejected, includeRejected && rejectedOffset + rejected.size() < totalRejected);
    }

    private <T> List<T> candidatePage(long calculationId, boolean rejected, T[] inline, Integer limit, Class<T> type) {
        int size = limit == null || limit <= 0 ? Integer.MAX_VALUE : limit;
        int total = candidateStore.count(calculationId, rejected);
        if (total == 0) {
            // Расчёт сохранён до переноса сборок в таблицу – всё лежит в result
            List<T> all = inline == null ? List.of() : List.of(inline);
            return all.size() <= size ? all : all.subList(0, size);
        }
        if (!rejected && size < total) {
            List<Integer> positions = candidateStore.firstPositionsPerGpu(calculationId, size);
            return withIndexes(candidateStore.byPositions(calculationId, false, positions, type), positions);
        }
        return withIndexes(candidateStore.page(calculationId, rejected, 0, size, type), null);
    }

    /**
     * Номер варианта в полном списке: по нему фронт склеивает порции и находит вариант для сравнения.
     * У расчётов до переноса в таблицу его в данных нет – берём позицию.
     */
    @SuppressWarnings("unchecked")
    private <T> List<T> withIndexes(List<T> items, List<Integer> positions) {
        return withIndexesFrom(items, positions, 0);
    }

    @SuppressWarnings("unchecked")
    private <T> List<T> withIndexesFrom(List<T> items, List<Integer> positions, int offset) {
        List<T> result = new ArrayList<>(items.size());
        for (int i = 0; i < items.size(); i++) {
            T item = items.get(i);
            if (item instanceof CalculationResponseDto.CandidateDto candidate && candidate.candidateIndex() == null) {
                item = (T) candidate.withCandidateIndex(positions != null ? positions.get(i) : offset + i);
            }
            result.add(item);
        }
        return result;
    }

    private int candidateTotal(long calculationId, boolean rejected, Object[] inline) {
        int count = candidateStore.count(calculationId, rejected);
        return count == 0 && inline != null ? inline.length : count;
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
            test.setPipelineStages(saved.pipelineStages() != null && saved.pipelineStages() > 0 ? saved.pipelineStages() : 1);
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
        JsonNode parsed = objectMapper.readTree(normalized.toString());
        stripField(parsed, "candidateIndex");
        return parsed;
    }

    private static void stripField(JsonNode node, String fieldName) {
        if (node == null) return;
        if (node instanceof ObjectNode obj) {
            obj.remove(fieldName);
            for (JsonNode child : obj) {
                stripField(child, fieldName);
            }
        } else if (node.isArray()) {
            for (JsonNode child : node) {
                stripField(child, fieldName);
            }
        }
    }
}