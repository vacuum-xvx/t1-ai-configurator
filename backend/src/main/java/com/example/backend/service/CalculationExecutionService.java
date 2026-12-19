package com.example.backend.service;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.IdentityHashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;

import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CompletionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Semaphore;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.Supplier;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

import com.example.backend.calculator.PrecisionSupport;
import com.example.backend.dto.BenchmarkTestSnapshot;
import com.example.backend.dto.CalculationRequestDto;
import com.example.backend.dto.CalculationResponseDto;
import com.example.backend.dto.GpuComparisonResult;
import com.example.backend.dto.MemoryCalculationRequest;
import com.example.backend.dto.MemoryCalculationResult;
import com.example.backend.entity.AiModel;
import com.example.backend.entity.BenchmarkTest;
import com.example.backend.entity.Calculation;
import com.example.backend.entity.ConfigurationType;
import com.example.backend.entity.CostItem;
import com.example.backend.entity.Gpu;
import com.example.backend.entity.GpuConfiguration;
import com.example.backend.entity.ServerPlatform;
import com.example.backend.entity.SettingValue;
import com.example.backend.entity.SettingsVersion;
import com.example.backend.entity.TestSourceType;
import com.example.backend.repository.AiModelRepository;
import com.example.backend.repository.BenchmarkTestRepository;
import com.example.backend.repository.CalculationCandidateStore;
import com.example.backend.repository.CalculationRepository;
import com.example.backend.repository.CostItemRepository;
import com.example.backend.repository.GpuConfigurationRepository;
import com.example.backend.repository.GpuRepository;
import com.example.backend.repository.ServerPlatformRepository;
import com.example.backend.repository.SettingValueRepository;
import com.example.backend.repository.SettingsVersionRepository;

import lombok.RequiredArgsConstructor;
import tools.jackson.databind.ObjectMapper;

@Service
@RequiredArgsConstructor
public class CalculationExecutionService {

    private final CalculationRepository calculationRepository;
    private final AiModelRepository modelRepository;
    private final GpuRepository gpuRepository;
    private final SettingsVersionRepository settingsVersionRepository;
    private final SettingValueRepository settingValueRepository;
    private final CostItemRepository costItemRepository;
    private final MemoryCalculationService memoryCalculationService;
    private final ObjectMapper objectMapper;
    private final ServerPlatformRepository platformRepository;
    private final BenchmarkTestRepository benchmarkTestRepository;
    private final BenchmarkCalibrationService benchmarkCalibrationService;
    private final GpuConfigurationRepository gpuConfigurationRepository;
    private final CalculationCandidateStore candidateStore;

    /** Транзакции – короткие и только вокруг работы с БД: расчёт не держит соединение из пула. */
    private PlatformTransactionManager transactionManager;

    @Autowired(required = false)
    public void setTransactionManager(PlatformTransactionManager transactionManager) {
        this.transactionManager = transactionManager;
    }

    private static final Semaphore CALC_SEMAPHORE = new Semaphore(
            Math.max(2, Math.min(4, Runtime.getRuntime().availableProcessors())),
            true
    );

    private static final ExecutorService BATCH_EXECUTOR = Executors.newFixedThreadPool(
            Math.max(2, Math.min(4, Runtime.getRuntime().availableProcessors())),
            new java.util.concurrent.ThreadFactory() {
                private final AtomicInteger seq = new AtomicInteger(1);

                @Override
                public Thread newThread(Runnable r) {
                    Thread t = new Thread(r, "calc-batch-" + seq.getAndIncrement());
                    t.setDaemon(true);
                    return t;
                }
            }
    );

    /** Запись сборок после ответа: по одной за раз, чтобы не держать в памяти несколько расчётов. */
    private static final java.util.concurrent.ThreadPoolExecutor PERSIST_EXECUTOR = new java.util.concurrent.ThreadPoolExecutor(
            1, 1, 0L, java.util.concurrent.TimeUnit.MILLISECONDS,
            new java.util.concurrent.LinkedBlockingQueue<>(4),
            runnable -> {
                Thread thread = new Thread(runnable, "calc-persist");
                thread.setDaemon(true);
                return thread;
            },
            new java.util.concurrent.ThreadPoolExecutor.CallerRunsPolicy());

    private static final org.slf4j.Logger log =
            org.slf4j.LoggerFactory.getLogger(CalculationExecutionService.class);

    private <T> T inReadTx(Supplier<T> action) {
        if (transactionManager == null) {
            return action.get();
        }
        TransactionTemplate tt = new TransactionTemplate(transactionManager);
        tt.setReadOnly(true);
        return tt.execute(status -> action.get());
    }

    private <T> T inWriteTx(Supplier<T> action) {
        if (transactionManager == null) {
            return action.get();
        }
        return new TransactionTemplate(transactionManager).execute(status -> action.get());
    }

    @Value("${info.app.version:0.0.1-SNAPSHOT}")
    private String applicationVersion;

    public record DeferredFullBundle(
            List<CalculationResponseDto.CandidateDto> indexedCandidates,
            List<CalculationResponseDto.RejectedCandidateDto> rejected
    ) {
    }

    public record CalculationData(
            CalculationResponseDto.CandidateDto selected,
            List<CalculationResponseDto.CandidateDto> candidates,
            List<CalculationResponseDto.RejectedCandidateDto> rejected,
            CalculationResponseDto.ResultDto result,
            Integer totalCandidates,
            Integer totalRejected,
            Supplier<DeferredFullBundle> deferredFullSupplier
    ) {
        public CalculationData(
                CalculationResponseDto.CandidateDto selected,
                List<CalculationResponseDto.CandidateDto> candidates,
                List<CalculationResponseDto.RejectedCandidateDto> rejected,
                CalculationResponseDto.ResultDto result
        ) {
            this(
                    selected,
                    candidates,
                    rejected,
                    result,
                    candidates == null ? 0 : candidates.size(),
                    rejected == null ? 0 : rejected.size(),
                    null
            );
        }

        public CalculationData(
                CalculationResponseDto.CandidateDto selected,
                List<CalculationResponseDto.CandidateDto> candidates,
                List<CalculationResponseDto.RejectedCandidateDto> rejected,
                CalculationResponseDto.ResultDto result,
                Integer totalCandidates,
                Integer totalRejected
        ) {
            this(selected, candidates, rejected, result, totalCandidates, totalRejected, null);
        }
    }

    private record LoadedInputs(
            CalculationRequestDto calculationRequest,
            SettingsVersion settingsVersion,
            AiModel model,
            List<Gpu> catalogGpus,
            Map<String, BigDecimal> settings,
            List<SettingValue> settingValues,
            List<CostItem> costItems,
            List<ServerPlatform> catalogPlatforms,
            List<BenchmarkTest> benchmarkTests
    ) {
    }

    private record EvaluatedConfiguration(
            MemoryCalculationResult memoryResult,
            Gpu gpu,
            ServerPlatform platform,
            CalculationResponseDto.CandidateDto candidate,
            CalculationResponseDto.ResultDto result
    ) {
    }

    public CalculationResponseDto create(CalculationRequestDto request, String authenticatedUsername) {
        return create(request, authenticatedUsername, null);
    }

    public CalculationResponseDto create(
            CalculationRequestDto request,
            String authenticatedUsername,
            Integer initialCandidateLimit
    ) {
        if (authenticatedUsername == null || authenticatedUsername.isBlank()) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Не удалось определить авторизованного пользователя");
        }

        CalculationRequestDto authenticatedRequest = new CalculationRequestDto(
                        request.scenario(),
                        request.model(),
                        request.weightsPrecision(),
                        request.kvPrecision(),
                        request.load(),
                        request.equipment(),
                        request.gpuId(),
                        request.platformId(),
                        request.configurationId(),
                        authenticatedUsername,
                        request.comment()
                );
        return create(authenticatedRequest, true, initialCandidateLimit);
    }

    public CalculationResponseDto create(CalculationRequestDto request) {
        return create(request, true);
    }

    /**
     * Расчёт без записи в историю – для графиков чувствительности (ТЗ 4.2): те же формулы
     * и текущая версия настроек, но точки графика не засоряют историю расчётов.
     */
    public CalculationResponseDto preview(CalculationRequestDto request) {
        return preview(request, null);
    }

    public CalculationResponseDto preview(CalculationRequestDto request, Integer candidateLimit) {
        return create(request, false, candidateLimit);
    }

    public List<CalculationResponseDto> previewBatch(List<CalculationRequestDto> requests) {
        if (requests == null || requests.isEmpty()) {
            return List.of();
        }
        if (requests.size() > 12) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "За один раз можно рассчитать не больше 12 точек");
        }
        CalculationRequestDto first = requests.getFirst();
        boolean sharedScope = requests.stream().allMatch(req -> samePreviewScope(first, req));
        if (!sharedScope) {
            return requests.stream().map(this::preview).toList();
        }
        LoadedInputs base = inReadTx(() -> loadInputs(first));
        List<CalculationResponseDto> results = new ArrayList<>(requests.size());
        CalculationRequestDto baseReq = base.calculationRequest();
        boolean keepBaseEquipment = baseReq.scenario() == CalculationRequestDto.Scenario.OWN_EQUIPMENT
                && baseReq.configurationId() != null;
        for (CalculationRequestDto req : requests) {
            CalculationRequestDto scopedReq = new CalculationRequestDto(
                    baseReq.scenario(),
                    baseReq.model(),
                    req.weightsPrecision(),
                    req.kvPrecision(),
                    req.load(),
                    keepBaseEquipment ? baseReq.equipment() : req.equipment(),
                    baseReq.gpuId(),
                    baseReq.platformId(),
                    baseReq.configurationId(),
                    req.author(),
                    req.comment()
            );
            LoadedInputs pointInputs = new LoadedInputs(
                    scopedReq,
                    base.settingsVersion(),
                    base.model(),
                    base.catalogGpus(),
                    base.settings(),
                    base.settingValues(),
                    base.costItems(),
                    base.catalogPlatforms(),
                    base.benchmarkTests()
            );
            results.add(computeCalculationResponse(req, pointInputs, false, null));
        }
        return results;
    }

    private static boolean samePreviewScope(CalculationRequestDto a, CalculationRequestDto b) {
        return Objects.equals(a.scenario(), b.scenario())
                && Objects.equals(a.model(), b.model())
                && Objects.equals(a.gpuId(), b.gpuId())
                && Objects.equals(a.platformId(), b.platformId())
                && Objects.equals(a.configurationId(), b.configurationId());
    }

    private CalculationResponseDto create(CalculationRequestDto request, boolean save) {
        return create(request, save, null);
    }

    private CalculationResponseDto create(CalculationRequestDto request, boolean save, Integer previewCandidateLimit) {
        LoadedInputs inputs = inReadTx(() -> loadInputs(request));
        return computeCalculationResponse(request, inputs, save, previewCandidateLimit);
    }

    private LoadedInputs loadInputs(CalculationRequestDto request) {
        CalculationRequestDto calculationRequest = request;

        SettingsVersion settingsVersion = settingsVersionRepository
                .findTopByOrderByVersionNumberDesc()
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.INTERNAL_SERVER_ERROR, "В базе данных отсутствуют версии настроек"));

        AiModel model = resolveModel(request);
        GpuConfiguration ownConfiguration = null;

        if (request.scenario() == CalculationRequestDto.Scenario.OWN_EQUIPMENT) {
            if (request.configurationId() != null) {
                ownConfiguration = gpuConfigurationRepository
                        .findDetailedById(request.configurationId())
                        .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Сборка с ID " + request.configurationId() + " не найдена"));

                validateOwnConfiguration(ownConfiguration);

                calculationRequest = new CalculationRequestDto(
                        request.scenario(),
                        request.model(),
                        request.weightsPrecision(),
                        request.kvPrecision(),
                        request.load(),
                        new CalculationRequestDto.EquipmentInput(
                                ownConfiguration.getCardsPerServer(),
                                ownConfiguration.getServers(),
                                request.equipment() == null
                                        ? null
                                        : request.equipment().racks()
                        ),
                        ownConfiguration.getGpu().getId(),
                        ownConfiguration.getPlatform() == null
                                ? null
                                : ownConfiguration.getPlatform().getId(),
                        ownConfiguration.getId(),
                        request.author(),
                        request.comment()
                );
            } else {

                if (request.gpuId() == null) {
                    throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Для ручного оборудования необходимо указать GPU");
                }
                if (request.equipment() == null || request.equipment().cardsPerServer() == null || request.equipment().servers() == null) {
                    throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Для ручного оборудования необходимо указать количество GPU в сервере и количество серверов");
                }
            }
        }
        List<Gpu> catalogGpus = gpuRepository.findAll();

        if (request.scenario() == CalculationRequestDto.Scenario.OWN_EQUIPMENT) {
            Long selectedGpuId = calculationRequest.gpuId();
            catalogGpus = catalogGpus.stream().filter(gpu -> selectedGpuId.equals(gpu.getId())).toList();

            if (catalogGpus.isEmpty()) {
                throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Видеокарта собственного оборудования не найдена");
            }
        }

        if (catalogGpus.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "В каталоге нет видеокарт для расчёта");
        }

        List<SettingValue> settingValues = settingValueRepository.findAllBySettingsVersionId(settingsVersion.getId());
        Map<String, BigDecimal> settings = new LinkedHashMap<>();
        for (SettingValue setting : settingValues) {
            settings.put(setting.getSettingKey(), setting.getValue());
        }

        List<CostItem> costItems = costItemRepository.findAllBySettingsVersionId(settingsVersion.getId());
        // Сборка конкретного заказчика – не платформа для чужой покупки: в новом подборе она
        // участвует, только если её выбрали явно
        Long explicitPlatformId = calculationRequest.platformId();
        List<ServerPlatform> catalogPlatforms = platformRepository.findAllByOrderByNameAsc().stream()
                .filter(platform -> request.scenario() == CalculationRequestDto.Scenario.OWN_EQUIPMENT
                        || platform.getCustomer() == null
                        || platform.getCustomer().isBlank()
                        || platform.getId().equals(explicitPlatformId))
                .toList();
        List<BenchmarkTest> benchmarkTests = mergeBenchmarkTests(
                // Подбор считает модель целиком в видеопамяти: замеры с выгрузкой в ОЗУ не опора
                benchmarkTestRepository.findAllByOrderByMeasuredAtDescIdDesc().stream()
                        .filter(test -> test == null || !test.isOffloaded())
                        .toList(),
                ownConfiguration
        );

        if (request.scenario() == CalculationRequestDto.Scenario.OWN_EQUIPMENT) {
            Long selectedGpuId = calculationRequest.gpuId();
            benchmarkTests = benchmarkTests.stream()
                    .filter(test -> test != null)
                    .filter(test -> test.getGpu() != null)
                    .filter(test -> selectedGpuId.equals(test.getGpu().getId()))
                    .toList();
        }

        return new LoadedInputs(
                calculationRequest,
                settingsVersion,
                model,
                catalogGpus,
                settings,
                settingValues,
                costItems,
                catalogPlatforms,
                benchmarkTests
        );
    }

    private CalculationResponseDto computeCalculationResponse(
            CalculationRequestDto request,
            LoadedInputs inputs,
            boolean save,
            Integer previewCandidateLimit
    ) {
        CalculationRequestDto calculationRequest = inputs.calculationRequest();
        SettingsVersion settingsVersion = inputs.settingsVersion();
        AiModel model = inputs.model();
        List<Gpu> catalogGpus = inputs.catalogGpus();
        Map<String, BigDecimal> settings = inputs.settings();
        List<CostItem> costItems = inputs.costItems();
        List<ServerPlatform> catalogPlatforms = inputs.catalogPlatforms();
        List<BenchmarkTest> benchmarkTests = inputs.benchmarkTests();

        // С лимитом полностью собираем только первые варианты, остальные - потом (в фоне для сохранения)
        Integer effectiveLimit = previewCandidateLimit;

        CalculationData calculationData = calculate(
                calculationRequest,
                model,
                catalogGpus,
                catalogPlatforms,
                settings,
                costItems,
                benchmarkTests,
                effectiveLimit
        );

        CalculationResponseDto.CandidateDto selected = calculationData.selected();
        List<CalculationResponseDto.CandidateDto> candidates = calculationData.candidates();
        List<CalculationResponseDto.RejectedCandidateDto> rejected = calculationData.rejected();
        CalculationResponseDto.ResultDto result = calculationData.result();
        if (!save) {
            return new CalculationResponseDto(
                    null, Instant.now(), request.author(), calculationRequest.scenario().name(),
                    settingsVersion.getId(), applicationVersion,
                    selected, candidates, rejected, result, calculationRequest,
                    calculationData.totalCandidates(), calculationData.totalRejected());
        }
        List<CalculationResponseDto.CandidateDto> indexedCandidates = candidates == null
                ? List.of()
                : indexCandidates(candidates);
        List<CalculationResponseDto.RejectedCandidateDto> allRejected = rejected == null ? List.of() : rejected;
        // Есть отложенная часть - в ответе и в result только первые варианты, все сборки допишет фон
        Supplier<DeferredFullBundle> deferred = calculationData.deferredFullSupplier();
        int totalCandidates = calculationData.totalCandidates() != null ? calculationData.totalCandidates() : indexedCandidates.size();
        int totalRejected = calculationData.totalRejected() != null ? calculationData.totalRejected() : allRejected.size();

        Gpu selectedGpu = selected == null ? null : findGpu(catalogGpus, selected.gpuName());
        Calculation calculation = new Calculation();

        calculation.setCreatedAt(Instant.now());
        calculation.setAuthor(
                request.author() == null || request.author().isBlank()
                        ? "user"
                        : request.author().trim()
        );
        calculation.setScenario(calculationRequest.scenario().name());
        calculation.setSettingsVersionId(settingsVersion.getId());
        calculation.setApplicationVersion(applicationVersion);
        // Для списков – выбранный вариант, иначе первый кандидат
        CalculationResponseDto.CandidateDto headline = selected != null
                ? selected
                : indexedCandidates.isEmpty() ? null : indexedCandidates.get(0);
        calculation.setModelName(model.getName());
        calculation.setGpuName(headline == null ? null : headline.gpuName());
        calculation.setTotalTcoRub(headline == null ? null : headline.totalTcoRub());
        calculation.setCandidatesReady(deferred == null);
        calculation.setTotalCandidates(totalCandidates);
        calculation.setTotalRejected(totalRejected);

        try {
            calculation.setInputData(
                    objectMapper.writeValueAsString(calculationRequest)
            );

            calculation.setCatalogSnapshot(
                    objectMapper.writeValueAsString(
                            buildCatalogSnapshot(
                                    model,
                                    selectedGpu,
                                    settingsVersion,
                                    catalogGpus,
                                    catalogPlatforms,
                                    inputs.settingValues(),
                                    costItems,
                                    benchmarkTests
                            )
                    )
            );

            // Целиком списки – в calculation_candidates, здесь только начало для быстрого открытия
            Map<String, Object> resultSnapshot = new LinkedHashMap<>();
            resultSnapshot.put("selected", selected);
            resultSnapshot.put("candidates", head(indexedCandidates, CalculationCandidateStore.INLINE));
            resultSnapshot.put("rejectedCandidates", head(allRejected, CalculationCandidateStore.INLINE));
            resultSnapshot.put("result", result);

            calculation.setResult(
                    objectMapper.writeValueAsString(resultSnapshot)
            );

        } catch (Exception exception) {
            throw new IllegalStateException("Не удалось сохранить снимок расчёта", exception);
        }

        Calculation saved = inWriteTx(() -> {
            Calculation row = calculationRepository.save(calculation);
            if (deferred == null) {
                candidateStore.save(row.getId(), indexedCandidates, allRejected);
            }
            return row;
        });
        if (deferred != null) {
            long calculationId = saved.getId();
            // Очередь занята - пишем сразу в этом запросе: медленнее, но ничего не теряем
            PERSIST_EXECUTOR.execute(() -> persistDeferred(calculationId, deferred));
        }

        return new CalculationResponseDto(
                saved.getId(),
                saved.getCreatedAt(),
                saved.getAuthor(),
                saved.getScenario(),
                saved.getSettingsVersionId(),
                saved.getApplicationVersion(),
                selected,
                indexedCandidates,
                allRejected,
                result,
                calculationRequest,
                totalCandidates,
                totalRejected
        );
    }

    /** Фон: собрать оставшиеся варианты и записать все сборки. Ошибка - расчёт остаётся с первыми вариантами. */
    private void persistDeferred(long calculationId, Supplier<DeferredFullBundle> deferred) {
        long started = System.currentTimeMillis();
        try {
            DeferredFullBundle bundle = deferred.get();
            inWriteTx(() -> {
                candidateStore.save(calculationId, bundle.indexedCandidates(), bundle.rejected());
                candidateStore.markReady(calculationId);
                return null;
            });
            log.debug("Сборки расчёта {} записаны за {} мс", calculationId, System.currentTimeMillis() - started);
        } catch (RuntimeException exception) {
            log.error("Не удалось записать сборки расчёта {}: {}", calculationId, exception.getMessage(), exception);
            inWriteTx(() -> {
                candidateStore.markReady(calculationId);
                return null;
            });
        }
    }

    /** После перезапуска фон не продолжится: незаконченные расчёты остаются с первыми вариантами. */
    @org.springframework.context.event.EventListener(org.springframework.boot.context.event.ApplicationReadyEvent.class)
    public void releaseUnfinishedCalculations() {
        int released = candidateStore.releaseUnfinished();
        if (released > 0) {
            log.warn("Расчётов с недописанными сборками после перезапуска: {}", released);
        }
    }

    private static <T> List<T> head(List<T> items, int limit) {
        return items.size() <= limit ? items : items.subList(0, limit);
    }

    private static List<CalculationResponseDto.CandidateDto> indexCandidates(
            List<CalculationResponseDto.CandidateDto> candidates) {
        List<CalculationResponseDto.CandidateDto> indexed = new ArrayList<>(candidates.size());
        for (int i = 0; i < candidates.size(); i++) {
            CalculationResponseDto.CandidateDto item = candidates.get(i);
            indexed.add(item.candidateIndex() != null ? item : item.withCandidateIndex(i));
        }
        return List.copyOf(indexed);
    }

    /** В «Своём оборудовании» разрешены сборки BUILD и серверы заказчика с картами (fromPlatformId). */
    public static void validateOwnConfiguration(GpuConfiguration ownConfiguration) {
        if (ownConfiguration.getConfigurationType() != ConfigurationType.BUILD
                && ownConfiguration.getFromPlatformId() == null) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Для собственного оборудования разрешены только сборки типа BUILD или серверы заказчика"
            );
        }

        if (ownConfiguration.getGpu() == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "В выбранной сборке не указана GPU");
        }
    }

    /** Объединяет общий каталог тестов и тесты сборки без дублей (чтобы подхватывались новые замеры со стендов). */
    public static List<BenchmarkTest> mergeBenchmarkTests(
            List<BenchmarkTest> catalogTests,
            GpuConfiguration ownConfiguration
    ) {
        List<BenchmarkTest> base = catalogTests == null ? List.of() : catalogTests;
        if (ownConfiguration == null || ownConfiguration.getTests() == null || ownConfiguration.getTests().isEmpty()) {
            return base;
        }
        Map<Long, BenchmarkTest> merged = new LinkedHashMap<>();
        List<BenchmarkTest> extra = new ArrayList<>();
        for (BenchmarkTest test : base) {
            if (test == null) {
                continue;
            }
            if (test.getId() == null) {
                extra.add(test);
            } else {
                merged.put(test.getId(), test);
            }
        }
        for (BenchmarkTest test : ownConfiguration.getTests()) {
            if (test == null) {
                continue;
            }
            if (test.getId() == null) {
                extra.add(test);
            } else {
                merged.putIfAbsent(test.getId(), test);
            }
        }
        List<BenchmarkTest> result = new ArrayList<>(merged.values());
        result.addAll(extra);
        return result;
    }

    /**
     * Расчёт кандидатов. При автоподборе батча перебираются размеры батча (сессий на копию):
     * для каждой пары GPU и платформы остаётся самый дешёвый по TCO вариант, который укладывается
     * в память и задержки, а в «Не подошли» – только то, что не подошло ни при каком батче.
     */
    public CalculationData calculate(
            CalculationRequestDto request,
            AiModel model,
            List<Gpu> gpus,
            List<ServerPlatform> platforms,
            Map<String, BigDecimal> settings,
            List<CostItem> costItems,
            List<BenchmarkTest> benchmarkTests
    ) {
        return calculate(request, model, gpus, platforms, settings, costItems, benchmarkTests, null);
    }

    private CalculationData calculate(
            CalculationRequestDto request,
            AiModel model,
            List<Gpu> gpus,
            List<ServerPlatform> platforms,
            Map<String, BigDecimal> settings,
            List<CostItem> costItems,
            List<BenchmarkTest> benchmarkTests,
            Integer candidateLimit
    ) {
        CalculationData data = calculateCore(request, model, gpus, platforms, settings, costItems, benchmarkTests, candidateLimit);
        CalculationResponseDto.ResultDto result = data.result();
        // Своё оборудование не держит нагрузку: ищем настройки, при которых хватит без докупки
        // Модель не поместилась (selected == null) или железа не хватает – в обоих случаях
        // советы по точности считаем полным пересчётом: память, задержки, поток и сессии
        boolean insufficient = data.selected() == null
                || result == null
                || result.placement() == null
                || !Boolean.TRUE.equals(result.placement().equipmentSufficient());
        if (request.scenario() != CalculationRequestDto.Scenario.OWN_EQUIPMENT || !insufficient) {
            return data;
        }
        List<CalculationResponseDto.SettingAlternativeDto> changes = calculateSettingAlternatives(
                request, model, gpus, platforms, settings, costItems, benchmarkTests,
                data.selected() == null || result == null ? null : result.placement());
        if (changes.isEmpty() || result == null) {
            return data;
        }
        CalculationResponseDto.MemoryAlternativesDto alternatives = result.alternatives() == null
                ? CalculationResponseDto.MemoryAlternativesDto.onlySettingChanges(changes)
                : result.alternatives().withSettingChanges(changes);
        return new CalculationData(data.selected(), data.candidates(), data.rejected(),
                new CalculationResponseDto.ResultDto(result.memory(), result.performance(), result.placement(),
                        result.cost(), result.yearlyCosts(), result.warnings(), alternatives));
    }

    /**
     * Другие точности весов и KV-кэша на том же оборудовании – полный пересчёт, а не только память:
     * важно, хватит ли потока и сессий. Только то, что карта считает; лучшие – сверху.
     */
    private List<CalculationResponseDto.SettingAlternativeDto> calculateSettingAlternatives(
            CalculationRequestDto request,
            AiModel model,
            List<Gpu> gpus,
            List<ServerPlatform> platforms,
            Map<String, BigDecimal> settings,
            List<CostItem> costItems,
            List<BenchmarkTest> benchmarkTests,
            CalculationResponseDto.PlacementDto currentPlacement
    ) {
        if (gpus.size() != 1) {
            return List.of();
        }
        Gpu gpu = gpus.get(0);
        Set<String> gpuPrecisions = precisionSet(gpu.getSupportedPrecisions());
        Set<String> modelPrecisions = precisionSet(model.getPrecisions());
        String weights = request.weightsPrecision();
        String kv = request.kvPrecision();
        double weightBytes = bytesPerWeight(weights);
        boolean kvFp8Possible = bytesPerWeight(kv) > 1.0 && PrecisionSupport.supports(gpuPrecisions, "FP8");

        List<String[]> variants = new ArrayList<>();
        if (kvFp8Possible) {
            variants.add(new String[]{weights, "FP8"});
        }
        for (String precision : List.of("FP8", "INT8", "INT4", "FP4")) {
            if (bytesPerWeight(precision) >= weightBytes || !PrecisionSupport.supports(gpuPrecisions, precision)) {
                continue;
            }
            variants.add(new String[]{precision, kv});
            if (kvFp8Possible) {
                variants.add(new String[]{precision, "FP8"});
            }
        }

        // Модель сейчас не помещается – полезен любой вариант, при котором она встаёт
        int currentAdditional = currentPlacement == null
                ? Integer.MAX_VALUE
                : currentPlacement.additionalServers() == null ? 0 : currentPlacement.additionalServers();
        Integer existingServers = currentPlacement != null && currentPlacement.existingServers() != null
                ? currentPlacement.existingServers()
                : request.equipment() == null ? null : request.equipment().servers();
        List<CalculationResponseDto.SettingAlternativeDto> result = new ArrayList<>();
        for (String[] variant : variants) {
            String weightsPrecision = variant[0];
            String kvPrecision = variant[1];
            boolean modelHasVariant = weightsPrecision.equalsIgnoreCase(weights)
                    || PrecisionSupport.modelOffers(modelPrecisions, weightsPrecision);
            AiModel subject = modelHasVariant ? model : withWeightVariant(model, weightsPrecision);
            CalculationRequestDto changed = new CalculationRequestDto(
                    request.scenario(), request.model(), weightsPrecision, kvPrecision, request.load(),
                    request.equipment(), request.gpuId(), request.platformId(), request.configurationId(),
                    request.author(), request.comment());
            CalculationData run;
            try {
                run = calculateCore(changed, subject, gpus, platforms, settings, costItems, benchmarkTests);
            } catch (ResponseStatusException | IllegalArgumentException | ArithmeticException exception) {
                continue;
            }
            if (run.selected() == null || run.result() == null || run.result().placement() == null) {
                continue;
            }
            CalculationResponseDto.PlacementDto placement = run.result().placement();
            if (existingServers == null) {
                existingServers = placement.existingServers();
            }
            boolean sufficient = Boolean.TRUE.equals(placement.equipmentSufficient());
            int additional = placement.additionalServers() == null ? 0 : placement.additionalServers();
            if (!sufficient && additional >= currentAdditional) {
                continue;  // не помогает – не показываем
            }
            CalculationResponseDto.PerformanceDto performance = run.result().performance() != null
                    ? run.result().performance()
                    : run.selected().performance();
            Integer workingCopies = existingServers != null && placement.copiesPerServer() != null
                    ? Math.max(0, placement.copiesOn(existingServers)
                            - (placement.reserveCopies() == null ? 0 : placement.reserveCopies()))
                    : null;
            BigDecimal rps = workingCopies != null && performance != null && performance.rps() != null
                    ? performance.rps().multiply(BigDecimal.valueOf(workingCopies))
                    : null;
            Integer sessions = workingCopies != null && run.selected().sessionsPerCopy() != null
                    ? workingCopies * run.selected().sessionsPerCopy()
                    : null;
            result.add(new CalculationResponseDto.SettingAlternativeDto(
                    weightsPrecision, kvPrecision, sufficient, rps, sessions, additional,
                    run.selected().ttftP99Ms(), run.selected().tpotP99Ms(), modelHasVariant));
        }
        // Сначала то, что держит нагрузку; при равенстве – меньше докупать и меньше потерь качества
        result.sort(Comparator
                .comparing((CalculationResponseDto.SettingAlternativeDto item) -> !Boolean.TRUE.equals(item.sufficient()))
                .thenComparing(item -> item.additionalServers() == null ? 0 : item.additionalServers())
                .thenComparing(item -> -bytesPerWeight(item.weightsPrecision()) - bytesPerWeight(item.kvPrecision())));
        return result.size() > 4 ? List.copyOf(result.subList(0, 4)) : result;
    }

    private record PreparedCatalog(
            List<Gpu> filteredGpus,
            Map<String, Gpu> gpuByName,
            List<ServerPlatform> filteredPlatforms,
            Map<String, List<ServerPlatform>> platformsByFormFactor,
            List<CalculationResponseDto.RejectedCandidateDto> initialRejected,
            Map<Long, List<BenchmarkTest>> testsByGpuId
    ) {}

    private record FastBatchCandidate(
            int batchSessions,
            CalculationRequestDto batchRequest,
            MemoryCalculationResult memoryResult,
            Gpu gpu,
            ServerPlatform platform,
            BenchmarkCalibrationService.CalibrationResult calibration,
            BigDecimal totalTcoRub,
            int servers,
            BigDecimal capexRub
    ) {}

    private record PerformanceDiagnostic(
            MemoryCalculationResult memory,
            BenchmarkCalibrationService.CalibrationResult calibration,
            String reason
    ) {}

    private record FastBatchRun(
            CalculationRequestDto batchRequest,
            FastBatchCandidate best,
            Map<String, FastBatchCandidate> bestByPair,
            List<CalculationResponseDto.RejectedCandidateDto> rejected,
            MemoryCalculationResult bestMemoryDiagnostic,
            ServerPlatform diagnosticPlatform,
            CalculationResponseDto.ResultDto diagnosticResult,
            Gpu diagnosticGpu,
            PerformanceDiagnostic bestPerfDiagnostic
    ) {}

    private CalculationData calculateCore(
            CalculationRequestDto request,
            AiModel model,
            List<Gpu> gpus,
            List<ServerPlatform> platforms,
            Map<String, BigDecimal> settings,
            List<CostItem> costItems,
            List<BenchmarkTest> benchmarkTests
    ) {
        return calculateCore(request, model, gpus, platforms, settings, costItems, benchmarkTests, null);
    }

    private CalculationData calculateCore(
            CalculationRequestDto request,
            AiModel model,
            List<Gpu> gpus,
            List<ServerPlatform> platforms,
            Map<String, BigDecimal> settings,
            List<CostItem> costItems,
            List<BenchmarkTest> benchmarkTests,
            Integer candidateLimit
    ) {
        List<BenchmarkTest> eligibleTests = benchmarkTests == null
                ? List.of()
                : benchmarkTests.stream()
                        .filter(Objects::nonNull)
                        .filter(test -> test.getSourceType() != null
                                && test.getSourceType() != TestSourceType.SIMULATOR
                                && test.getSourceType() != TestSourceType.UNVERIFIED_API)
                        .filter(test -> !test.isOffloaded())
                        .filter(test -> test.getModel() != null && test.getGpu() != null)
                        .toList();

        if (!Boolean.TRUE.equals(request.load().autoBatch())) {
            return calculateForBatch(request, model, gpus, platforms, settings, costItems, eligibleTests, null, true);
        }

        boolean throttle = gpus != null && gpus.size() > 1;
        boolean acquired = false;
        if (throttle) {
            try {
                CALC_SEMAPHORE.acquire();
                acquired = true;
            } catch (InterruptedException ex) {
                Thread.currentThread().interrupt();
                throw new IllegalStateException("Расчёт прерван", ex);
            }
        }
        try {
            return calculateAutoBatchCore(request, model, gpus, platforms, settings, costItems, eligibleTests, candidateLimit);
        } finally {
            if (acquired) {
                CALC_SEMAPHORE.release();
            }
        }
    }

    private CalculationData calculateAutoBatchCore(
            CalculationRequestDto request,
            AiModel model,
            List<Gpu> gpus,
            List<ServerPlatform> platforms,
            Map<String, BigDecimal> settings,
            List<CostItem> costItems,
            List<BenchmarkTest> eligibleTests,
            Integer candidateLimit
    ) {
        PreparedCatalog prepared = prepareCatalog(request, model, gpus, platforms, eligibleTests, true);
        List<Integer> sizes = batchSizes(request.load().totalSessions());
        int smallestSessions = sizes.getLast();

        // Быстрый путь для NEW_SELECTION: в переборе батчей считаем только TCO/CAPEX/серверы,
        // а полные ResultDto + CandidateDto строим один раз только для финальных пар (GPU × платформа).
        if (canUseFastBatchScoring(request, prepared, settings)) {
            List<FastBatchRun> runs;
            if (sizes.size() <= 1) {
                runs = List.of(evaluateFastBatch(
                        withSessions(request, sizes.getFirst()), model, prepared, settings, costItems, true));
            } else {
                List<CompletableFuture<FastBatchRun>> futures = new ArrayList<>(sizes.size());
                for (int sessions : sizes) {
                    boolean collectRej = sessions == smallestSessions;
                    CalculationRequestDto batchReq = withSessions(request, sessions);
                    futures.add(CompletableFuture.supplyAsync(
                            () -> evaluateFastBatch(batchReq, model, prepared, settings, costItems, collectRej),
                            BATCH_EXECUTOR));
                }
                runs = joinFutures(futures);
            }

            Map<String, FastBatchCandidate> bestByPair = new LinkedHashMap<>();
            FastBatchRun bestRun = null;
            FastBatchRun smallestBatchRun = null;
            for (FastBatchRun run : runs) {
                for (Map.Entry<String, FastBatchCandidate> entry : run.bestByPair().entrySet()) {
                    bestByPair.merge(entry.getKey(), entry.getValue(),
                            (current, next) -> safeTco(next.totalTcoRub()).compareTo(safeTco(current.totalTcoRub())) < 0 ? next : current);
                }
                if (run.best() != null && (bestRun == null
                        || safeTco(run.best().totalTcoRub()).compareTo(safeTco(bestRun.best().totalTcoRub())) < 0)) {
                    bestRun = run;
                }
                smallestBatchRun = run;
            }

            List<FastBatchCandidate> winners = new ArrayList<>(bestByPair.values());
            winners.sort(Comparator.comparing((FastBatchCandidate item) -> safeTco(item.totalTcoRub())));

            List<CalculationResponseDto.RejectedCandidateDto> rejected = smallestBatchRun == null
                    ? List.of()
                    : smallestBatchRun.rejected().stream()
                            .filter(item -> !bestByPair.containsKey(pairKey(item.gpuId(), item.platformId())))
                            .toList();
            int fullCandidates = winners.size();
            int fullRejected = rejected.size();

            if (bestRun == null) {
                List<CalculationResponseDto.RejectedCandidateDto> slicedRejected =
                        candidateLimit != null && candidateLimit > 0 && rejected.size() > candidateLimit
                                ? List.copyOf(rejected.subList(0, candidateLimit))
                                : rejected;
                return new CalculationData(
                        null,
                        List.of(),
                        slicedRejected,
                        buildEmptyOrDiagnosticResult(smallestBatchRun, request, model, settings, costItems),
                        fullCandidates,
                        fullRejected
                );
            }

            if (candidateLimit != null && candidateLimit > 0 && winners.size() > candidateLimit) {
                Set<Integer> chosenIndices = new LinkedHashSet<>();
                Set<String> seenGpus = new HashSet<>();
                for (int i = 0; i < winners.size() && chosenIndices.size() < candidateLimit; i++) {
                    FastBatchCandidate w = winners.get(i);
                    String gpuKey = CalculationResponseDto.gpuIdentityKey(w.gpu().getId(), w.gpu().getName(), i);
                    if (seenGpus.add(gpuKey)) {
                        chosenIndices.add(i);
                    }
                }
                for (int i = 0; i < winners.size() && chosenIndices.size() < candidateLimit; i++) {
                    chosenIndices.add(i);
                }
                List<Integer> sortedIndices = new ArrayList<>(chosenIndices);
                Collections.sort(sortedIndices);
                List<FastBatchCandidate> selectedWinners = new ArrayList<>(sortedIndices.size());
                for (int idx : sortedIndices) {
                    selectedWinners.add(winners.get(idx));
                }
                Map<FastBatchCandidate, EvaluatedConfiguration> materialized = materializeFastCandidates(
                        selectedWinners, bestRun.best(), model, settings, costItems);
                List<CalculationResponseDto.CandidateDto> candidates = new ArrayList<>(sortedIndices.size());
                for (int idx : sortedIndices) {
                    candidates.add(materialized.get(winners.get(idx)).candidate().withCandidateIndex(idx));
                }
                List<CalculationResponseDto.RejectedCandidateDto> slicedRejected = rejected.size() > candidateLimit
                        ? List.copyOf(rejected.subList(0, candidateLimit))
                        : rejected;
                EvaluatedConfiguration selectedEval = materialized.get(bestRun.best());
                Supplier<DeferredFullBundle> deferredSupplier = () -> {
                    List<FastBatchCandidate> remaining = new ArrayList<>(Math.max(0, winners.size() - selectedWinners.size()));
                    for (FastBatchCandidate winner : winners) {
                        if (!materialized.containsKey(winner)) {
                            remaining.add(winner);
                        }
                    }
                    Map<FastBatchCandidate, EvaluatedConfiguration> restMap = remaining.isEmpty()
                            ? Map.of()
                            : materializeFastCandidates(remaining, null, model, settings, costItems);
                    List<CalculationResponseDto.CandidateDto> allIndexed = new ArrayList<>(winners.size());
                    for (int i = 0; i < winners.size(); i++) {
                        FastBatchCandidate w = winners.get(i);
                        EvaluatedConfiguration ev = materialized.get(w);
                        if (ev == null) {
                            ev = restMap.get(w);
                        }
                        allIndexed.add(ev.candidate().withCandidateIndex(i));
                    }
                    return new DeferredFullBundle(List.copyOf(allIndexed), rejected);
                };
                return new CalculationData(
                        selectedEval.candidate(), candidates, slicedRejected, selectedEval.result(),
                        fullCandidates, fullRejected, deferredSupplier);
            }

            Map<FastBatchCandidate, EvaluatedConfiguration> materialized = materializeFastCandidates(
                    winners, bestRun.best(), model, settings, costItems);

            List<CalculationResponseDto.CandidateDto> candidates = new ArrayList<>(winners.size());
            for (FastBatchCandidate winner : winners) {
                candidates.add(materialized.get(winner).candidate());
            }
            EvaluatedConfiguration selectedEval = materialized.get(bestRun.best());
            return new CalculationData(
                    selectedEval.candidate(), candidates, rejected, selectedEval.result(), fullCandidates, fullRejected);
        }

        List<CalculationData> runs;
        if (sizes.size() <= 1) {
            runs = List.of(calculateForBatch(
                    withSessions(request, sizes.getFirst()), model, gpus, platforms, settings, costItems, eligibleTests, prepared, true));
        } else {
            List<CompletableFuture<CalculationData>> futures = new ArrayList<>(sizes.size());
            for (int sessions : sizes) {
                boolean collectRej = sessions == smallestSessions;
                CalculationRequestDto batchReq = withSessions(request, sessions);
                PreparedCatalog batchPrepared = collectRej
                        ? prepared
                        : new PreparedCatalog(
                                prepared.filteredGpus(),
                                prepared.gpuByName(),
                                prepared.filteredPlatforms(),
                                prepared.platformsByFormFactor(),
                                List.of(),
                                prepared.testsByGpuId());
                futures.add(CompletableFuture.supplyAsync(
                        () -> calculateForBatch(batchReq, model, gpus, platforms, settings, costItems, eligibleTests, batchPrepared, collectRej),
                        BATCH_EXECUTOR));
            }
            runs = joinFutures(futures);
        }

        Map<String, CalculationResponseDto.CandidateDto> bestByPair = new LinkedHashMap<>();
        CalculationData bestRun = null;
        CalculationData smallestBatchRun = null;

        for (CalculationData run : runs) {
            for (CalculationResponseDto.CandidateDto candidate : run.candidates()) {
                bestByPair.merge(pairKey(candidate.gpuId(), candidate.platformId()), candidate,
                        (current, next) -> tco(next).compareTo(tco(current)) < 0 ? next : current);
            }
            if (run.selected() != null && (bestRun == null || tco(run.selected()).compareTo(tco(bestRun.selected())) < 0)) {
                bestRun = run;
            }
            smallestBatchRun = run;
        }

        List<CalculationResponseDto.CandidateDto> candidates = bestByPair.values().stream()
                .sorted(Comparator.comparing(this::tco))
                .toList();
        // Причина отказа – из прогона с самым маленьким батчем: там самые мягкие условия по памяти и задержкам
        List<CalculationResponseDto.RejectedCandidateDto> rejected = smallestBatchRun.rejected().stream()
                .filter(item -> !bestByPair.containsKey(pairKey(item.gpuId(), item.platformId())))
                .toList();

        return bestRun == null
                ? new CalculationData(null, List.of(), rejected, smallestBatchRun.result())
                : new CalculationData(bestRun.selected(), candidates, rejected, bestRun.result());
    }

    private static CalculationRequestDto withSessions(CalculationRequestDto request, int sessions) {
        return new CalculationRequestDto(
                request.scenario(), request.model(), request.weightsPrecision(), request.kvPrecision(),
                request.load().withSessionsPerCopy(sessions), request.equipment(),
                request.gpuId(), request.platformId(), request.configurationId(),
                request.author(), request.comment());
    }

    /** Размеры батча для перебора: все сессии, их половины до одной и степени двойки, по убыванию. */
    static List<Integer> batchSizes(int totalSessions) {
        java.util.TreeSet<Integer> sizes = new java.util.TreeSet<>(Comparator.reverseOrder());
        for (int size = totalSessions; size > 1; size = (size + 1) / 2) {
            sizes.add(size);
        }
        for (int size = 1; size <= totalSessions; size *= 2) {
            sizes.add(size);
        }
        sizes.add(1);
        return List.copyOf(sizes);
    }

    private static String pairKey(Long gpuId, Long platformId) {
        return gpuId + ":" + platformId;
    }

    private BigDecimal tco(CalculationResponseDto.CandidateDto candidate) {
        return candidate.totalTcoRub() == null ? BigDecimal.valueOf(Long.MAX_VALUE) : candidate.totalTcoRub();
    }

    private static BigDecimal safeTco(BigDecimal value) {
        return value == null ? BigDecimal.valueOf(Long.MAX_VALUE) : value;
    }

    private static <T> List<T> joinFutures(List<CompletableFuture<T>> futures) {
        List<T> results = new ArrayList<>(futures.size());
        for (CompletableFuture<T> future : futures) {
            try {
                results.add(future.join());
            } catch (CompletionException ex) {
                Throwable cause = ex.getCause();
                if (cause instanceof RuntimeException runtime) {
                    throw runtime;
                }
                throw ex;
            }
        }
        return results;
    }

    private static Long gpuCacheKey(Gpu gpu) {
        return gpu.getId() != null ? gpu.getId() : (long) System.identityHashCode(gpu);
    }

    private PreparedCatalog prepareCatalog(
            CalculationRequestDto request,
            AiModel model,
            List<Gpu> gpus,
            List<ServerPlatform> platforms,
            List<BenchmarkTest> eligibleTests,
            boolean collectInitialRejections
    ) {
        validateModelForCalculation(model);
        List<Gpu> selectedGpus = gpus.stream()
                .filter(gpu -> request.gpuId() == null || request.gpuId().equals(gpu.getId()))
                .toList();
        if (request.gpuId() != null && selectedGpus.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Указанная GPU не найдена");
        }

        List<CalculationResponseDto.RejectedCandidateDto> rejected = new ArrayList<>();
        List<Gpu> filteredGpus = new ArrayList<>(selectedGpus.size());
        Map<String, Gpu> gpuByName = new HashMap<>(selectedGpus.size() * 2);

        for (Gpu gpu : selectedGpus) {
            String error = getGpuDataError(
                    gpu,
                    request.weightsPrecision(),
                    request.scenario() != CalculationRequestDto.Scenario.OWN_EQUIPMENT
            );
            if (error != null) {
                if (collectInitialRejections) {
                    String code = error.contains("не поддерживает точность") ? "UNSUPPORTED_PRECISION" : "MISSING_GPU_DATA";
                    rejected.add(new CalculationResponseDto.RejectedCandidateDto(
                            gpu.getId(), gpu.getName(), null, null, null, code, error, null, null));
                }
                continue;
            }
            filteredGpus.add(gpu);
            if (gpu.getName() != null) {
                gpuByName.putIfAbsent(gpu.getName().toLowerCase(Locale.ROOT), gpu);
            }
        }

        List<ServerPlatform> selectedPlatforms;
        if (request.scenario() == CalculationRequestDto.Scenario.OWN_EQUIPMENT && request.platformId() == null) {
            selectedPlatforms = List.of();
        } else {
            selectedPlatforms = platforms.stream()
                    .filter(platform -> request.platformId() == null || request.platformId().equals(platform.getId()))
                    .toList();
        }

        if (request.platformId() != null && selectedPlatforms.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Указанная серверная платформа не найдена");
        }

        List<ServerPlatform> filteredPlatforms = new ArrayList<>(selectedPlatforms.size());
        Map<String, List<ServerPlatform>> platformsByFormFactor = new HashMap<>();
        for (ServerPlatform platform : selectedPlatforms) {
            String error = getPlatformDataError(platform);
            if (error != null) {
                if (collectInitialRejections) {
                    for (Gpu gpu : filteredGpus) {
                        rejected.add(new CalculationResponseDto.RejectedCandidateDto(
                                gpu.getId(), gpu.getName(), platform.getId(), platform.getName(),
                                null, "MISSING_PLATFORM_DATA", error, null, null));
                    }
                }
                continue;
            }
            filteredPlatforms.add(platform);
            String ff = normalizeFormFactor(platform.getGpuFormFactor());
            if (ff != null) {
                platformsByFormFactor.computeIfAbsent(ff, ignored -> new ArrayList<>()).add(platform);
            }
        }

        Map<Long, List<BenchmarkTest>> testsByGpuId = new HashMap<>();
        if (eligibleTests != null) {
            for (BenchmarkTest test : eligibleTests) {
                if (test != null && test.getGpu() != null) {
                    testsByGpuId.computeIfAbsent(gpuCacheKey(test.getGpu()), ignored -> new ArrayList<>()).add(test);
                }
            }
        }

        return new PreparedCatalog(filteredGpus, gpuByName, filteredPlatforms, platformsByFormFactor, rejected, testsByGpuId);
    }

    private boolean canUseFastBatchScoring(
            CalculationRequestDto request,
            PreparedCatalog prepared,
            Map<String, BigDecimal> settings
    ) {
        if (request.scenario() == CalculationRequestDto.Scenario.OWN_EQUIPMENT || prepared.filteredPlatforms().isEmpty()) {
            return false;
        }
        try {
            BigDecimal warrantyRate = setting(settings, new BigDecimal("0.10"), "warranty_rate", "warranty_percent");
            if (warrantyRate.compareTo(BigDecimal.ONE) > 0) {
                warrantyRate = warrantyRate.divide(new BigDecimal("100"), 6, RoundingMode.HALF_UP);
            }
            if (warrantyRate.signum() < 0) {
                return false;
            }
            int horizonYears = setting(settings, BigDecimal.valueOf(5), "tco_horizon_years", "horizon_years").intValueExact();
            if (horizonYears < 1) {
                return false;
            }
            BigDecimal pue = requiredSetting(settings, "pue");
            BigDecimal electricityTariff = requiredSetting(settings, "electricity_tariff", "electricity_tariff_rub_kwh");
            return pue.signum() > 0 && electricityTariff.signum() >= 0;
        } catch (RuntimeException ex) {
            return false;
        }
    }

    private FastBatchRun evaluateFastBatch(
            CalculationRequestDto request,
            AiModel model,
            PreparedCatalog prepared,
            Map<String, BigDecimal> settings,
            List<CostItem> costItems,
            boolean collectRejections
    ) {
        MemoryCalculationRequest memoryRequest = toMemoryRequest(request, model);
        GpuComparisonResult comparison = prepared.filteredGpus().isEmpty()
                ? null
                : memoryCalculationService.calculateSnapshotVariants(
                        memoryRequest, model, prepared.filteredGpus(), settings);

        BigDecimal reserveRate;
        if (request.load().rpsReservePercent() != null) {
            reserveRate = request.load().rpsReservePercent().divide(new BigDecimal("100"), 6, RoundingMode.HALF_UP);
        } else {
            reserveRate = setting(settings, new BigDecimal("0.20"), "rps_reserve", "rps_reserve_percent");
            if (reserveRate.compareTo(BigDecimal.ONE) > 0) {
                reserveRate = reserveRate.divide(new BigDecimal("100"), 6, RoundingMode.HALF_UP);
            }
        }
        boolean nPlusOneEnabled = request.load().nPlusOne() != null
                ? request.load().nPlusOne()
                : setting(settings, BigDecimal.ZERO, "n_plus_one", "n_plus_one_enabled").compareTo(BigDecimal.ZERO) != 0;
        int reserveCopies = nPlusOneEnabled ? 1 : 0;
        BigDecimal rackPowerLimitKw = request.load().rackPowerLimitKw() != null
                ? request.load().rackPowerLimitKw()
                : setting(settings, new BigDecimal("8"), "rack_power_limit_kw");
        int usableRackUnits = setting(settings, new BigDecimal("42"), "rack_units")
                .subtract(setting(settings, new BigDecimal("2"), "rack_reserved_units"))
                .intValue();
        BigDecimal warrantyRate = setting(settings, new BigDecimal("0.10"), "warranty_rate", "warranty_percent");
        if (warrantyRate.compareTo(BigDecimal.ONE) > 0) {
            warrantyRate = warrantyRate.divide(new BigDecimal("100"), 6, RoundingMode.HALF_UP);
        }
        int horizonYears = setting(settings, BigDecimal.valueOf(5), "tco_horizon_years", "horizon_years").intValueExact();
        BigDecimal pue = requiredSetting(settings, "pue");
        BigDecimal electricityTariff = requiredSetting(settings, "electricity_tariff", "electricity_tariff_rub_kwh");
        BigDecimal electricityFactor = new BigDecimal("8760").multiply(pue).multiply(electricityTariff);
        List<CostItem> enabledCostItems = costItems == null
                ? List.of()
                : costItems.stream().filter(item -> Boolean.TRUE.equals(item.getEnabled())).toList();

        List<CalculationResponseDto.RejectedCandidateDto> rejected = collectRejections
                ? new ArrayList<>(prepared.initialRejected())
                : List.of();
        List<FastBatchCandidate> accepted = new ArrayList<>();

        MemoryCalculationResult bestMemoryDiagnostic = null;
        ServerPlatform diagnosticPlatform = null;
        CalculationResponseDto.ResultDto diagnosticResult = null;
        Gpu diagnosticGpu = null;
        PerformanceDiagnostic bestPerfDiagnostic = null;
        Set<Long> checkedGpus = collectRejections ? new HashSet<>() : null;

        if (comparison != null) {
            BigDecimal thousand = new BigDecimal("1000");
            BigDecimal targetRps = request.load().targetRps();
            int copiesBySessions = divideCeiling(request.load().totalSessions(), request.load().sessionsPerCopy());

            for (MemoryCalculationResult memoryResult : comparison.results()) {
                Gpu gpu = memoryResult.gpuName() == null
                        ? null
                        : prepared.gpuByName().get(memoryResult.gpuName().toLowerCase(Locale.ROOT));
                if (gpu == null) {
                    gpu = findGpu(prepared.filteredGpus(), memoryResult.gpuName());
                }
                if (gpu == null) {
                    continue;
                }
                boolean firstVariant = checkedGpus == null || checkedGpus.add(gpu.getId());

                if (collectRejections && !memoryResult.fits() && memoryResult.requiredMemoryGb() != null
                        && memoryResult.availableMemoryGb() != null) {
                    if (bestMemoryDiagnostic == null
                            || memoryResult.missingMemoryGb().compareTo(bestMemoryDiagnostic.missingMemoryGb()) < 0) {
                        bestMemoryDiagnostic = memoryResult;
                        diagnosticGpu = gpu;
                    }
                }

                List<ServerPlatform> compatiblePlatforms = findCompatiblePlatformsFast(
                        gpu, MemoryCalculationResult.tensorParallelOf(memoryResult), prepared.platformsByFormFactor());

                if (compatiblePlatforms.isEmpty()) {
                    if (collectRejections && firstVariant) {
                        rejected.add(new CalculationResponseDto.RejectedCandidateDto(
                                gpu.getId(), gpu.getName(), null, null, memoryResult.selectedGpuCount(),
                                "PLATFORM_NOT_FOUND", "Не найдена совместимая серверная платформа", null, null));
                    }
                    continue;
                }

                if (memoryResult.message() != null && (memoryResult.message().contains("не поддерживает точность")
                        || memoryResult.message().contains("не указаны поддерживаемые точности"))) {
                    if (collectRejections) {
                        for (ServerPlatform platform : compatiblePlatforms) {
                            rejected.add(toRejectedCandidate(
                                    gpu, platform, memoryResult, "UNSUPPORTED_PRECISION", memoryResult.message()));
                        }
                    }
                    continue;
                }

                List<BenchmarkTest> gpuTests = prepared.testsByGpuId().getOrDefault(gpuCacheKey(gpu), List.of());

                if (!memoryResult.fits()) {
                    if (collectRejections) {
                        boolean computeDiagnostic = memoryResult.selectedGpuCount() != null
                                && memoryResult.selectedGpuCount() > 0
                                && (diagnosticResult == null
                                || memoryResult.missingMemoryGb().compareTo(bestMemoryDiagnostic.missingMemoryGb()) <= 0);
                        BenchmarkCalibrationService.CalibrationResult diagnosticCalibration = computeDiagnostic
                                ? calibratePerformance(model, gpu, request, memoryResult, gpuTests, settings)
                                : null;
                        for (ServerPlatform platform : compatiblePlatforms) {
                            rejected.add(toRejectedCandidate(
                                    gpu, platform, memoryResult, "MEMORY_NOT_FIT", memoryResult.message()));
                            if (computeDiagnostic && (diagnosticResult == null
                                    || memoryResult.missingMemoryGb().compareTo(bestMemoryDiagnostic.missingMemoryGb()) <= 0)) {
                                try {
                                    diagnosticResult = buildResult(
                                            request, memoryResult, gpu, platform, settings, costItems, diagnosticCalibration);
                                    diagnosticPlatform = platform;
                                } catch (ResponseStatusException exception) {
                                    diagnosticResult = null;
                                }
                            }
                        }
                    }
                    continue;
                }

                BenchmarkCalibrationService.CalibrationResult calibration = calibratePerformance(
                        model, gpu, request, memoryResult, gpuTests, settings);
                String performanceRejection = performanceRejection(calibration, request, placementLabel(memoryResult));
                if (performanceRejection != null) {
                    if (collectRejections) {
                        if (bestPerfDiagnostic == null || compareDiagnosticTtft(calibration, bestPerfDiagnostic.calibration()) < 0) {
                            bestPerfDiagnostic = new PerformanceDiagnostic(memoryResult, calibration, performanceRejection);
                        }
                        for (ServerPlatform platform : compatiblePlatforms) {
                            rejected.add(toRejectedCandidate(
                                    gpu, platform, memoryResult, "PERFORMANCE_NOT_FIT", performanceRejection));
                        }
                    }
                    continue;
                }

                BigDecimal ttftSeconds = calibration.ttftMs() == null
                        ? null
                        : calibration.ttftMs().divide(thousand, 12, RoundingMode.HALF_UP);
                BigDecimal tpotSeconds = calibration.tpotMs() == null
                        ? null
                        : calibration.tpotMs().divide(thousand, 12, RoundingMode.HALF_UP);
                BigDecimal rpsPerCopy = null;
                if (ttftSeconds != null && tpotSeconds != null
                        && request.load().outputTokens() != null && request.load().sessionsPerCopy() != null) {
                    BigDecimal reqTimeSec = ttftSeconds.add(tpotSeconds.multiply(BigDecimal.valueOf(request.load().outputTokens())));
                    if (reqTimeSec.signum() > 0) {
                        rpsPerCopy = BigDecimal.valueOf(request.load().sessionsPerCopy()).divide(reqTimeSec, 6, RoundingMode.HALF_UP);
                    }
                }

                int copiesByRps = 0;
                if (targetRps != null && targetRps.signum() > 0) {
                    if (rpsPerCopy == null || rpsPerCopy.signum() <= 0) {
                        if (collectRejections) {
                            for (ServerPlatform platform : compatiblePlatforms) {
                                rejected.add(toRejectedCandidate(
                                        gpu, platform, memoryResult, "CALCULATION_ERROR",
                                        "Невозможно рассчитать количество копий: производительность RPS не определена"));
                            }
                        }
                        continue;
                    }
                    copiesByRps = divideCeiling(targetRps.multiply(BigDecimal.ONE.add(reserveRate)), rpsPerCopy);
                }

                int totalCopies = Math.addExact(Math.max(copiesBySessions, copiesByRps), reserveCopies);
                int cardsPerCopy = memoryResult.selectedGpuCount();
                int serversPerCopy = MemoryCalculationResult.stagesOf(memoryResult);
                int cardsPerCopyInServer = cardsPerCopy / serversPerCopy;
                int totalCards = Math.multiplyExact(totalCopies, cardsPerCopy);
                BigDecimal gpuPowerW = decimalObject(gpu.getPowerW());
                BigDecimal gpuPrice = decimalObject(gpu.getPriceRub());

                if (gpuPowerW == null || gpuPowerW.signum() <= 0 || gpuPrice == null || gpuPrice.signum() < 0) {
                    if (collectRejections) {
                        String err = (gpuPowerW == null || gpuPowerW.signum() <= 0)
                                ? "В каталоге GPU не указана корректная мощность видеокарты"
                                : "Не указана корректная цена GPU";
                        for (ServerPlatform platform : compatiblePlatforms) {
                            rejected.add(toRejectedCandidate(gpu, platform, memoryResult, "CALCULATION_ERROR", err));
                        }
                    }
                    continue;
                }

                BigDecimal gpuTotalPower = gpuPowerW.multiply(BigDecimal.valueOf(totalCards));
                BigDecimal gpuCapex = gpuPrice.multiply(BigDecimal.valueOf(totalCards));

                for (ServerPlatform platform : compatiblePlatforms) {
                    int cardsPerServer = platform.getGpuSlots();
                    if (cardsPerServer < cardsPerCopyInServer) {
                        if (collectRejections) {
                            rejected.add(toRejectedCandidate(gpu, platform, memoryResult, "CALCULATION_ERROR",
                                    "На одном сервере недостаточно GPU для размещения одной копии модели"));
                        }
                        continue;
                    }
                    int copiesPerServer = serversPerCopy > 1 ? 1 : cardsPerServer / cardsPerCopy;
                    int servers = serversPerCopy > 1
                            ? Math.multiplyExact(totalCopies, serversPerCopy)
                            : divideCeiling(BigDecimal.valueOf(totalCopies), BigDecimal.valueOf(copiesPerServer));

                    BigDecimal cpuPower = BigDecimal.valueOf((long) platform.getCpuCount() * platform.getCpuTdpW());
                    BigDecimal otherPower = BigDecimal.valueOf(platform.getOtherPowerW());
                    BigDecimal nonGpuServerPower = cpuPower.add(otherPower);
                    BigDecimal serverPowerKw = gpuPowerW.multiply(BigDecimal.valueOf(cardsPerServer))
                            .add(nonGpuServerPower)
                            .divide(thousand, 6, RoundingMode.HALF_UP);
                    if (serverPowerKw.compareTo(rackPowerLimitKw) > 0) {
                        if (collectRejections) {
                            rejected.add(toRejectedCandidate(gpu, platform, memoryResult, "CALCULATION_ERROR",
                                    "Мощность одного сервера (" + serverPowerKw + " кВт) превышает лимит стойки (" + rackPowerLimitKw + " кВт)"));
                        }
                        continue;
                    }
                    int serversPerRackByPower = rackPowerLimitKw.divideToIntegralValue(serverPowerKw).intValue();
                    if (serversPerRackByPower <= 0) {
                        if (collectRejections) {
                            rejected.add(toRejectedCandidate(gpu, platform, memoryResult, "CALCULATION_ERROR",
                                    "Невозможно разместить сервер в стойке с заданным лимитом мощности"));
                        }
                        continue;
                    }
                    int serverHeightU = platform.getHeightU() == null
                            ? estimateServerHeightU(platform, cardsPerServer)
                            : platform.getHeightU();
                    int serversPerRackBySpace = usableRackUnits / serverHeightU;
                    if (serversPerRackBySpace <= 0) {
                        if (collectRejections) {
                            rejected.add(toRejectedCandidate(gpu, platform, memoryResult, "CALCULATION_ERROR",
                                    "Сервер высотой " + serverHeightU + "U не помещается в стойку: под серверы в ней " + usableRackUnits + "U"));
                        }
                        continue;
                    }

                    int serversPerRack = Math.min(serversPerRackByPower, serversPerRackBySpace);
                    int racks = divideCeiling(BigDecimal.valueOf(servers), BigDecimal.valueOf(serversPerRack));

                    BigDecimal totalPowerKw = gpuTotalPower
                            .add(nonGpuServerPower.multiply(BigDecimal.valueOf(servers)))
                            .divide(thousand, 6, RoundingMode.HALF_UP);
                    BigDecimal capex = gpuCapex.add(platform.getPriceWithoutGpuRub().multiply(BigDecimal.valueOf(servers)));
                    BigDecimal electricityPerYear = totalPowerKw.multiply(electricityFactor);
                    BigDecimal warrantyPerYear = capex.multiply(warrantyRate);
                    BigDecimal otherCostsPerYear = BigDecimal.ZERO;
                    for (CostItem item : enabledCostItems) {
                        otherCostsPerYear = otherCostsPerYear.add(calculateCostItemPerYear(item, capex, servers, racks));
                    }
                    BigDecimal rawTco = capex
                            .add(electricityPerYear.multiply(BigDecimal.valueOf(horizonYears)))
                            .add(horizonYears > 1
                                    ? warrantyPerYear.multiply(BigDecimal.valueOf(horizonYears - 1L))
                                    : BigDecimal.ZERO)
                            .add(otherCostsPerYear.multiply(BigDecimal.valueOf(horizonYears)));
                    BigDecimal totalTcoRub = money(rawTco);
                    BigDecimal capexRub = money(capex);

                    accepted.add(new FastBatchCandidate(
                            request.load().sessionsPerCopy(),
                            request,
                            memoryResult,
                            gpu,
                            platform,
                            calibration,
                            totalTcoRub,
                            servers,
                            capexRub
                    ));
                }
            }
        }

        accepted.sort(
                Comparator
                        .comparing(FastBatchCandidate::totalTcoRub)
                        .thenComparingInt(FastBatchCandidate::servers)
                        .thenComparing(FastBatchCandidate::capexRub)
        );

        Map<String, FastBatchCandidate> bestByPair = new LinkedHashMap<>();
        for (FastBatchCandidate option : accepted) {
            bestByPair.putIfAbsent(pairKey(option.gpu().getId(), option.platform().getId()), option);
        }
        if (collectRejections && !bestByPair.isEmpty()) {
            rejected.removeIf(item -> bestByPair.containsKey(pairKey(item.gpuId(), item.platformId())));
        }

        FastBatchCandidate best = accepted.isEmpty() ? null : accepted.getFirst();
        return new FastBatchRun(
                request,
                best,
                bestByPair,
                rejected,
                bestMemoryDiagnostic,
                diagnosticPlatform,
                diagnosticResult,
                diagnosticGpu,
                bestPerfDiagnostic
        );
    }

    private Map<FastBatchCandidate, EvaluatedConfiguration> materializeFastCandidates(
            List<FastBatchCandidate> winners,
            FastBatchCandidate overallBest,
            AiModel model,
            Map<String, BigDecimal> settings,
            List<CostItem> costItems
    ) {
        List<FastBatchCandidate> toBuild = new ArrayList<>(winners.size() + 1);
        Set<FastBatchCandidate> identitySet = Collections.newSetFromMap(new IdentityHashMap<>());
        for (FastBatchCandidate item : winners) {
            if (identitySet.add(item)) {
                toBuild.add(item);
            }
        }
        if (overallBest != null && identitySet.add(overallBest)) {
            toBuild.add(overallBest);
        }

        Map<FastBatchCandidate, EvaluatedConfiguration> resultMap = new IdentityHashMap<>(toBuild.size() * 2);
        if (toBuild.size() <= 120) {
            for (FastBatchCandidate item : toBuild) {
                resultMap.put(item, buildEvaluated(item, model, settings, costItems));
            }
            return resultMap;
        }

        int workers = Math.min(4, Runtime.getRuntime().availableProcessors());
        int chunkSize = Math.max(1, (toBuild.size() + workers - 1) / workers);
        List<CompletableFuture<List<Map.Entry<FastBatchCandidate, EvaluatedConfiguration>>>> futures = new ArrayList<>();
        for (int start = 0; start < toBuild.size(); start += chunkSize) {
            int end = Math.min(toBuild.size(), start + chunkSize);
            List<FastBatchCandidate> slice = toBuild.subList(start, end);
            futures.add(CompletableFuture.supplyAsync(() -> {
                List<Map.Entry<FastBatchCandidate, EvaluatedConfiguration>> built = new ArrayList<>(slice.size());
                for (FastBatchCandidate item : slice) {
                    built.add(Map.entry(item, buildEvaluated(item, model, settings, costItems)));
                }
                return built;
            }, BATCH_EXECUTOR));
        }
        for (List<Map.Entry<FastBatchCandidate, EvaluatedConfiguration>> chunk : joinFutures(futures)) {
            for (Map.Entry<FastBatchCandidate, EvaluatedConfiguration> entry : chunk) {
                resultMap.put(entry.getKey(), entry.getValue());
            }
        }
        return resultMap;
    }

    private EvaluatedConfiguration buildEvaluated(
            FastBatchCandidate item,
            AiModel model,
            Map<String, BigDecimal> settings,
            List<CostItem> costItems
    ) {
        CalculationResponseDto.ResultDto res = buildResult(
                item.batchRequest(), item.memoryResult(), item.gpu(), item.platform(), settings, costItems, item.calibration());
        CalculationResponseDto.CandidateDto candidate = toCandidate(
                model, item.gpu(), item.platform(), item.memoryResult(), res, item.batchSessions());
        return new EvaluatedConfiguration(item.memoryResult(), item.gpu(), item.platform(), candidate, res);
    }

    private CalculationResponseDto.ResultDto buildEmptyOrDiagnosticResult(
            FastBatchRun run,
            CalculationRequestDto request,
            AiModel model,
            Map<String, BigDecimal> settings,
            List<CostItem> costItems
    ) {
        CalculationResponseDto.ResultDto finalResult;
        if (run != null && run.diagnosticResult() != null) {
            finalResult = run.diagnosticResult();
        } else if (run != null && run.bestMemoryDiagnostic() != null) {
            finalResult = buildMemoryDiagnosticResult(request, run.bestMemoryDiagnostic());
        } else if (run != null && run.bestPerfDiagnostic() != null) {
            finalResult = buildPerformanceDiagnosticResult(request, run.bestPerfDiagnostic());
        } else {
            finalResult = buildResult(request, null, null, null, settings, costItems, null);
        }
        if (run != null && run.diagnosticGpu() != null) {
            CalculationResponseDto.MemoryAlternativesDto alternatives =
                    calculateMemoryAlternatives(request, model, run.diagnosticGpu(), settings);
            finalResult = new CalculationResponseDto.ResultDto(
                    finalResult.memory(), finalResult.performance(), finalResult.placement(),
                    finalResult.cost(), finalResult.yearlyCosts(), finalResult.warnings(), alternatives);
        }
        return finalResult;
    }

    private List<ServerPlatform> findCompatiblePlatformsFast(
            Gpu gpu,
            int requiredGpuSlots,
            Map<String, List<ServerPlatform>> platformsByFormFactor
    ) {
        String gpuFormFactor = normalizeFormFactor(gpu.getFormFactor());
        if (gpuFormFactor == null) {
            return List.of();
        }
        List<ServerPlatform> byFf = platformsByFormFactor.get(gpuFormFactor);
        if (byFf == null || byFf.isEmpty()) {
            return List.of();
        }
        List<ServerPlatform> result = new ArrayList<>(byFf.size());
        for (ServerPlatform platform : byFf) {
            if (platform.getGpuSlots() != null && platform.getGpuSlots() >= requiredGpuSlots) {
                result.add(platform);
            }
        }
        return result;
    }

    /** Расчёт всех кандидатов при одном батче (request.load().sessionsPerCopy()). */
    private CalculationData calculateForBatch(
            CalculationRequestDto request,
            AiModel model,
            List<Gpu> gpus,
            List<ServerPlatform> platforms,
            Map<String, BigDecimal> settings,
            List<CostItem> costItems,
            List<BenchmarkTest> eligibleTests,
            PreparedCatalog precomputed,
            boolean collectRejections
    ) {
        PreparedCatalog catalog = precomputed != null
                ? precomputed
                : prepareCatalog(request, model, gpus, platforms, eligibleTests, collectRejections);

        List<CalculationResponseDto.RejectedCandidateDto> rejected = collectRejections
                ? new ArrayList<>(catalog.initialRejected())
                : List.of();

        MemoryCalculationRequest memoryRequest = toMemoryRequest(request, model);

        GpuComparisonResult comparison = catalog.filteredGpus().isEmpty()
                ? null
                : memoryCalculationService.calculateSnapshotVariants(
                        memoryRequest,
                        model,
                        catalog.filteredGpus(),
                        settings
                );

        List<EvaluatedConfiguration> accepted = new ArrayList<>();

        MemoryCalculationResult bestMemoryDiagnostic = null;
        ServerPlatform diagnosticPlatform = null;
        CalculationResponseDto.ResultDto diagnosticResult = null;
        Gpu diagnosticGpu = null;
        PerformanceDiagnostic bestPerfDiagnostic = null;
        Set<Long> checkedGpus = collectRejections ? new HashSet<>() : null;

        if (comparison != null) {
            for (MemoryCalculationResult memoryResult : comparison.results()) {

                Gpu gpu = memoryResult.gpuName() == null
                        ? null
                        : catalog.gpuByName().get(memoryResult.gpuName().toLowerCase(Locale.ROOT));
                if (gpu == null) {
                    gpu = findGpu(catalog.filteredGpus(), memoryResult.gpuName());
                }

                if (gpu == null) {
                    continue;
                }
                boolean firstVariant = checkedGpus == null || checkedGpus.add(gpu.getId());

                if (collectRejections && !memoryResult.fits() && memoryResult.requiredMemoryGb() != null && memoryResult.availableMemoryGb() != null) {
                    if (bestMemoryDiagnostic == null || memoryResult.missingMemoryGb().compareTo(bestMemoryDiagnostic.missingMemoryGb()) < 0) {
                        bestMemoryDiagnostic = memoryResult;
                        diagnosticGpu = gpu;
                    }
                }

                List<ServerPlatform> compatiblePlatforms;

                if (request.scenario() == CalculationRequestDto.Scenario.OWN_EQUIPMENT && request.platformId() == null) {
                    compatiblePlatforms = new ArrayList<>(1);
                    compatiblePlatforms.add(null);
                } else {
                    // Платформе нужно столько слотов, сколько карт копии в одном сервере (у кластерной копии – TP)
                    compatiblePlatforms = findCompatiblePlatformsFast(
                            gpu, MemoryCalculationResult.tensorParallelOf(memoryResult), catalog.platformsByFormFactor());
                }

                if (compatiblePlatforms.isEmpty()) {
                    if (collectRejections && firstVariant) {
                        rejected.add(new CalculationResponseDto.RejectedCandidateDto(
                                gpu.getId(),
                                gpu.getName(),
                                null,
                                null,
                                memoryResult.selectedGpuCount(),
                                "PLATFORM_NOT_FOUND",
                                "Не найдена совместимая серверная платформа",
                                null,
                                null
                        ));
                    }
                    continue;
                }

                if (memoryResult.message() != null && (memoryResult.message().contains("не поддерживает точность") || memoryResult.message().contains("не указаны поддерживаемые точности"))) {
                    if (collectRejections) {
                        for (ServerPlatform platform : compatiblePlatforms) {
                            rejected.add(toRejectedCandidate(
                                    gpu,
                                    platform,
                                    memoryResult,
                                    "UNSUPPORTED_PRECISION",
                                    memoryResult.message()
                            ));
                        }
                    }
                    continue;
                }

                List<BenchmarkTest> gpuTests = catalog.testsByGpuId().getOrDefault(gpuCacheKey(gpu), List.of());

                if (!memoryResult.fits()) {
                    if (collectRejections) {
                        boolean computeDiagnostic = memoryResult.selectedGpuCount() != null
                                && memoryResult.selectedGpuCount() > 0
                                && (diagnosticResult == null || memoryResult.missingMemoryGb().compareTo(bestMemoryDiagnostic.missingMemoryGb()) <= 0);
                        BenchmarkCalibrationService.CalibrationResult diagnosticCalibration = computeDiagnostic
                                ? calibratePerformance(model, gpu, request, memoryResult, gpuTests, settings)
                                : null;
                        for (ServerPlatform platform : compatiblePlatforms) {
                            rejected.add(toRejectedCandidate(
                                    gpu,
                                    platform,
                                    memoryResult,
                                    "MEMORY_NOT_FIT",
                                    memoryResult.message()
                            ));
                            if (computeDiagnostic && (diagnosticResult == null || memoryResult.missingMemoryGb().compareTo(bestMemoryDiagnostic.missingMemoryGb()) <= 0)) {
                                try {
                                    diagnosticResult = buildResult(
                                            request,
                                            memoryResult,
                                            gpu,
                                            platform,
                                            settings,
                                            costItems,
                                            diagnosticCalibration
                                    );
                                    diagnosticPlatform = platform;
                                } catch (ResponseStatusException exception) {
                                    diagnosticResult = null;
                                }
                            }
                        }
                    }
                    continue;
                }

                // Калибровка скорости зависит от модели, GPU, TP и нагрузки, но не от шасси платформы
                BenchmarkCalibrationService.CalibrationResult calibration = calibratePerformance(
                        model,
                        gpu,
                        request,
                        memoryResult,
                        gpuTests,
                        settings
                );

                String performanceRejection = performanceRejection(calibration, request, placementLabel(memoryResult));
                if (performanceRejection != null) {
                    if (collectRejections) {
                        if (bestPerfDiagnostic == null || compareDiagnosticTtft(calibration, bestPerfDiagnostic.calibration()) < 0) {
                            bestPerfDiagnostic = new PerformanceDiagnostic(memoryResult, calibration, performanceRejection);
                        }
                        for (ServerPlatform platform : compatiblePlatforms) {
                            rejected.add(toRejectedCandidate(
                                    gpu,
                                    platform,
                                    memoryResult,
                                    "PERFORMANCE_NOT_FIT",
                                    performanceRejection
                            ));
                        }
                    }
                    continue;
                }

                for (ServerPlatform platform : compatiblePlatforms) {
                    try {
                        CalculationResponseDto.ResultDto candidateResult =
                                buildResult(
                                        request,
                                        memoryResult,
                                        gpu,
                                        platform,
                                        settings,
                                        costItems,
                                        calibration
                                );

                        CalculationResponseDto.CandidateDto candidate =
                                toCandidate(
                                        model,
                                        gpu,
                                        platform,
                                        memoryResult,
                                        candidateResult,
                                        request.load().sessionsPerCopy()
                                );

                        accepted.add(new EvaluatedConfiguration(
                                memoryResult,
                                gpu,
                                platform,
                                candidate,
                                candidateResult
                        ));

                    } catch (ResponseStatusException exception) {
                        if (collectRejections) {
                            rejected.add(toRejectedCandidate(
                                    gpu,
                                    platform,
                                    memoryResult,
                                    "CALCULATION_ERROR",
                                    exception.getReason() == null
                                            ? exception.getMessage()
                                            : exception.getReason()
                            ));
                        }
                    }
                }
            }
        }

        accepted.sort(
                Comparator
                        .comparing((EvaluatedConfiguration item) ->
                                item.result().cost().totalTcoRub())
                        .thenComparing(item ->
                                item.result().placement().servers())
                        .thenComparing(item ->
                                item.result().cost().capexRub())
        );

        Map<String, CalculationResponseDto.CandidateDto> bestByPair = new LinkedHashMap<>();
        for (EvaluatedConfiguration option : accepted) {
            CalculationResponseDto.CandidateDto candidate = option.candidate();
            bestByPair.putIfAbsent(pairKey(candidate.gpuId(), candidate.platformId()), candidate);
        }
        List<CalculationResponseDto.CandidateDto> candidates = List.copyOf(bestByPair.values());
        if (collectRejections && !bestByPair.isEmpty()) {
            rejected.removeIf(item -> bestByPair.containsKey(pairKey(item.gpuId(), item.platformId())));
        }

        EvaluatedConfiguration best = accepted.isEmpty() ? null : accepted.getFirst();

        CalculationResponseDto.ResultDto finalResult;

        if (best != null) {

            finalResult = best.result();

        } else if (diagnosticResult != null) {

            finalResult = diagnosticResult;

        } else if (bestMemoryDiagnostic != null) {

            finalResult = buildMemoryDiagnosticResult(
                    request,
                    bestMemoryDiagnostic
            );

        } else if (bestPerfDiagnostic != null) {

            finalResult = buildPerformanceDiagnosticResult(
                    request,
                    bestPerfDiagnostic
            );

        } else {

            finalResult = buildResult(
                    request,
                    null,
                    null,
                    null,
                    settings,
                    costItems,
                    null
            );
        }

        if (best == null && diagnosticGpu != null) {
            CalculationResponseDto.MemoryAlternativesDto alternatives =
                    calculateMemoryAlternatives(
                            request,
                            model,
                            diagnosticGpu,
                            settings
                    );

            finalResult = new CalculationResponseDto.ResultDto(
                    finalResult.memory(),
                    finalResult.performance(),
                    finalResult.placement(),
                    finalResult.cost(),
                    finalResult.yearlyCosts(),
                    finalResult.warnings(),
                    alternatives
            );
        }

        return new CalculationData(
                best == null ? null : best.candidate(),
                candidates,
                rejected,
                finalResult
        );
    }

    private Map<String, BigDecimal> loadSettings(SettingsVersion settingsVersion) {

        Map<String, BigDecimal> result = new LinkedHashMap<>();

        settingValueRepository
                .findAllBySettingsVersionId(settingsVersion.getId())
                .forEach(setting ->
                        result.put(
                                setting.getSettingKey(),
                                setting.getValue()
                        )
                );

        return result;
    }

    private AiModel resolveModel(CalculationRequestDto request) {
        CalculationRequestDto.ModelInput input = request.model();

        if (input.modelId() != null) {
            return modelRepository.findById(input.modelId())
                    .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Модель с ID " + input.modelId() + " не найдена"));
        }

        if (input.modelName() == null || input.modelName().isBlank()
                || input.paramsMrd() == null
                || input.layersCount() == null
                || input.attentionHeads() == null
                || input.kvHeads() == null
                || input.headSize() == null
                || input.maxContextTokens() == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Для ручного ввода модели необходимо указать: название, число параметров, число слоёв, число голов внимания, число KV-голов, размер головы и максимальный контекст");
        }

        if (input.paramsMrd().compareTo(new BigDecimal("0.1")) < 0 || input.paramsMrd().compareTo(new BigDecimal("2000")) > 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Количество параметров должно быть от 0,1 до 2000 млрд");
        }

        BigDecimal activeParams = input.activeParamsMrd() == null ? input.paramsMrd() : input.activeParamsMrd();

        if (activeParams.signum() <= 0 || activeParams.compareTo(input.paramsMrd()) > 0) {

            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Активное число параметров должно быть больше 0 и не превышать полное число параметров");
        }

        AiModel model = new AiModel();
        model.setName(input.modelName().trim());
        model.setParamsMrd(input.paramsMrd().doubleValue());
        model.setActiveParamsMrd(activeParams.doubleValue());
        model.setLayersCount(input.layersCount());
        model.setAttentionHeads(input.attentionHeads());
        model.setKvHeads(input.kvHeads());
        model.setHeadSize(input.headSize());
        model.setMaxContextTokens(input.maxContextTokens());
        model.setPrecisions(request.weightsPrecision());

        return model;
    }

    private MemoryCalculationRequest toMemoryRequest(CalculationRequestDto request, AiModel model) {

        MemoryCalculationRequest memoryRequest =new MemoryCalculationRequest();
        memoryRequest.setModelId(model.getId());
        memoryRequest.setModelName(model.getName());
        memoryRequest.setParamsMrd(BigDecimal.valueOf(model.getParamsMrd()));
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

        memoryRequest.setSessions(request.load().sessionsPerCopy());
        memoryRequest.setInputTokens(request.load().inputTokens());
        memoryRequest.setOutputTokens(request.load().outputTokens());
        memoryRequest.setContextTokens(request.load().contextTokens());
        memoryRequest.setWeightsPrecision(request.weightsPrecision());
        memoryRequest.setKvPrecision(request.kvPrecision());
        memoryRequest.setTargetTtftSeconds(request.load().targetTtftSeconds());
        memoryRequest.setTargetTpotMs(request.load().targetTpotMs());
        return memoryRequest;
    }

    /** «TP=8» или «TP=8 × 2 сервера» – как копия будет запущена. */
    static String placementLabel(MemoryCalculationResult result) {
        int stages = MemoryCalculationResult.stagesOf(result);
        return "TP=" + MemoryCalculationResult.tensorParallelOf(result) + (stages > 1 ? " × " + stages + " сервер" + (stages < 5 ? "а" : "ов") : "");
    }

    private String performanceRejection(BenchmarkCalibrationService.CalibrationResult calibration,
            CalculationRequestDto request, String placement) {
        BigDecimal targetTtftMs = request.load().targetTtftSeconds().multiply(new BigDecimal("1000"));
        BigDecimal targetTpotMs = request.load().targetTpotMs();
        if (calibration == null) {
            return placement + " · не удалось оценить TTFT и TPOT";
        }
        List<String> reasons = new ArrayList<>();
        addLatencyRejection(reasons, "TTFT", calibration.ttftMs(), targetTtftMs, calibration.ttftLevel());
        addLatencyRejection(reasons, "TPOT", calibration.tpotMs(), targetTpotMs, calibration.tpotLevel());
        return reasons.isEmpty() ? null : placement + " · " + String.join(" · ", reasons);
    }

    private void addLatencyRejection(List<String> reasons, String metric, BigDecimal actual,
            BigDecimal target, String level) {
        if (actual == null) {
            reasons.add(metric + " невозможно оценить");
        } else if (actual.compareTo(target) > 0) {
            reasons.add(metric + " " + actual.setScale(2, RoundingMode.HALF_UP).stripTrailingZeros().toPlainString()
                    + " мс при лимите " + target.stripTrailingZeros().toPlainString() + " мс (" + level + ")");
        }
    }

    private Gpu findGpu(List<Gpu> gpus, String name) {
        return gpus.stream().filter(gpu -> gpu.getName().equalsIgnoreCase(name)).findFirst().orElse(null);
    }

    private CalculationResponseDto.CandidateDto toCandidate(AiModel model, Gpu gpu, ServerPlatform platform, MemoryCalculationResult result, CalculationResponseDto.ResultDto calculationResult, Integer sessionsPerCopy) {
        CalculationResponseDto.PerformanceDto performance = calculationResult.performance();
        CalculationResponseDto.PlacementDto placement = calculationResult.placement();
        CalculationResponseDto.CostDto cost = calculationResult.cost();

        return new CalculationResponseDto.CandidateDto(
                model.getId(),
                model.getName(),
                gpu.getId(),
                gpu.getName(),
                platform == null ? null : platform.getId(),
                platform == null ? null : platform.getName(),
                MemoryCalculationResult.tensorParallelOf(result),
                result.selectedGpuCount(),
                performance.usedTests(),
                placement.totalCards(),
                placement.servers(),
                placement.racks(),
                placement.totalPowerKw(),
                performance.ttftMs(),
                performance.tpotMs(),
                performance.achievedRps(),
                performance.speedLevel(),
                performance.speedStatus(),
                cost.capexRub(),
                cost.totalTcoRub(),
                new CalculationResponseDto.MemoryDto(
                        result.weightsGb(),
                        result.kvCacheGb(),
                        result.requiredMemoryGb(),
                        result.availableMemoryGb()
                ),
                performance,
                sessionsPerCopy,
                placement,
                calculationResult.warnings()
        );
    }

    private List<CalculationResponseDto.RejectedCandidateDto> buildRejectedCandidates(
            List<MemoryCalculationResult> results,
            MemoryCalculationResult selected,
            List<Gpu> gpus,
            List<ServerPlatform> platforms
    ) {
        List<CalculationResponseDto.RejectedCandidateDto> rejected =
                new ArrayList<>();

        for (MemoryCalculationResult candidate : results) {

            if (selected != null
                    && candidate.gpuName().equals(selected.gpuName())) {
                continue;
            }

            Gpu gpu = findGpu(gpus, candidate.gpuName());

            ServerPlatform platform = gpu == null
                    ? null
                    : findCompatiblePlatform(
                            gpu,
                            candidate.selectedGpuCount(),
                            platforms
                    );

            String code;
            String message = candidate.message();

            if (message != null
                    && (message.contains("Карта не поддерживает точность")
                    || message.contains(
                            "В каталоге GPU не указаны поддерживаемые точности"))) {

                code = "UNSUPPORTED_PRECISION";

            } else if (!candidate.fits()) {

                code = "MEMORY_NOT_FIT";

            } else if (platform == null) {

                code = "PLATFORM_NOT_FOUND";

                message = "Не найдена совместимая серверная платформа: "
                        + "форм-фактор GPU – "
                        + (gpu == null ? "неизвестен" : gpu.getFormFactor())
                        + ", требуется GPU-слотов – "
                        + candidate.selectedGpuCount();

            } else {

                code = "NOT_SELECTED";

                if (message == null) {
                    message = "Конфигурация не выбрана, поскольку найдена "
                            + "более подходящая конфигурация";
                }
            }

            rejected.add(
                    new CalculationResponseDto.RejectedCandidateDto(
                            gpu == null ? null : gpu.getId(),
                            candidate.gpuName(),
                            platform == null ? null : platform.getId(),
                            platform == null ? null : platform.getName(),
                            candidate.selectedGpuCount(),
                            code,
                            message,
                            "MEMORY_NOT_FIT".equals(code) ? candidate.missingMemoryGb() : null,
                            "MEMORY_NOT_FIT".equals(code) ? candidate.weightsGb() : null
                    )
            );
        }

        return rejected;
    }

    private CalculationResponseDto.ResultDto buildResult(
            CalculationRequestDto request,
            MemoryCalculationResult selected,
            Gpu selectedGpu,
            ServerPlatform selectedPlatform,
            Map<String, BigDecimal> settings,
            List<CostItem> costItems,
            BenchmarkCalibrationService.CalibrationResult calibration) {

        if (selected == null || selectedGpu == null) {
            return new CalculationResponseDto.ResultDto(
                    new CalculationResponseDto.MemoryDto(
                            null, null, null, null
                    ),
                    new CalculationResponseDto.PerformanceDto(
                            null,
                            null,
                            "Нет подходящей конфигурации",
                            "Не укладывается",
                            null,
                            null,
                            request.load().targetRps(),
                            null,
                            List.of(),
                            null,
                            null,
                            null,
                            "Нет данных",
                            null,
                            "Нет данных",
                            false
                    ),
                    new CalculationResponseDto.PlacementDto(
                            null, null, null, null, null, null,
                            null, null, null, null, null, null, null, null, null, null,
                            null, null, null, null
                    ),
                    new CalculationResponseDto.CostDto(
                            null, null, null, null, null, null, null
                    ),
                    List.of()
            );
        }

        if (calibration == null) {
            throw new IllegalArgumentException(
                    "Для выбранной конфигурации отсутствует результат калибровки"
            );
        }

        List<String> warnings = new ArrayList<>();

        if (selectedPlatform == null) {
            warnings.add(
                    "Серверная платформа не указана. Мощность рассчитана только по GPU, без учёта CPU и дополнительной мощности сервера."
            );
        }
        // 1. ПАМЯТЬ

        CalculationResponseDto.MemoryDto memory =
                new CalculationResponseDto.MemoryDto(
                        selected.weightsGb(),
                        selected.kvCacheGb(),
                        selected.requiredMemoryGb(),
                        selected.availableMemoryGb()
                );

        // 2. ПРОИЗВОДИТЕЛЬНОСТЬ И RPS

        BigDecimal ttftMs = calibration.ttftMs();
        BigDecimal tpotMs = calibration.tpotMs();
        BigDecimal ttftSeconds = ttftMs == null
                ? null
                : ttftMs.divide(
                        new BigDecimal("1000"),
                        12,
                        RoundingMode.HALF_UP
                );

        BigDecimal tpotSeconds = tpotMs == null
                ? null
                : tpotMs.divide(
                        new BigDecimal("1000"),
                        12,
                        RoundingMode.HALF_UP
                );

        BigDecimal outputTokensPerSecond =
                tpotSeconds == null || tpotSeconds.signum() <= 0
                        ? null
                        : BigDecimal.valueOf(request.load().sessionsPerCopy())
                                .divide(
                                        tpotSeconds,
                                        12,
                                        RoundingMode.HALF_UP
                                );

        BigDecimal rpsPerCopy = null;

        if (ttftSeconds != null && tpotSeconds != null && request.load().outputTokens() != null && request.load().sessionsPerCopy() != null) {

            BigDecimal requestTimeSeconds = ttftSeconds.add(tpotSeconds.multiply(BigDecimal.valueOf(request.load().outputTokens())));

            if (requestTimeSeconds.signum() > 0) {
                rpsPerCopy = BigDecimal.valueOf(request.load().sessionsPerCopy()).divide(requestTimeSeconds,6,RoundingMode.HALF_UP);
            }
        }
        BigDecimal targetRps = request.load().targetRps();

        CalculationResponseDto.PerformanceDto performance = new CalculationResponseDto.PerformanceDto(
                        ttftMs,
                        tpotMs,
                        calibration.level(),
                        calibration.status(),
                        rpsPerCopy,
                        outputTokensPerSecond,
                        request.load().targetRps(),
                        null,
                        calibration.usedTests(),
                        calibration.ttftK(),
                        calibration.tpotK(),
                        calibration.ttftLevel(),
                        calibration.ttftStatus(),
                        calibration.tpotLevel(),
                        calibration.tpotStatus(),
                        calibration.canSendToTest()
                );

        // 3. КОЛИЧЕСТВО КОПИЙ

        int copiesBySessions = divideCeiling(request.load().totalSessions(), request.load().sessionsPerCopy());
        int copiesByRps = 0;
        BigDecimal reserveRate;

        if (request.load().rpsReservePercent() != null) {
            reserveRate = request.load().rpsReservePercent().divide(new BigDecimal("100"), 6, RoundingMode.HALF_UP);
        } else {
            reserveRate = setting(
                    settings,
                    new BigDecimal("0.20"),
                    "rps_reserve",
                    "rps_reserve_percent"
            );

            if (reserveRate.compareTo(BigDecimal.ONE) > 0) {
                reserveRate = reserveRate.divide(new BigDecimal("100"), 6, RoundingMode.HALF_UP);
            }
        }

        if (targetRps != null && targetRps.signum() > 0) {
            if (rpsPerCopy == null || rpsPerCopy.signum() <= 0) {
                    throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Невозможно рассчитать количество копий: производительность RPS не определена");
            }
            BigDecimal requiredRps = targetRps.multiply(BigDecimal.ONE.add(reserveRate));
            copiesByRps = divideCeiling(requiredRps, rpsPerCopy);
        }

        int baseCopies = Math.max(copiesBySessions, copiesByRps);

        // N+1: значение из формы расчёта, а если не задано – из настроек (0 – выключен, 1 – включён)
        boolean nPlusOneEnabled = request.load().nPlusOne() != null
                ? request.load().nPlusOne()
                : setting(settings, BigDecimal.ZERO, "n_plus_one", "n_plus_one_enabled")
                        .compareTo(BigDecimal.ZERO) != 0;
        int reserveCopies = nPlusOneEnabled ? 1 : 0;
        // Все копии, включая резервную.
        int totalCopies = Math.addExact(baseCopies, reserveCopies);

        // 4. РАЗМЕЩЕНИЕ ПО СЕРВЕРАМ

        int cardsPerCopy = selected.selectedGpuCount();
        Integer requestedCardsPerServer = request.equipment() == null ? null : request.equipment().cardsPerServer();
        boolean ownEquipment = request.scenario() == CalculationRequestDto.Scenario.OWN_EQUIPMENT;

        if (ownEquipment && requestedCardsPerServer == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Для собственного оборудования необходимо указать количество GPU в сервере");
        }

        int platformGpuSlots = selectedPlatform == null
                ? (requestedCardsPerServer == null ? 0 : requestedCardsPerServer)
                : selectedPlatform.getGpuSlots();

        int cardsPerServer = ownEquipment
                ? requestedCardsPerServer
                : platformGpuSlots;

        if (cardsPerServer <= 0 || platformGpuSlots <= 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Количество GPU в сервере должно быть больше нуля");
        }

        if (cardsPerServer > platformGpuSlots) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Указанное количество GPU на сервер превышает вместимость выбранной платформы: " + platformGpuSlots);
        }

        // Копия на нескольких серверах (PP > 1): в каждом из них по TP карт, на сервере – часть одной копии
        int serversPerCopy = MemoryCalculationResult.stagesOf(selected);
        int cardsPerCopyInServer = cardsPerCopy / serversPerCopy;
        if (cardsPerServer < cardsPerCopyInServer) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "На одном сервере недостаточно GPU для размещения одной копии модели");
        }
        int copiesPerServer = serversPerCopy > 1 ? 1 : cardsPerServer / cardsPerCopy;
        int calculatedServers = serversPerCopy > 1
                ? Math.multiplyExact(totalCopies, serversPerCopy)
                : divideCeiling(BigDecimal.valueOf(totalCopies), BigDecimal.valueOf(copiesPerServer));
        if (serversPerCopy > 1) {
            // Сеть не замерена – берётся из настроек; пишем, какая именно, чтобы её можно было сверить со своей
            BigDecimal networkGbps = setting(settings, new BigDecimal("100"), "cluster_network_gbps");
            BigDecimal networkUs = setting(settings, new BigDecimal("10"), "cluster_network_latency_us");
            warnings.add("Одна копия модели работает на " + serversPerCopy + " серверах по " + cardsPerCopyInServer
                    + " GPU (TP=" + cardsPerCopyInServer + ", PP=" + serversPerCopy + "). В TTFT и TPOT заложена сеть между"
                    + " серверами " + networkGbps.stripTrailingZeros().toPlainString().replace('.', ',') + " Гбит/с и "
                    + networkUs.stripTrailingZeros().toPlainString().replace('.', ',') + " мкс в одну сторону – это значения"
                    + " из настроек, а не замер. Укажите там свою сеть или проверьте тестом на кластере.");
        }

        // 5. МОЩНОСТЬ СЕРВЕРА

        BigDecimal gpuPowerW = decimalObject(selectedGpu.getPowerW());

        if (gpuPowerW == null || gpuPowerW.signum() <= 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "В каталоге GPU не указана корректная мощность видеокарты");
        }

        if (selectedPlatform != null
                && (selectedPlatform.getCpuCount() == null
                || selectedPlatform.getCpuTdpW() == null
                || selectedPlatform.getOtherPowerW() == null)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "В серверной платформе не заполнены данные о мощности");
        }

        BigDecimal gpuPowerInServer = gpuPowerW.multiply(BigDecimal.valueOf(cardsPerServer));

        BigDecimal cpuPowerInServer = selectedPlatform == null
                ? BigDecimal.ZERO
                : BigDecimal.valueOf((long) selectedPlatform.getCpuCount() * selectedPlatform.getCpuTdpW());

        // Дополнительная мощность платформы.

        BigDecimal otherPowerInServer = selectedPlatform == null
                ? BigDecimal.ZERO
                : BigDecimal.valueOf(selectedPlatform.getOtherPowerW());

        BigDecimal serverPowerKw = gpuPowerInServer
                .add(cpuPowerInServer)
                .add(otherPowerInServer)
                .divide(new BigDecimal("1000"), 6, RoundingMode.HALF_UP);

        // Лимит стойки из формы расчёта, а если не задан – из настроек
        BigDecimal rackPowerLimitKw = request.load().rackPowerLimitKw() != null
                ? request.load().rackPowerLimitKw()
                : setting(settings, new BigDecimal("8"), "rack_power_limit_kw");

        if (serverPowerKw.compareTo(rackPowerLimitKw) > 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Мощность одного сервера (" + serverPowerKw + " кВт) превышает лимит стойки (" + rackPowerLimitKw + " кВт)");
        }

        int serversPerRackByPower = rackPowerLimitKw.divideToIntegralValue(serverPowerKw).intValue();

        if (serversPerRackByPower <= 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Невозможно разместить сервер в стойке с заданным лимитом мощности");
        }

        // Стойка ограничена и местом: 42U минус коммутатор, патч-панель и PDU
        boolean serverHeightEstimated = selectedPlatform == null || selectedPlatform.getHeightU() == null;
        int serverHeightU = serverHeightEstimated
                ? estimateServerHeightU(selectedPlatform, cardsPerServer)
                : selectedPlatform.getHeightU();
        int usableRackUnits = setting(settings, new BigDecimal("42"), "rack_units")
                .subtract(setting(settings, new BigDecimal("2"), "rack_reserved_units"))
                .intValue();
        int serversPerRackBySpace = usableRackUnits / serverHeightU;
        if (serversPerRackBySpace <= 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Сервер высотой " + serverHeightU + "U не помещается в стойку: под серверы в ней " + usableRackUnits + "U");
        }

        int serversPerRack = Math.min(serversPerRackByPower, serversPerRackBySpace);

        // Карт в сервере фактически: в новой сборке слотов может быть больше, чем нужно варианту
        int cardsInServer = serversPerCopy > 1
                ? cardsPerCopyInServer
                : Math.min(cardsPerServer, Math.max(cardsPerCopy, totalCopies * cardsPerCopy));
        warnings.addAll(serverConfigWarnings(selectedPlatform, selectedGpu, cardsInServer, selected.weightsGb()));

        int calculatedRacks = divideCeiling(BigDecimal.valueOf(calculatedServers), BigDecimal.valueOf(serversPerRack));

        // Для сценария собственного оборудования используем
        // количество серверов и стоек, введённое пользователем.
        // Необходимое количество серверов для размещения всех копий.
        int requiredServers = calculatedServers;

        int existingServers = ownEquipment
                && request.equipment() != null
                && request.equipment().servers() != null
                ? request.equipment().servers()
                : 0;

        int additionalServers = Math.max(0, requiredServers - existingServers);
        int servers = requiredServers;
        int existingCards = ownEquipment
                ? Math.multiplyExact(existingServers, cardsPerServer)
                : 0;

        int totalCards = Math.multiplyExact(totalCopies, cardsPerCopy);
        int additionalCards = Math.multiplyExact(additionalServers, cardsPerServer);

        // В новом подборе «имеющихся» серверов нет – докупать нечего, предупреждение только для своего оборудования
        if (ownEquipment && additionalServers > 0) {
            warnings.add("Имеющегося оборудования недостаточно. Необходимо докупить серверов: " + additionalServers + ", GPU: " + additionalCards);
        }

        boolean equipmentSufficient = additionalServers == 0;

        int existingRacks = ownEquipment
                && request.equipment() != null
                && request.equipment().racks() != null
                ? request.equipment().racks()
                : 0;

        int racks = ownEquipment && request.equipment() != null
                && request.equipment().racks() != null
                ? Math.max(existingRacks, calculatedRacks)
                : calculatedRacks;

        // Стойки – необязательное поле: не указаны – не учитываем и докупать не предлагаем
        boolean racksGiven = ownEquipment && request.equipment() != null && request.equipment().racks() != null;
        int additionalRacks = racksGiven ? Math.max(0, calculatedRacks - existingRacks) : 0;

        if (ownEquipment && additionalRacks > 0) {
            warnings.add("Имеющихся стоек недостаточно. Необходимо дополнительно " + additionalRacks + " стойки");
        }

        if (ownEquipment && existingRacks > 0 && (long) existingRacks * serversPerRack < existingServers) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Указанного количества стоек недостаточно для размещения имеющихся серверов");
        }

        // Мощность по фактическим картам: последний сервер бывает неполным (20 карт – это 2 полных
        // сервера по 8 и 4 карты в третьем), а «мощность сервера» выше – для полного, под стойку
        BigDecimal totalPowerKw = gpuPowerW.multiply(BigDecimal.valueOf(totalCards))
                .add(cpuPowerInServer.add(otherPowerInServer).multiply(BigDecimal.valueOf(servers)))
                .divide(new BigDecimal("1000"), 6, RoundingMode.HALF_UP);

        BigDecimal achievedRps = rpsPerCopy == null
                ? null
                : rpsPerCopy.multiply(BigDecimal.valueOf(baseCopies));

        BigDecimal totalThroughput = outputTokensPerSecond == null
                ? null
                : outputTokensPerSecond.multiply(BigDecimal.valueOf(baseCopies));

        performance = new CalculationResponseDto.PerformanceDto(
                ttftMs,
                tpotMs,
                calibration.level(),
                calibration.status(),
                rpsPerCopy,
                totalThroughput,
                targetRps,
                achievedRps,
                calibration.usedTests(),
                calibration.ttftK(),
                calibration.tpotK(),
                calibration.ttftLevel(),
                calibration.ttftStatus(),
                calibration.tpotLevel(),
                calibration.tpotStatus(),
                calibration.canSendToTest()
        );

        CalculationResponseDto.PlacementDto placement = new CalculationResponseDto.PlacementDto(
                        copiesByRps,
                        copiesBySessions,
                        reserveCopies,
                        totalCopies,
                        cardsPerCopy,
                        totalCards,
                        copiesPerServer,
                        servers,
                        serverPowerKw.setScale(3, RoundingMode.HALF_UP),
                        serversPerRack,
                        racks,
                        totalPowerKw.setScale(3, RoundingMode.HALF_UP),
                        existingServers,
                        additionalServers,
                        additionalCards,
                        equipmentSufficient,
                        serversPerRackByPower,
                        serversPerRackBySpace,
                        serverHeightU,
                        serverHeightEstimated,
                        serversPerCopy
                );

        // 6. CAPEX

        // Количество GPU, за которые необходимо заплатить.
        int cardsToPurchase = request.scenario()
                == CalculationRequestDto.Scenario.OWN_EQUIPMENT
                ? additionalCards
                : totalCards;

        BigDecimal gpuPrice = decimalObject(selectedGpu.getPriceRub());

        if (gpuPrice != null && gpuPrice.signum() < 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Цена GPU в каталоге не может быть отрицательной");
        }
        if (gpuPrice == null) {
            // Своё оборудование без докупки: цена карт не нужна
            if (cardsToPurchase > 0) {
                throw new ResponseStatusException(
                        HttpStatus.BAD_REQUEST,
                        "Нужно докупить GPU: " + cardsToPurchase + ", а у «" + selectedGpu.getName()
                                + "» в каталоге нет цены. Укажите цену, чтобы посчитать CAPEX докупки"
                );
            }
            gpuPrice = BigDecimal.ZERO;
        }

        BigDecimal platformPrice = selectedPlatform == null
                ? BigDecimal.ZERO
                : selectedPlatform.getPriceWithoutGpuRub();

        if (platformPrice == null || platformPrice.signum() < 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Для расчёта CAPEX необходимо указать неотрицательную цену серверной платформы");
        }

        // Количество серверов, за которые необходимо заплатить.
        int serversToPurchase = request.scenario()
                == CalculationRequestDto.Scenario.OWN_EQUIPMENT
                ? additionalServers
                : servers;

        BigDecimal gpuCapex = gpuPrice.multiply(BigDecimal.valueOf(cardsToPurchase));
        BigDecimal platformCapex = platformPrice.multiply(BigDecimal.valueOf(serversToPurchase));
        BigDecimal capex = gpuCapex.add(platformCapex);

        // 7. ГАРАНТИЯ И ДОПОЛНИТЕЛЬНЫЕ РАСХОДЫ

        // Доля расходов на гарантию.
        // По умолчанию — 10% от CAPEX ежегодно, начиная со второго года.
        BigDecimal warrantyRate = setting(
                settings,
                new BigDecimal("0.10"),
                "warranty_rate",
                "warranty_percent"
        );

        if (warrantyRate.compareTo(BigDecimal.ONE) > 0) {
            warrantyRate = warrantyRate.divide(
                    new BigDecimal("100"),
                    6,
                    RoundingMode.HALF_UP
            );
        }

        if (warrantyRate.signum() < 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Доля гарантийных расходов не может быть отрицательной");
        }

        // Горизонт расчёта.
        int horizonYears = setting(
                settings,
                BigDecimal.valueOf(5),
                "tco_horizon_years",
                "horizon_years"
        ).intValueExact();

        if (horizonYears < 1) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Горизонт расчёта должен быть не меньше одного года");
        }

        // PUE и тариф обязательно берём из текущей версии настроек.
        BigDecimal pue = requiredSetting(settings, "pue");
        BigDecimal electricityTariff = requiredSetting(settings, "electricity_tariff", "electricity_tariff_rub_kwh");

        if (pue.signum() <= 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "PUE должен быть больше нуля");
        }

        if (electricityTariff.signum() < 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Тариф на электроэнергию не может быть отрицательным");
        }

        // Электроэнергия за год:
        // E = суммарная мощность серверов (кВт) * 8760 * PUE * тариф.
        BigDecimal electricityPerYear = totalPowerKw.multiply(new BigDecimal("8760")).multiply(pue).multiply(electricityTariff);

        // Гарантия за год.
        // В первый год гарантийные расходы отсутствуют.
        BigDecimal warrantyPerYear = capex.multiply(warrantyRate);

        // Дополнительные расходы за год.
        List<CalculationResponseDto.CostItemDto> costItemDtos = new ArrayList<>();
        BigDecimal otherCostsPerYear = BigDecimal.ZERO;
        for (CostItem item : costItems) {
            if (!Boolean.TRUE.equals(item.getEnabled())) {
                    continue;
            }
            BigDecimal itemPerYear = calculateCostItemPerYear(item, capex, servers, racks);
            otherCostsPerYear = otherCostsPerYear.add(itemPerYear);
            costItemDtos.add(new CalculationResponseDto.CostItemDto(
                            item.getName(),
                            item.getCalculationType().name(),
                            money(itemPerYear),
                            money(itemPerYear.multiply(BigDecimal.valueOf(horizonYears))))
            );
        }

        // 8. ПОГОДОВОЙ РАСЧЁТ TCO

        List<CalculationResponseDto.YearCostDto> yearlyCosts = new ArrayList<>();
        BigDecimal totalTco = BigDecimal.ZERO;
        for (int year = 1; year <= horizonYears; year++) {

            // CAPEX учитывается только в первом году.
            BigDecimal capexForYear = year == 1 ? capex : BigDecimal.ZERO;

            // Электроэнергия учитывается каждый год.
            BigDecimal electricityForYear = electricityPerYear;

            // Гарантия учитывается со второго года.
            BigDecimal warrantyForYear = year == 1 ? BigDecimal.ZERO : warrantyPerYear;

            // Дополнительные расходы учитываются каждый год.
            BigDecimal otherCostsForYear = otherCostsPerYear;
            BigDecimal yearTotal = capexForYear.add(electricityForYear).add(warrantyForYear).add(otherCostsForYear);
            totalTco = totalTco.add(yearTotal);

            yearlyCosts.add(new CalculationResponseDto.YearCostDto(
                            year,
                            money(capexForYear),
                            money(electricityForYear),
                            money(warrantyForYear),
                            money(otherCostsForYear),
                            money(yearTotal))
            );
        }

        CalculationResponseDto.CostDto cost = new CalculationResponseDto.CostDto(
                        money(capex),
                        money(electricityPerYear),
                        money(warrantyPerYear),
                        money(otherCostsPerYear),
                        horizonYears,
                        money(totalTco),
                        costItemDtos
                );

        return new CalculationResponseDto.ResultDto(
                memory,
                performance,
                placement,
                cost,
                yearlyCosts,
                warnings
        );
    }

    private BigDecimal calculateCostItemPerYear(CostItem item, BigDecimal capex, int servers, int racks) {
        if (item.getValue() == null || item.getCalculationType() == null) {
            return BigDecimal.ZERO;
        }

        BigDecimal value = item.getValue();

        return switch (item.getCalculationType()) {

            case FIXED_PER_YEAR -> value;
            case PER_SERVER_PER_YEAR -> value.multiply(BigDecimal.valueOf(servers));
            case PER_RACK_PER_YEAR -> value.multiply(BigDecimal.valueOf(racks));
            case CAPEX_PERCENT_PER_YEAR -> {
                BigDecimal rate = value;
                if (rate.compareTo(BigDecimal.ONE) > 0) {
                    rate = rate.divide(new BigDecimal("100"), 6, RoundingMode.HALF_UP);
                }
                yield capex.multiply(rate);
            }
        };
    }

    private BigDecimal requiredSetting(Map<String, BigDecimal> settings, String... keys) {
        for (String key : keys) {
            BigDecimal value = settings.get(key);
            if (value != null) {
                return value;
            }
        }
        throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "В текущей версии настроек отсутствует обязательный параметр: " + String.join(" / ", keys));
    }

    private BigDecimal money(BigDecimal value) {
        if (value == null) {
            return null;
        }
        return value.setScale(0, RoundingMode.HALF_UP);
    }

    private int divideCeiling(BigDecimal dividend, BigDecimal divisor) {

        if (divisor == null || divisor.signum() <= 0) {
            throw new IllegalArgumentException("Делитель должен быть больше нуля");
        }

        return dividend.divide(divisor, 0, RoundingMode.CEILING).intValueExact();
    }

    private int divideCeiling(int dividend, int divisor) {
        if (dividend < 0 || divisor <= 0) {
            throw new IllegalArgumentException("Количество сессий должно быть неотрицательным, а сессий на копию должно быть больше нуля");
        }

        return (int) (((long) dividend + divisor - 1) / divisor);
    }

    private BigDecimal setting(Map<String, BigDecimal> settings, BigDecimal fallback, String... keys) {
        for (String key : keys) {
            BigDecimal value = settings.get(key);
            if (value != null) {
                return value;
            }
        }
        return fallback;
    }

    private BigDecimal decimalObject(Object value) {
        if (value == null) {
            return null;
        }
        if (value instanceof BigDecimal decimal) {
            return decimal;
        }
        if (value instanceof Number number) {
            return new BigDecimal(number.toString());
        }
        return new BigDecimal(value.toString());
    }

    private Map<String, Object> buildCatalogSnapshot(
            AiModel model,
            Gpu selectedGpu,
            SettingsVersion settingsVersion,
            List<Gpu> allGpus,
            List<ServerPlatform> platforms,
            List<SettingValue> settings,
            List<CostItem> costItems,
            List<BenchmarkTest> benchmarkTests) {

        Map<String, Object> snapshot = new LinkedHashMap<>();

        snapshot.put("model", modelSnapshot(model));

        snapshot.put(
                "gpus",
                allGpus.stream()
                        .map(this::gpuSnapshot)
                        .toList()
        );

        snapshot.put("selectedGpuId",
                selectedGpu == null ? null : selectedGpu.getId());

        snapshot.put(
                "platforms",
                platforms.stream()
                        .map(this::platformSnapshot)
                        .toList()
        );
        snapshot.put(
                "tests",
                benchmarkTests == null
                        ? List.of()
                        : benchmarkTests.stream()
                                .map(test -> new BenchmarkTestSnapshot(
                                        test.getId(),
                                        test.getModel().getId(),
                                        test.getGpu().getId(),
                                        test.getGpuCount(),
                                        test.getTp(),
                                        test.getWeightsPrecision(),
                                        test.getKvPrecision(),
                                        test.getInputTokens(),
                                        test.getOutputTokens(),
                                        test.getConcurrency(),

                                        test.getTtftP50Ms(),
                                        test.getTtftP90Ms(),
                                        test.getTtftP99Ms(),

                                        test.getTpotP50Ms(),
                                        test.getTpotP90Ms(),
                                        test.getTpotP99Ms(),

                                        test.getRequestRate(),
                                        test.getOutputThroughput(),

                                        test.getSourceType().name(),
                                        test.getRuntime(),
                                        test.getRuntimeVersion(),
                                        test.getMeasuredAt(),

                                        test.getModel().getParamsMrd(),
                                        test.getModel().getActiveParamsMrd(),
                                        test.getModel().getLayersCount(),
                                        test.getModel().getKvHeads(),
                                        test.getModel().getHeadSize(),
                                        test.getModel().getFullAttentionLayersCount(),
                                        test.getPipelineStages()
                                ))
                                .toList()
        );

        snapshot.put("settingsVersionId", settingsVersion.getId());
        snapshot.put("settingsVersionNumber",
                settingsVersion.getVersionNumber());

        snapshot.put(
                "settings",
                settings.stream()
                        .map(this::settingSnapshot)
                        .toList()
        );

        snapshot.put(
                "costItems",
                costItems.stream()
                        .map(this::costItemSnapshot)
                        .toList()
        );

        return snapshot;
    }

    private Map<String, Object> modelSnapshot(AiModel model) {

        Map<String, Object> value = new LinkedHashMap<>();

        value.put("id", model.getId());
        value.put("name", model.getName());
        value.put("developer", model.getDeveloper());
        value.put("paramsMrd", model.getParamsMrd());
        value.put("activeParamsMrd", model.getActiveParamsMrd());
        value.put("maxContextTokens", model.getMaxContextTokens());
        value.put("modality", model.getModality());
        value.put("precisions", model.getPrecisions());
        value.put("quantizationMethod", model.getQuantizationMethod());
        value.put("layersCount", model.getLayersCount());
        value.put("fullAttentionLayersCount", model.getFullAttentionLayersCount());
        value.put("linearAttentionLayersCount", model.getLinearAttentionLayersCount());
        value.put("attentionHeads", model.getAttentionHeads());
        value.put("kvHeads", model.getKvHeads());
        value.put("headSize", model.getHeadSize());
        value.put("source", model.getSource());
        value.put("sourceDate", model.getSourceDate());

        return value;
    }

    private Map<String, Object> gpuSnapshot(Gpu gpu) {

        Map<String, Object> value = new LinkedHashMap<>();

        value.put("id", gpu.getId());
        value.put("name", gpu.getName());
        value.put("vramGb", gpu.getVramGb());
        value.put("memoryBandwidthTbS", gpu.getMemoryBandwidthTbS());
        value.put("tflopsFp16", gpu.getTflopsFp16());
        value.put("tflopsFp8", gpu.getTflopsFp8());
        value.put("tflopsFp4", gpu.getTflopsFp4());
        value.put("topsInt8", gpu.getTopsInt8());
        value.put("powerW", gpu.getPowerW());
        value.put("formFactor", gpu.getFormFactor());
        value.put("priceRub", gpu.getPriceRub());
        value.put("supportedPrecisions", gpu.getSupportedPrecisions());
        value.put("source", gpu.getSource());
        value.put("sourceDate", gpu.getSourceDate());
        value.put("priceSource", gpu.getPriceSource());
        value.put("priceDate", gpu.getPriceDate());

        return value;
    }

    private Map<String, Object> settingSnapshot(SettingValue setting) {

        Map<String, Object> value = new LinkedHashMap<>();

        value.put("key", setting.getSettingKey());
        value.put("value", setting.getValue());
        value.put("unit", setting.getUnit());
        value.put("source", setting.getSource());
        value.put("sourceDate", setting.getSourceDate());
        value.put("comment", setting.getComment());

        return value;
    }

    private Map<String, Object> costItemSnapshot(CostItem item) {

        Map<String, Object> value = new LinkedHashMap<>();

        value.put("name", item.getName());
        value.put("calculationType", item.getCalculationType());
        value.put("value", item.getValue());
        value.put("enabled", item.getEnabled());

        return value;
    }

    private Map<String, Object> platformSnapshot(ServerPlatform platform) {
        Map<String, Object> value = new LinkedHashMap<>();

        value.put("id", platform.getId());
        value.put("name", platform.getName());
        value.put("manufacturer", platform.getManufacturer());
        value.put("gpuSlots", platform.getGpuSlots());
        value.put("gpuFormFactor", platform.getGpuFormFactor());
        value.put("nvlink", platform.getNvlink());
        value.put("heightU", platform.getHeightU());
        value.put("ramGb", platform.getRamGb());
        value.put("storageTb", platform.getStorageTb());
        value.put("cpuCount", platform.getCpuCount());
        value.put("cpuTdpW", platform.getCpuTdpW());
        value.put("otherPowerW", platform.getOtherPowerW());
        value.put("priceWithoutGpuRub", platform.getPriceWithoutGpuRub());
        value.put("source", platform.getSource());
        value.put("sourceDate", platform.getSourceDate());
        value.put("comment", platform.getComment());

        return value;
    }

    public record BenchmarkCalibrationSnapshot(
            Long gpuId,
            Integer tp,
            BigDecimal ttftK,
            BigDecimal tpotK,
            String ttftLevel,
            String ttftStatus,
            String tpotLevel,
            String tpotStatus,
            List<BenchmarkTestSnapshot> usedTests
    ) {
    }

    private String normalizeFormFactor(String formFactor) {
        if (formFactor == null || formFactor.isBlank()) {
            return null;
        }
        StringBuilder sb = new StringBuilder(formFactor.length());
        for (int i = 0; i < formFactor.length(); i++) {
            char c = formFactor.charAt(i);
            if (!Character.isWhitespace(c) && c != ';' && c != ',' && c != '_' && c != '-') {
                sb.append(Character.toUpperCase(c));
            }
        }
        String normalized = sb.toString();
        return normalized.startsWith("PCIE") ? "PCIE" : normalized;
    }
    
    private ServerPlatform findCompatiblePlatform(Gpu gpu, int requiredGpuSlots, List<ServerPlatform> platforms) {
        String gpuFormFactor = normalizeFormFactor(gpu.getFormFactor());

        if (gpuFormFactor == null) {
            return null;
        }

        return platforms.stream()
                .filter(platform ->
                        gpuFormFactor.equals(
                                normalizeFormFactor(platform.getGpuFormFactor())
                        )
                )
                .filter(platform ->
                        platform.getGpuSlots() != null
                                && platform.getGpuSlots() >= requiredGpuSlots
                )
                .min(Comparator.comparingInt(ServerPlatform::getGpuSlots))
                .orElse(null);
    }

    private void validateModelForCalculation(AiModel model) {
        if (model.getParamsMrd() == null
                || model.getLayersCount() == null
                || model.getAttentionHeads() == null
                || model.getKvHeads() == null
                || model.getHeadSize() == null
                || model.getMaxContextTokens() == null) {

            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "В каталоге модели заполнены не все необходимые характеристики");
        }
    }

    private boolean hasRequiredGpuData(Gpu gpu, String precision) {
        return getGpuDataError(gpu, precision) == null;
    }

    private String getGpuDataError(Gpu gpu, String precision) {
        return getGpuDataError(gpu, precision, true);
    }

    private String getGpuDataError(Gpu gpu, String precision, boolean requirePrice) {

        if (gpu.getVramGb() == null) {
            return "Не указана видеопамять GPU (VRAM)";
        }

        if (gpu.getMemoryBandwidthTbS() == null
                || gpu.getMemoryBandwidthTbS() <= 0) {
            return "Не указана корректная пропускная способность памяти GPU";
        }

        if (gpu.getPowerW() == null || gpu.getPowerW() <= 0) {
            return "Не указана корректная мощность GPU";
        }

        if (requirePrice && (gpu.getPriceRub() == null || gpu.getPriceRub().signum() < 0)) {
            return "Не указана корректная цена GPU";
        }

        if (gpu.getFormFactor() == null || gpu.getFormFactor().isBlank()) {
            return "Не указан форм-фактор GPU";
        }

        if (gpu.getSupportedPrecisions() == null
                || gpu.getSupportedPrecisions().isBlank()) {
            return "Не указаны поддерживаемые точности GPU";
        }

        String requested = normalizePrecision(precision);
        boolean precisionSupported = PrecisionSupport.supports(
                java.util.Arrays.stream(gpu.getSupportedPrecisions().split("[;,]"))
                        .map(String::trim)
                        .map(this::normalizePrecision)
                        .collect(java.util.stream.Collectors.toSet()),
                requested);

        if (!precisionSupported) {
            return "GPU не поддерживает точность " + precision;
        }

        boolean performanceAvailable = switch (requested) {
            case "FP16", "BF16", "INT4" -> gpu.getTflopsFp16() != null;
            case "FP8" -> gpu.getTflopsFp8() != null;
            case "INT8" -> gpu.getTopsInt8() != null;
            case "FP4", "NVFP4" -> gpu.getTflopsFp4() != null;
            default -> false;
        };

        if (!performanceAvailable) {
            return "INT8".equals(requested)
                    ? "Для точности INT8 не указана производительность GPU в TOPS"
                    : "Для точности " + precision + " не указана производительность GPU в TFLOPS";
        }
        return null;
    }

    private boolean hasRequiredPlatformData(ServerPlatform platform) {
        return getPlatformDataError(platform) == null;
    }

    private String getPlatformDataError(ServerPlatform platform) {

        if (platform.getGpuSlots() == null || platform.getGpuSlots() <= 0) {
            return "Не указано корректное количество GPU-слотов платформы";
        }

        if (platform.getGpuFormFactor() == null
                || platform.getGpuFormFactor().isBlank()) {
            return "Не указан форм-фактор GPU для платформы";
        }

        if (platform.getCpuCount() == null || platform.getCpuCount() <= 0) {
            return "Не указано корректное количество CPU";
        }

        if (platform.getCpuTdpW() == null || platform.getCpuTdpW() <= 0) {
            return "Не указана корректная мощность CPU";
        }

        if (platform.getOtherPowerW() == null
                || platform.getOtherPowerW() < 0) {
            return "Не указана корректная дополнительная мощность платформы";
        }

        if (platform.getPriceWithoutGpuRub() == null
                || platform.getPriceWithoutGpuRub().signum() < 0) {
            return "Не указана корректная стоимость платформы без GPU";
        }

        return null;
    }

    private List<ServerPlatform> findCompatiblePlatforms(Gpu gpu, int requiredGpuSlots, List<ServerPlatform> platforms) {
        String gpuFormFactor = normalizeFormFactor(gpu.getFormFactor());

        if (gpuFormFactor == null) {
            return List.of();
        }

        return platforms.stream()
                .filter(platform ->gpuFormFactor.equals(normalizeFormFactor(platform.getGpuFormFactor())))
                .filter(platform -> platform.getGpuSlots() != null && platform.getGpuSlots() >= requiredGpuSlots)
                .toList();
    }

    private CalculationResponseDto.RejectedCandidateDto toRejectedCandidate(
            Gpu gpu,
            ServerPlatform platform,
            MemoryCalculationResult result,
            String code,
            String reason
    ) {
        return new CalculationResponseDto.RejectedCandidateDto(
                gpu == null ? null : gpu.getId(),
                gpu == null ? null : gpu.getName(),
                platform == null ? null : platform.getId(),
                platform == null ? null : platform.getName(),
                result == null ? null : result.selectedGpuCount(),
                code,
                reason == null ? "Конфигурация не прошла проверку" : reason,
                "MEMORY_NOT_FIT".equals(code) && result != null ? result.missingMemoryGb() : null,
                "MEMORY_NOT_FIT".equals(code) && result != null ? result.weightsGb() : null
        );
    }

    private String normalizePrecision(String precision) {
        return precision == null
                ? ""
                : precision.trim().toUpperCase(Locale.ROOT);
    }

    private BenchmarkCalibrationService.CalibrationResult calibratePerformance(
            AiModel model,
            Gpu gpu,
            CalculationRequestDto request,
            MemoryCalculationResult memoryResult,
            List<BenchmarkTest> benchmarkTests,
            Map<String, BigDecimal> settings
    ) {
        BigDecimal formulaTtftMs = memoryResult.ttftSeconds() == null
                ? null
                : memoryResult.ttftSeconds()
                        .multiply(new BigDecimal("1000"));

        BigDecimal formulaTpotMs = memoryResult.tpotMs();
        BigDecimal ttftFallbackK = settings.getOrDefault("ttft_k", BigDecimal.ONE);
        BigDecimal tpotFallbackK = settings.getOrDefault("tpot_k", BigDecimal.ONE);

        BenchmarkCalibrationService.CalibrationResult calibration = benchmarkCalibrationService.calibrate(
                model,
                gpu,
                request,
                MemoryCalculationResult.tensorParallelOf(memoryResult),
                MemoryCalculationResult.stagesOf(memoryResult),
                benchmarkTests,
                formulaTtftMs,
                formulaTpotMs
        );
        if (calibration == null || (ttftFallbackK.compareTo(BigDecimal.ONE) == 0
                && tpotFallbackK.compareTo(BigDecimal.ONE) == 0)) {
            return calibration;
        }
        BigDecimal ttftFallback = formulaTtftMs == null ? null : formulaTtftMs.multiply(ttftFallbackK);
        BigDecimal tpotFallback = formulaTpotMs == null ? null : formulaTpotMs.multiply(tpotFallbackK);
        return calibration.withFormulaFallback(ttftFallback, tpotFallback, ttftFallbackK, tpotFallbackK);
    }

    private static int compareDiagnosticTtft(
            BenchmarkCalibrationService.CalibrationResult a,
            BenchmarkCalibrationService.CalibrationResult b
    ) {
        BigDecimal at = a == null || a.ttftMs() == null ? BigDecimal.valueOf(Long.MAX_VALUE) : a.ttftMs();
        BigDecimal bt = b == null || b.ttftMs() == null ? BigDecimal.valueOf(Long.MAX_VALUE) : b.ttftMs();
        return at.compareTo(bt);
    }

    private CalculationResponseDto.ResultDto buildPerformanceDiagnosticResult(
            CalculationRequestDto request,
            PerformanceDiagnostic diag
    ) {
        MemoryCalculationResult memoryResult = diag.memory();
        BenchmarkCalibrationService.CalibrationResult calibration = diag.calibration();
        CalculationResponseDto.MemoryDto memory = new CalculationResponseDto.MemoryDto(
                memoryResult.weightsGb(),
                memoryResult.kvCacheGb(),
                memoryResult.requiredMemoryGb(),
                memoryResult.availableMemoryGb()
        );
        CalculationResponseDto.PerformanceDto performance = new CalculationResponseDto.PerformanceDto(
                calibration.ttftMs(),
                calibration.tpotMs(),
                calibration.level(),
                "Не укладывается в задержку",
                null,
                memoryResult.outputTokensPerSecond(),
                request.load().targetRps(),
                null,
                calibration.usedTests(),
                calibration.ttftK(),
                calibration.tpotK(),
                calibration.ttftLevel(),
                calibration.ttftStatus(),
                calibration.tpotLevel(),
                calibration.tpotStatus(),
                false
        );
        CalculationResponseDto.PlacementDto placement = new CalculationResponseDto.PlacementDto(
                null, null, null, null,
                memoryResult.selectedGpuCount(),
                null, null, null, null, null, null, null,
                null, null, null, false,
                null, null, null, null
        );
        CalculationResponseDto.CostDto cost = new CalculationResponseDto.CostDto(
                null, null, null, null, null, null, List.of()
        );
        return new CalculationResponseDto.ResultDto(
                memory,
                performance,
                placement,
                cost,
                List.of(),
                List.of(diag.reason())
        );
    }

    private CalculationResponseDto.ResultDto buildMemoryDiagnosticResult(
            CalculationRequestDto request,
            MemoryCalculationResult memoryResult
    ) {
        BigDecimal missingMemory = memoryResult.missingMemoryGb();

        List<String> warnings = new ArrayList<>();

        warnings.add("Модель не помещается в имеющееся оборудование.");
        warnings.add("Требуется видеопамяти: " + memoryResult.requiredMemoryGb() + " ГБ.");
        warnings.add("Доступно видеопамяти: " + memoryResult.availableMemoryGb() + " ГБ.");
        warnings.add("Недостаток видеопамяти: " + missingMemory + " ГБ.");
        warnings.add("Для размещения модели необходимо изменить конфигурацию или уменьшить требования к памяти.");

        CalculationResponseDto.MemoryDto memory =
                new CalculationResponseDto.MemoryDto(
                        memoryResult.weightsGb(),
                        memoryResult.kvCacheGb(),
                        memoryResult.requiredMemoryGb(),
                        memoryResult.availableMemoryGb()
                );

        CalculationResponseDto.PerformanceDto performance =
                new CalculationResponseDto.PerformanceDto(
                        memoryResult.ttftSeconds() == null
                                ? null
                                : memoryResult.ttftSeconds().multiply(
                                        new BigDecimal("1000")
                                ),
                        memoryResult.tpotMs(),
                        "Не рассчитано",
                        "Модель не помещается в видеопамять",
                        null,
                        memoryResult.outputTokensPerSecond(),
                        request.load().targetRps(),
                        null,
                        List.of(),
                        null,
                        null,
                        null,
                        "Не рассчитано",
                        null,
                        "Не рассчитано",
                        false
                );

        CalculationResponseDto.PlacementDto placement = new CalculationResponseDto.PlacementDto(
                        null, null, null, null,
                        memoryResult.selectedGpuCount(),
                        null, null, null, null, null, null, null,
                        null, null, null, false,
                        null, null, null, null
                );

        CalculationResponseDto.CostDto cost =
                new CalculationResponseDto.CostDto(
                        null, null, null, null, null, null, List.of()
                );

        return new CalculationResponseDto.ResultDto(
                memory,
                performance,
                placement,
                cost,
                List.of(),
                warnings
        );
    }

    private CalculationResponseDto.MemoryAlternativesDto calculateMemoryAlternatives(CalculationRequestDto request, AiModel model, Gpu gpu, Map<String, BigDecimal> settings) {
        if (gpu == null || model == null) {
            return null;
        }
        CalculationResponseDto.Fp8AlternativeDto fp8 = calculateFp8Alternative(request, model, gpu, settings);
        MemoryCalculationRequest memoryRequest = toMemoryRequest(request, model);
        Integer maxContext = memoryCalculationService.calculateMaxFittingContext(memoryRequest, model, gpu, settings);
        Integer maxInput = null;
        Integer maxOutput = null;

        if (maxContext != null) {
            long originalTotal = (long) request.load().inputTokens() + request.load().outputTokens();

            if (originalTotal > 0) {
                BigDecimal inputRatio = BigDecimal.valueOf(request.load().inputTokens()
                ).divide(
                        BigDecimal.valueOf(originalTotal),
                        12,
                        RoundingMode.HALF_UP
                );

                maxInput = BigDecimal.valueOf(maxContext)
                        .multiply(inputRatio)
                        .setScale(0, RoundingMode.DOWN)
                        .intValue();

                maxOutput = maxContext - maxInput;
            }
        }

        int currentCardsPerServer = request.equipment() != null
                && request.equipment().cardsPerServer() != null
                ? request.equipment().cardsPerServer()
                : 1;

        int maxCardsPerServer = 8;

        if (request.platformId() != null) {
            ServerPlatform platform = platformRepository.findById(request.platformId())
                    .orElse(null);

            if (platform != null && platform.getGpuSlots() != null) {
                maxCardsPerServer = Math.min(platform.getGpuSlots(), 8);
            }
        }

        Integer recommendedCardsPerServer = null;
        Integer additionalCardsForMemory = null;
        Boolean fitsWithRecommendedCards = false;

        BigDecimal availableMemoryWithRecommendedCardsGb = null;
        BigDecimal missingMemoryWithRecommendedCardsGb = null;

        // Проверяем конфигурации с 1, 2, 4 и 8 GPU.
        List<Integer> gpuCounts = List.of(1, 2, 4, 8);

        for (Integer cardsCount : gpuCounts) {
            if (cardsCount > maxCardsPerServer || cardsCount < currentCardsPerServer) {
                continue;
            }

            MemoryCalculationRequest alternativeRequest = toMemoryRequest(request, model);
            alternativeRequest.setCardsPerServer(cardsCount);
            GpuComparisonResult alternativeComparison =
                    memoryCalculationService.calculateSnapshot(
                            alternativeRequest,
                            model,
                            List.of(gpu),
                            settings
                    );

            MemoryCalculationResult alternativeResult = alternativeComparison.results().stream().findFirst().orElse(null);
            if (alternativeResult == null) {
                continue;
            }
            availableMemoryWithRecommendedCardsGb = alternativeResult.availableMemoryGb();
            missingMemoryWithRecommendedCardsGb = alternativeResult.missingMemoryGb();
            if (alternativeResult.fits()) {
                recommendedCardsPerServer = cardsCount;
                additionalCardsForMemory = cardsCount - currentCardsPerServer;
                fitsWithRecommendedCards = true;
                break;
            }
        }

        return new CalculationResponseDto.MemoryAlternativesDto(
                fp8,
                maxContext,
                maxInput,
                maxOutput,
                recommendedCardsPerServer,
                additionalCardsForMemory,
                fitsWithRecommendedCards,
                availableMemoryWithRecommendedCardsGb,
                missingMemoryWithRecommendedCardsGb,
                calculateQuantizationAlternatives(request, model, gpu, settings, currentCardsPerServer, maxCardsPerServer),
                null
        );
    }

    /** Копия модели для расчёта памяти с ещё одним вариантом весов. Не сохраняется. */
    private static AiModel withWeightVariant(AiModel model, String precision) {
        AiModel copy = new AiModel();
        copy.setId(model.getId());
        copy.setName(model.getName());
        copy.setParamsMrd(model.getParamsMrd());
        copy.setActiveParamsMrd(model.getActiveParamsMrd());
        copy.setLayersCount(model.getLayersCount());
        copy.setAttentionHeads(model.getAttentionHeads());
        copy.setKvHeads(model.getKvHeads());
        copy.setHeadSize(model.getHeadSize());
        copy.setMaxContextTokens(model.getMaxContextTokens());
        copy.setPrecisions((model.getPrecisions() == null ? "" : model.getPrecisions() + ";") + precision);
        return copy;
    }

    /** Байт на один вес – для выбора точностей легче текущей. */
    private static double bytesPerWeight(String precision) {
        return switch (precision == null ? "" : precision.trim().toUpperCase(Locale.ROOT)) {
            case "FP8", "INT8" -> 1.0;
            case "INT4", "FP4", "NVFP4" -> 0.5;
            default -> 2.0;
        };
    }

    private static Set<String> precisionSet(String value) {
        return value == null
                ? Set.of()
                : java.util.Arrays.stream(value.split("[;,]"))
                        .map(item -> item.trim().toUpperCase(Locale.ROOT))
                        .filter(item -> !item.isEmpty())
                        .collect(java.util.stream.Collectors.toSet());
    }

    /**
     * Модель с более лёгкими весами (FP8, INT8, INT4, FP4): помещается ли сейчас и при скольких GPU в
     * сервере поместится. Считаем и те точности, которых у модели в каталоге нет, – чтобы подсказать
     * добавить вариант весов, если он помог бы. Точности, которые карта не считает, только помечаем.
     */
    private List<CalculationResponseDto.QuantizationAlternativeDto> calculateQuantizationAlternatives(
            CalculationRequestDto request,
            AiModel model,
            Gpu gpu,
            Map<String, BigDecimal> settings,
            int currentCardsPerServer,
            int maxCardsPerServer
    ) {
        double currentBytes = bytesPerWeight(request.weightsPrecision());
        Set<String> gpuPrecisions = precisionSet(gpu.getSupportedPrecisions());
        Set<String> modelPrecisions = precisionSet(model.getPrecisions());
        List<CalculationResponseDto.QuantizationAlternativeDto> alternatives = new ArrayList<>();

        for (String precision : List.of("FP8", "INT8", "INT4", "FP4")) {
            if (bytesPerWeight(precision) >= currentBytes) {
                continue;
            }
            // Карта должна не только уметь точность, но и иметь для неё TFLOPS/TOPS – иначе полный
            // расчёт в этой точности не пройдёт, и совет «поместится» вёл бы в тупик
            boolean gpuSupported = PrecisionSupport.supports(gpuPrecisions, precision)
                    && getGpuDataError(gpu, precision, false) == null;
            boolean modelHasVariant = PrecisionSupport.modelOffers(modelPrecisions, precision);
            BigDecimal totalGb = null;
            boolean fitsNow = false;
            Integer cardsNeeded = null;

            if (gpuSupported) {
                List<Integer> counts = new ArrayList<>();
                counts.add(currentCardsPerServer);
                for (int cards : List.of(1, 2, 4, 8)) {
                    if (cards > currentCardsPerServer && cards <= maxCardsPerServer) {
                        counts.add(cards);
                    }
                }
                CalculationRequestDto quantized = new CalculationRequestDto(
                        request.scenario(),
                        request.model(),
                        precision,
                        request.kvPrecision(),
                        request.load(),
                        request.equipment(),
                        request.gpuId(),
                        request.platformId(),
                        request.configurationId(),
                        request.author(),
                        request.comment()
                );
                // Варианта весов у модели нет – считаем на копии с ним (сущность из базы не трогаем),
                // чтобы подсказать: «в INT4 поместилось бы, добавьте вариант в каталог»
                AiModel subject = modelHasVariant ? model : withWeightVariant(model, precision);
                try {
                    for (int cards : counts) {
                        MemoryCalculationRequest memoryRequest = toMemoryRequest(quantized, subject);
                        memoryRequest.setCardsPerServer(cards);
                        GpuComparisonResult comparison = memoryCalculationService
                                .calculateSnapshot(memoryRequest, subject, List.of(gpu), settings);
                        MemoryCalculationResult result = comparison == null || comparison.results() == null
                                ? null
                                : comparison.results().stream().findFirst().orElse(null);
                        if (result == null) {
                            break;
                        }
                        if (cards == currentCardsPerServer) {
                            totalGb = result.requiredMemoryGb();
                            fitsNow = result.fits();
                        }
                        if (result.fits()) {
                            cardsNeeded = cards;
                            break;
                        }
                    }
                } catch (ResponseStatusException | IllegalArgumentException exception) {
                    // Точность не считается для этой модели или карты – оставляем без цифр
                }
            }

            alternatives.add(new CalculationResponseDto.QuantizationAlternativeDto(
                    precision,
                    request.kvPrecision(),
                    totalGb,
                    fitsNow,
                    cardsNeeded,
                    gpuSupported,
                    modelHasVariant
            ));
        }
        return alternatives;
    }

    private CalculationResponseDto.Fp8AlternativeDto calculateFp8Alternative(
            CalculationRequestDto request,
            AiModel model,
            Gpu gpu,
            Map<String, BigDecimal> settings
    ) {
        if (getGpuDataError(gpu, "FP8", request.scenario() != CalculationRequestDto.Scenario.OWN_EQUIPMENT) != null) {
            return null;
        }

        try {
            CalculationRequestDto fp8Request = new CalculationRequestDto(
                    request.scenario(),
                    request.model(),
                    "FP8",
                    "FP8",
                    request.load(),
                    request.equipment(),
                    request.gpuId(),
                    request.platformId(),
                    request.configurationId(),
                    request.author(),
                    request.comment()
            );

            MemoryCalculationRequest memoryRequest = toMemoryRequest(fp8Request, model);
            GpuComparisonResult comparison = memoryCalculationService.calculateSnapshot(memoryRequest, model, List.of(gpu), settings);

            if (comparison.results().isEmpty()) {
                return null;
            }

            MemoryCalculationResult result = comparison.results().getFirst();

            return new CalculationResponseDto.Fp8AlternativeDto(
                    "FP8",
                    "FP8",
                    result.weightsGb(),
                    result.kvCacheGb(),
                    result.requiredMemoryGb(),
                    result.availableMemoryGb(),
                    result.missingMemoryGb(),
                    result.fits(),
                    result.ttftSeconds() == null
                            ? null
                            : result.ttftSeconds().multiply(
                                    new BigDecimal("1000")
                            ),
                    result.tpotMs()
            );

        } catch (ResponseStatusException | IllegalArgumentException exception) {
            return null;
        }
    }

    /**
     * Высота сервера, если в каталоге её нет: GPU-серверы на SXM/OAM на 8 карт – 8U (HGX, OAM-платы),
     * на 4 – 4U; PCIe на 5–8 карт – 4U, на 3–4 – 2U, меньше – 2U (с запасом: бывают и 1U).
     */
    static int estimateServerHeightU(ServerPlatform platform, int cardsPerServer) {
        int slots = platform != null && platform.getGpuSlots() != null ? platform.getGpuSlots() : cardsPerServer;
        String formFactor = platform != null && platform.getGpuFormFactor() != null ? platform.getGpuFormFactor() : "PCIe";
        if ("SXM".equalsIgnoreCase(formFactor) || "OAM".equalsIgnoreCase(formFactor)) {
            return slots >= 8 ? 8 : 4;
        }
        return slots >= 5 ? 4 : 2;
    }


    /**
     * Полная конфигурация сервера заказчика: хватит ли ОЗУ и дисков под выбранные карты и модель.
     * Только предупреждения – подбор от них не меняется. Нет данных – молчим.
     */
    public static List<String> serverConfigWarnings(ServerPlatform platform, Gpu gpu, int cardsPerServer, BigDecimal weightsGb) {
        List<String> result = new ArrayList<>();
        if (platform == null) {
            return result;
        }
        if (platform.getRamGb() != null && gpu != null && gpu.getVramGb() != null) {
            long vramInServer = (long) gpu.getVramGb() * cardsPerServer;
            if (platform.getRamGb() < vramInServer) {
                result.add("ОЗУ сервера (" + platform.getRamGb() + " ГБ) меньше видеопамяти карт в нём ("
                        + vramInServer + " ГБ): веса грузятся через ОЗУ, запуск модели будет медленным или не пройдёт."
                        + " Обычно ставят ОЗУ не меньше суммарной видеопамяти");
            }
        }
        if (platform.getStorageTb() != null && weightsGb != null) {
            // Веса плюс запас на кэш движка, токенизатор и систему – не больше 80% дисков
            BigDecimal usableGb = platform.getStorageTb().multiply(new BigDecimal("1000")).multiply(new BigDecimal("0.8"));
            if (weightsGb.compareTo(usableGb) > 0) {
                result.add("Веса модели (≈ " + weightsGb.setScale(0, RoundingMode.HALF_UP) + " ГБ) не поместятся на диски сервера ("
                        + platform.getStorageTb().stripTrailingZeros().toPlainString() + " ТБ): нужен накопитель больше");
            }
        }
        return result;
    }

}
