package com.example.backend.service;

import java.time.OffsetDateTime;
import java.util.Collection;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import com.example.backend.dto.BenchmarkTestRequestDto;
import com.example.backend.dto.StandAgentJobResponseDto;
import com.example.backend.dto.StandJobCreateRequestDto;
import com.example.backend.dto.StandJobFailRequestDto;
import com.example.backend.dto.StandJobResponseDto;
import com.example.backend.dto.StandJobResultRequestDto;
import com.example.backend.dto.StandJobResultResponseDto;
import com.example.backend.dto.StandJobRoutingResponseDto;
import com.example.backend.entity.AiModel;
import com.example.backend.entity.BenchmarkTest;
import com.example.backend.entity.Calculation;
import com.example.backend.entity.Gpu;
import com.example.backend.entity.ServerPlatform;
import com.example.backend.entity.Stand;
import com.example.backend.entity.StandExecutorType;
import com.example.backend.entity.StandJob;
import com.example.backend.entity.StandJobStatus;
import com.example.backend.entity.StandVerificationLevel;
import com.example.backend.entity.TestSourceType;
import com.example.backend.repository.AiModelRepository;
import com.example.backend.repository.AppUserRepository;
import com.example.backend.security.CurrentUser;
import com.example.backend.repository.BenchmarkTestRepository;
import com.example.backend.repository.CalculationRepository;
import com.example.backend.repository.GpuRepository;
import com.example.backend.repository.ServerPlatformRepository;
import com.example.backend.repository.StandJobRepository;
import com.example.backend.repository.StandRepository;

import tools.jackson.core.JacksonException;
import tools.jackson.databind.ObjectMapper;

@Service
@Transactional
public class StandJobService {

    private final StandJobRepository jobRepository;
    private final CalculationRepository calculationRepository;
    private final AiModelRepository modelRepository;
    private final GpuRepository gpuRepository;
    private final ServerPlatformRepository platformRepository;
    private final StandRepository standRepository;
    private final BenchmarkTestRepository benchmarkTestRepository;
    private final BenchmarkTestService benchmarkTestService;
    private final StandAgentAuthService authService;
    private final StandRoutingEngine routingEngine;
    private final ObjectMapper objectMapper;

    /** Необязательно: в юнит-тестах сервис собирают без него – тогда заявка просто без автора. */
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private AppUserRepository userRepository;

    @Autowired
    public StandJobService(
            StandJobRepository jobRepository,
            CalculationRepository calculationRepository,
            AiModelRepository modelRepository,
            GpuRepository gpuRepository,
            ServerPlatformRepository platformRepository,
            StandRepository standRepository,
            BenchmarkTestRepository benchmarkTestRepository,
            BenchmarkTestService benchmarkTestService,
            StandAgentAuthService authService,
            StandRoutingEngine routingEngine,
            ObjectMapper objectMapper
    ) {
        this.jobRepository = jobRepository;
        this.calculationRepository = calculationRepository;
        this.modelRepository = modelRepository;
        this.gpuRepository = gpuRepository;
        this.platformRepository = platformRepository;
        this.standRepository = standRepository;
        this.benchmarkTestRepository = benchmarkTestRepository;
        this.benchmarkTestService = benchmarkTestService;
        this.authService = authService;
        this.routingEngine = routingEngine;
        this.objectMapper = objectMapper;
    }

    private void requireClusterAdmin() {
        var auth = org.springframework.security.core.context.SecurityContextHolder.getContext().getAuthentication();
        if (auth == null || auth.getAuthorities().stream().noneMatch(a -> "ROLE_ADMIN".equals(a.getAuthority()))) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Кластер настраивает администратор");
        }
    }

    @Transactional(readOnly = true)
    public List<com.example.backend.dto.ClusterPlan> clusters() {
        requireClusterAdmin();
        var ids = standRepository.findAllByOrderByCreatedAtDescIdDesc().stream()
                .map(Stand::getId).collect(java.util.stream.Collectors.toSet());
        return jobRepository.latestClusters().stream().map(StandJob::getClusterPlan)
                .filter(plan -> ids.containsAll(plan.ids())).toList();
    }

    public record PipelineEstimate(double weightsGb, double kvGb, double availableGb,
            double prefillNetworkMs, double decodeNetworkMs, boolean fits, Integer suggestedTp) {}

    public PipelineEstimate previewCluster(StandJobCreateRequestDto dto) {
        var plan = dto.getClusterPlan();
        if (plan == null) throw badRequest("Укажите состав кластера");
        requireClusterAdmin();
        var variant = dto.getVariant();
        int tp = variant.getTp();
        int pp = plan.nodes().size();
        if (!Objects.equals(dto.getTargetStandId(), plan.ids().get(0)) || tp > 64
                || variant.getGpuCount() != tp * pp || plan.ids().stream().distinct().count() != pp
                || plan.nodes().stream().map(n -> n.address()).distinct().count() != pp) {
            throw badRequest("Нужны разные серверы и адреса. Число GPU должно равняться TP × PP");
        }
        int maxTp = 64;
        var hosts = new java.util.HashSet<String>();
        for (var node : plan.nodes()) {
            if (!node.address().matches("(10[.]|192[.]168[.]|172[.](1[6-9]|2[0-9]|3[01])[.]).+")
                    || !node.address().matches("([0-9]{1,3}[.]){3}[0-9]{1,3}")
                    || java.util.Arrays.stream(node.address().split("[.]")).anyMatch(octet ->
                            Integer.parseInt(octet) > 255 || !Integer.toString(Integer.parseInt(octet)).equals(octet))) {
                throw badRequest("Для каждого узла нужен частный IPv4-адрес");
            }
            Stand member = standRepository.findById(node.standId()).orElseThrow(() -> badRequest("Узел удалён"));
            if (!StandRoutingEngine.pipelineCapable(member, variant.getGpu().getId(), tp)
                    || !hosts.add(member.getSshHost() + ":" + member.getSshPort())) {
                throw badRequest("Проверьте GPU, SSH и автоуправление на узле " + member.getName());
            }
            maxTp = Math.min(maxTp, member.getGpuCount());
        }
        var gpu = gpuRepository.findById(variant.getGpu().getId()).orElseThrow();
        var model = modelRepository.findById(variant.getModel().getId()).orElseThrow(() -> badRequest("Модель не найдена"));
        var load = dto.getLoad();
        if (!"BF16".equals(variant.getWeightsPrecision()) || !"BF16".equals(variant.getKvPrecision())
                || model.getHfId() == null || model.getHfId().isBlank() || model.getParamsMrd() == null
                || model.getLayersCount() == null || model.getLayersCount() < pp || model.getAttentionHeads() == null
                || model.getAttentionHeads() % tp != 0 || model.getHeadSize() == null || model.getKvHeads() == null
                || model.getKvHeads() <= 0 || (model.getKvHeads() % tp != 0 && tp % model.getKvHeads() != 0)
                || gpu.getVramGb() == null || load.getConcurrency() == null
                || load.getInputTokens() == null || load.getOutputTokens() == null) {
            throw badRequest("Нужна модель BF16 с HF ID и параметрами слоёв, голов и KV. Число голов должно делиться на TP");
        }
        long context = (long) load.getInputTokens() + load.getOutputTokens();
        if (model.getMaxContextTokens() != null && context > model.getMaxContextTokens()) {
            throw badRequest("Запрос и ответ превышают контекст модели");
        }
        // vLLM puts the remainder of nonuniform partitions on individual stages.
        double layers = Math.ceil((double) model.getLayersCount() / pp);
        double stageWeights = model.getParamsMrd() * 2.4 * layers / model.getLayersCount();
        double perHead = 4.0 * layers * model.getHeadSize() * context * load.getConcurrency() / 1e9;
        double weights = stageWeights / tp;
        double kv = perHead * Math.ceil((double) model.getKvHeads() / tp);
        double available = gpu.getVramGb() * 0.9;
        Integer suggestedTp = null;
        for (int cards = 1; cards <= maxTp; cards++) {
            if (model.getAttentionHeads() % cards != 0) continue;
            if (model.getKvHeads() % cards != 0 && cards % model.getKvHeads() != 0) continue;
            if (stageWeights / cards + perHead * Math.ceil((double) model.getKvHeads() / cards) <= available) {
                suggestedTp = cards;
                break;
            }
        }
        double bytes = 2.0 * model.getAttentionHeads() * model.getHeadSize() * load.getConcurrency();
        double transmit = bytes * 8 / (plan.bandwidthGbps() * 1e6);
        double latency = plan.latencyUs() / 1000.0;
        return new PipelineEstimate(weights, kv, available,
                (pp - 1) * (latency + transmit * load.getInputTokens()),
                (pp - 1) * (latency + transmit), weights + kv <= available, suggestedTp);
    }

    public StandJobResponseDto create(StandJobCreateRequestDto dto) {
        if (dto.getClusterPlan() != null && !previewCluster(dto).fits()) {
            throw badRequest("Недостаточно памяти на GPU для этой нагрузки");
        }

        if (dto.getVariant().getTp() > dto.getVariant().getGpuCount()) {
            throw badRequest("TP не может быть больше количества GPU");
        }
        Double offload = dto.getVariant().getCpuOffloadGb();
        boolean offloaded = offload != null && offload > 0;

        Calculation calculation = null;
        if (dto.getCalculationId() != null) {
            calculation = calculationRepository.findById(dto.getCalculationId())
                    .orElseThrow(() -> badRequest("Расчёт с ID " + dto.getCalculationId() + " не найден"));
        }

        Stand targetStand = null;
        if (dto.getTargetStandId() != null) {
            targetStand = standRepository.findById(dto.getTargetStandId())
                    .orElseThrow(() -> badRequest("Целевой стенд с ID " + dto.getTargetStandId() + " не найден"));
        }

        AiModel model = modelRepository.findById(dto.getVariant().getModel().getId())
                .orElseThrow(() -> badRequest("Модель с ID " + dto.getVariant().getModel().getId() + " не найдена"));
        if (model.getHfId() != null && !model.getHfId().isBlank()) {
            AiModelService.normalizeAndValidateHfId(model.getHfId());
        }

        // Выгрузку в ОЗУ задаёт движку сам сервис – значит, только конкретный SSH-стенд с автоуправлением
        if (offloaded && (dto.getClusterPlan() != null || targetStand == null
                || !targetStand.isSshEnabled() || !targetStand.isSshAutoManage())) {
            throw badRequest("Выгрузка в ОЗУ – только для теста на выбранном SSH-стенде с автоуправлением, без кластера");
        }

        // Иначе заявка на стенд только с адресом движка ждала бы в очереди вечно
        String engineOnlyProblem = routingEngine.engineOnlyModelProblem(targetStand, model);
        if (engineOnlyProblem != null) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, engineOnlyProblem);
        }

        Gpu gpu = gpuRepository.findById(dto.getVariant().getGpu().getId())
                .orElseThrow(() -> badRequest("GPU с ID " + dto.getVariant().getGpu().getId() + " не найден"));

        ServerPlatform platform = null;
        if (dto.getVariant().getPlatform() != null) {
            platform = platformRepository.findById(
                    dto.getVariant().getPlatform().getId()
            ).orElseThrow(() -> badRequest("Платформа с ID " + dto.getVariant().getPlatform().getId() + " не найдена"));
        }

        StandJob job = new StandJob();
        if (userRepository != null) {
            CurrentUser.username().flatMap(userRepository::findByUsernameIgnoreCase).ifPresent(job::setAuthor);
        }

        job.setClusterPlan(dto.getClusterPlan());
        job.setCalculation(calculation);
        job.setTargetStand(targetStand);
        job.setStand(null);
        job.setModel(model);
        job.setGpu(gpu);
        job.setPlatform(platform);

        job.setGpuCount(dto.getVariant().getGpuCount());
        job.setTp(dto.getVariant().getTp());
        job.setWeightsPrecision(dto.getVariant().getWeightsPrecision().trim());
        job.setKvPrecision(dto.getVariant().getKvPrecision().trim());
        job.setCpuOffloadGb(offloaded ? offload : null);

        job.setInputTokens(dto.getLoad().getInputTokens());
        job.setOutputTokens(dto.getLoad().getOutputTokens());
        job.setConcurrency(dto.getLoad().getConcurrency());
        job.setRequestRate(
                dto.getLoad().getRequestRate() != null
                        ? dto.getLoad().getRequestRate()
                        : dto.getLoad().getTargetRps() == null
                                ? null
                                : dto.getLoad().getTargetRps().doubleValue()
        );

        job.setProfile(dto.getLoad().getProfile());
        if (dto.getBenchTool() != null) {
            job.setBenchTool(dto.getBenchTool());
        }
        // Одна конфигурация может тестироваться на разных нагрузках и стендах.
        jobRepository.findActiveSameVariant(
                model.getId(), gpu.getId(), job.getTp(), job.getWeightsPrecision(), job.getKvPrecision(),
                List.of(StandJobStatus.QUEUED, StandJobStatus.ASSIGNED, StandJobStatus.RUNNING))
                .stream()
                .filter(active -> Objects.equals(active.getClusterPlan() == null ? null : active.getClusterPlan().ids(),
                                job.getClusterPlan() == null ? null : job.getClusterPlan().ids())
                        && Objects.equals(active.getGpuCount(), job.getGpuCount())
                        && Objects.equals(active.getCpuOffloadGb(), job.getCpuOffloadGb())
                        && Objects.equals(active.getInputTokens(), job.getInputTokens())
                        && Objects.equals(active.getOutputTokens(), job.getOutputTokens())
                        && Objects.equals(active.getConcurrency(), job.getConcurrency())
                        && Objects.equals(active.getRequestRate(), job.getRequestRate())
                        && active.getBenchTool() == job.getBenchTool()
                        && Objects.equals(active.getPlatform() == null ? null : active.getPlatform().getId(),
                                job.getPlatform() == null ? null : job.getPlatform().getId())
                        && Objects.equals(active.getTargetStand() == null ? null : active.getTargetStand().getId(),
                                job.getTargetStand() == null ? null : job.getTargetStand().getId()))
                .findFirst().ifPresent(active -> {
                    throw new ResponseStatusException(HttpStatus.CONFLICT,
                            "Такой тест уже в очереди или выполняется – заявка №" + active.getId());
                });

        job.setContextTokens(dto.getLoad().getContextTokens());
        job.setSessionsPerCopy(dto.getLoad().getSessionsPerCopy());
        job.setTotalSessions(dto.getLoad().getTotalSessions());
        job.setTargetTtftSeconds(dto.getLoad().getTargetTtftSeconds());
        job.setTargetTpotMs(dto.getLoad().getTargetTpotMs());
        job.setTargetRps(dto.getLoad().getTargetRps());
        job.setRpsReservePercent(dto.getLoad().getRpsReservePercent());

        job.setStatus(StandJobStatus.QUEUED);
        job.setProgressStage("В очереди планировщика");
        job.setProgressPct(0);
        job.setCreatedAt(OffsetDateTime.now());
        job.setSnapshotJson(buildSnapshotJson(job));

        return toResponse(jobRepository.save(job));
    }

    @Transactional(readOnly = true)
    public List<StandJobResponseDto> getAll() {
        return getAll(null);
    }

    /** Сколько заявок отдаём в списке по умолчанию и максимум за раз. */
    public static final int DEFAULT_JOBS_LIMIT = 200;
    public static final int MAX_JOBS_LIMIT = 1000;

    @Transactional(readOnly = true)
    public List<StandJobResponseDto> getAll(Long standId) {
        return getAll(standId, DEFAULT_JOBS_LIMIT);
    }

    @Transactional(readOnly = true)
    public List<StandJobResponseDto> getAll(Long standId, int limit) {
        // Список растёт с каждым тестом и опрашивается страницами раз в несколько секунд —
        // отдаём только последние заявки и подгружаем связи одним запросом
        int size = Math.max(1, Math.min(limit, MAX_JOBS_LIMIT));
        var page = org.springframework.data.domain.PageRequest.of(0, size);
        List<StandJob> jobs = standId == null
                ? jobRepository.findRecent(page)
                : jobRepository.findRecentForStand(standId, page);

        Map<Long, TestSourceType> sourceTypesByTestId = loadSourceTypesForDeletedStands(jobs);

        return jobs.stream()
                .map(job -> toResponse(job, sourceTypesByTestId))
                .toList();
    }

    /** «Мои тесты» в профиле: последние заявки автора. */
    @Transactional(readOnly = true)
    public List<StandJobResponseDto> getForAuthor(Long authorId, int limit) {
        int size = Math.max(1, Math.min(limit, MAX_JOBS_LIMIT));
        List<StandJob> jobs = jobRepository.findRecentForAuthor(
                authorId, org.springframework.data.domain.PageRequest.of(0, size));
        Map<Long, TestSourceType> sourceTypesByTestId = loadSourceTypesForDeletedStands(jobs);
        return jobs.stream().map(job -> toResponse(job, sourceTypesByTestId)).toList();
    }

    @Transactional(readOnly = true)
    public StandJobResponseDto getById(Long id) {
        StandJob job = findJob(id);
        Map<Long, TestSourceType> sourceTypesByTestId = Map.of();
        if (job.getStand() == null && job.getTestId() != null) {
            sourceTypesByTestId = benchmarkTestRepository.findById(job.getTestId())
                    .map(BenchmarkTest::getSourceType)
                    .map(type -> Map.of(job.getTestId(), type))
                    .orElse(Map.of());
        }
        return toResponse(job, sourceTypesByTestId);
    }

    @Transactional(readOnly = true)
    public StandJobRoutingResponseDto getRouting(Long id) {
        StandJob job = findJob(id);
        List<Stand> allStands = standRepository.findAllByOrderByCreatedAtDescIdDesc();
        Map<Long, Long> activeCounts = loadActiveCounts();
        OffsetDateTime now = OffsetDateTime.now();

        return new StandJobRoutingResponseDto(
                job.getId(),
                job.getStatus(),
                routingEngine.rankStands(job, allStands, activeCounts, now)
        );
    }

    public void cancel(Long id) {
        StandJob job = findJob(id);

        if (job.getStatus() == StandJobStatus.QUEUED || job.getStatus() == StandJobStatus.ASSIGNED) {
            job.setStatus(StandJobStatus.CANCELLED);
            job.setFinishedAt(OffsetDateTime.now());
            job.setProgressStage("Отменена");
            jobRepository.save(job);
            return;
        }

        if (job.getStatus() == StandJobStatus.RUNNING) {
            job.setStatus(StandJobStatus.CANCELLING);
            job.setCancelRequestedAt(OffsetDateTime.now());
            job.setProgressStage("Остановка теста…");
            jobRepository.save(job);
            return;
        }

        if (job.getStatus() == StandJobStatus.CANCELLING) {
            return;
        }

        throw new ResponseStatusException(
                HttpStatus.CONFLICT,
                "Отменить можно только активную или ожидающую заявку"
        );
    }

    public StandAgentJobResponseDto getNext(String authorization) {
        return getNext(authorization, null);
    }

    /**
     * @param modelHfIds модели, развёрнутые у агента (симуляторы или /v1/models движка).
     *                   Общему агенту без стенда отдаём только заявки на эти модели: раньше он
     *                   забирал любую заявку из общего пула (например, MetaX C550 × 2 без подходящего
     *                   стенда) и сразу ронял её с «модель не развёрнута на стенде».
     */
    public StandAgentJobResponseDto getNext(String authorization, Collection<String> modelHfIds) {
        StandAgentAuthService.AgentPrincipal principal = authService.authenticate(authorization);
        OffsetDateTime now = OffsetDateTime.now();

        if (principal.legacy() || principal.stand() == null) {
            List<String> hfIds = modelHfIds == null
                    ? List.of()
                    : modelHfIds.stream()
                            .filter(Objects::nonNull)
                            .map(String::trim)
                            .filter(id -> !id.isEmpty())
                            .distinct()
                            .toList();
            // Агент не сообщил свои модели (старая версия) – не угадываем, заявку не отдаём
            if (hfIds.isEmpty()) {
                return null;
            }
            List<StandJob> queuedBatch = jobRepository.findQueuedBatch();
            if (queuedBatch == null || queuedBatch.isEmpty()) {
                return null;
            }
            List<Stand> allStands = standRepository.findAllByOrderByCreatedAtDescIdDesc();
            for (StandJob candidate : queuedBatch) {
                if (candidate.getClusterPlan() != null || candidate.getTargetStand() != null) {
                    continue;
                }
                String jobHfId = candidate.getModel() != null ? candidate.getModel().getHfId() : null;
                if (jobHfId == null || hfIds.stream().noneMatch(m -> m.equalsIgnoreCase(jobHfId.trim()))) {
                    continue;
                }
                if (routingEngine.hasLiveVerifiedGpuStandForJob(candidate, allStands, now)) {
                    continue;
                }
                var locked = jobRepository.lockQueuedById(candidate.getId());
                if (locked.isPresent()) {
                    return claimJob(locked.get(), null, StandExecutorType.AGENT, now);
                }
            }
            return null;
        }

        Stand stand = principal.stand();
        // Фиксируем heartbeat до проверок, чтобы пауза/перегрузка сохраняли статус ONLINE
        stand.setLastSeenAt(now);
        standRepository.saveAndFlush(stand);

        if (stand.isDraft() || !stand.isAcceptingJobs() || stand.isCleanupRequired()) {
            return null;
        }

        // 1. Сначала забираем заявку, уже назначенную планировщиком этому стенду с исполнителем AGENT
        var preAssigned = jobRepository.lockNextAssignedForAgent(stand.getId());
        if (preAssigned.isPresent()) {
            return claimJob(preAssigned.get(), stand, StandExecutorType.AGENT, now);
        }

        // 2. Fallback для немедленного pull, если Scheduler ещё не успел сработать на тике
        Map<Long, Long> activeCounts = loadActiveCounts();
        if (activeCounts.getOrDefault(stand.getId(), 0L) >= 1L) {
            return null;
        }

        List<StandJob> queuedBatch = jobRepository.findQueuedBatch();
        if (queuedBatch == null || queuedBatch.isEmpty()) {
            return null;
        }

        List<Stand> allStands = standRepository.findAllByOrderByCreatedAtDescIdDesc();
        for (StandJob candidate : queuedBatch) {
            StandRoutingEngine.RoutingDecision decision =
                    routingEngine.evaluate(stand, candidate, allStands, activeCounts, now);
            if (!decision.eligible()) {
                continue;
            }
            if (decision.preferredExecutor() != null && decision.preferredExecutor() != StandExecutorType.AGENT) {
                continue;
            }

            var locked = jobRepository.lockQueuedById(candidate.getId());
            if (locked.isPresent()) {
                return claimJob(locked.get(), stand, StandExecutorType.AGENT, now);
            }
        }

        return null;
    }

    public StandJobResultResponseDto complete(Long id, String authorization, StandJobResultRequestDto dto) {
        StandAgentAuthService.AgentPrincipal principal = authService.authenticate(authorization);

        StandJob job = findJob(id);
        ensureOwnership(job, principal);
        return completeInternal(job, dto);
    }

    public StandJobResultResponseDto completeByWorker(StandJob job, StandJobResultRequestDto dto) {
        return completeInternal(job, dto);
    }

    private StandJobResultResponseDto completeInternal(StandJob job, StandJobResultRequestDto dto) {
        ensureRunningOrCancelling(job);
        validateResult(dto);

        if (dto.getMetrics().getFailedRequests() == null) {
            dto.getMetrics().setFailedRequests(
                    Math.max(
                            0,
                            dto.getRun().getNumPrompts()
                                    - dto.getMetrics().getCompletedRequests()
                    )
            );
        }

        BenchmarkTestRequestDto testDto = toBenchmarkTestRequest(job, dto);
        var test = benchmarkTestService.createFromStandJob(testDto);

        try {
            job.setResultJson(objectMapper.writeValueAsString(dto));
        } catch (JacksonException exception) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Не удалось сохранить JSON результата",
                    exception
            );
        }

        if (dto.getTelemetry() != null && dto.getTelemetry().getNetworkRttMs() != null) {
            job.setNetworkRttMs(dto.getTelemetry().getNetworkRttMs());
        }
        job.setStatus(StandJobStatus.DONE);
        job.setFinishedAt(OffsetDateTime.now());
        job.setProgressStage("Готово");
        job.setProgressPct(100);
        job.setTestId(test.id());

        jobRepository.save(job);

        return new StandJobResultResponseDto(test.id());
    }

    public void fail(
            Long id,
            String authorization,
            StandJobFailRequestDto dto) {

        StandAgentAuthService.AgentPrincipal principal = authService.authenticate(authorization);

        StandJob job = findJob(id);
        ensureOwnership(job, principal);
        ensureRunningOrCancelling(job);

        if (job.getStatus() == StandJobStatus.CANCELLING) {
            job.setStatus(StandJobStatus.CANCELLED);
            job.setProgressStage("Отменена");
        } else {
            job.setStatus(StandJobStatus.FAILED);
            job.setProgressStage("Ошибка");
        }
        job.setFinishedAt(OffsetDateTime.now());
        job.setError(dto.getError().trim());
        job.setLog(dto.getLog());

        jobRepository.save(job);
    }

    /** Предельное время выполнения заявки: больше, чем воркер ждёт загрузку модели (ENGINE_START_TIMEOUT_SECONDS). */
    @org.springframework.beans.factory.annotation.Value("${stand.jobs.max-run-minutes:45}")
    private long maxRunMinutes = 45;

    @Transactional
    public void failTimedOutJobs() {
        OffsetDateTime now = OffsetDateTime.now();

        jobRepository.failTimedOutJobs(
                StandJobStatus.RUNNING,
                StandJobStatus.FAILED,
                now.minusMinutes(maxRunMinutes),
                now,
                "таймаут"
        );
    }

    private StandAgentJobResponseDto claimJob(
            StandJob job,
            Stand stand,
            StandExecutorType executor,
            OffsetDateTime now
    ) {
        job.setStand(stand);
        job.setAssignedExecutor(executor);
        if (job.getAssignedAt() == null) {
            job.setAssignedAt(now);
        }
        job.setStatus(StandJobStatus.RUNNING);
        job.setStartedAt(now);
        job.setWorkerHeartbeatAt(now);
        job.setProgressStage("Выполняется агентом");
        job.setProgressPct(15);

        jobRepository.save(job);

        return new StandAgentJobResponseDto(
                job.getId(),
                job.getCreatedAt(),
                job.getStartedAt(),
                toVariantDto(job),
                toLoadDto(job)
        );
    }

    private void ensureOwnership(StandJob job, StandAgentAuthService.AgentPrincipal principal) {
        if (principal.legacy()) {
            return;
        }
        Long callerStandId = principal.stand() != null ? principal.stand().getId() : null;
        Long jobStandId = job.getStand() != null ? job.getStand().getId() : null;
        if (callerStandId == null || !Objects.equals(callerStandId, jobStandId)) {
            throw new ResponseStatusException(
                    HttpStatus.FORBIDDEN,
                    "Заявка выполняется другим стендом"
            );
        }
    }

    private BenchmarkTestRequestDto toBenchmarkTestRequest(
            StandJob job,
            StandJobResultRequestDto dto) {

        var metrics = dto.getMetrics();
        var run = dto.getRun();

        BenchmarkTestRequestDto test = new BenchmarkTestRequestDto();

        test.setModelId(job.getModel().getId());
        test.setGpuId(job.getGpu().getId());
        test.setPlatformId(
                job.getPlatform() == null ? null : job.getPlatform().getId()
        );

        test.setGpuCount(job.getGpuCount());
        test.setTp(job.getTp());

        test.setWeightsPrecision(job.getWeightsPrecision());
        test.setKvPrecision(job.getKvPrecision());
        test.setCpuOffloadGb(job.getCpuOffloadGb());

        test.setRuntime(firstNotBlank(run.getRuntime(), run.getTool(), "vLLM"));
        test.setRuntimeVersion(firstNotBlank(
                run.getRuntimeVersion(),
                run.getToolVersion(),
                "unknown"
        ));

        if (job.getInputTokens() == null) {
            throw badRequest("Невозможно сохранить тест: в заявке отсутствуют inputTokens");
        }

        if (job.getOutputTokens() == null) {
            throw badRequest("Невозможно сохранить тест: в заявке отсутствуют outputTokens");
        }

        if (job.getConcurrency() == null) {
            throw badRequest("Невозможно сохранить тест: в заявке отсутствует concurrency");
        }

        test.setInputTokens(job.getInputTokens());
        test.setOutputTokens(job.getOutputTokens());
        test.setConcurrency(job.getConcurrency());

        test.setRequestRate(job.getRequestRate());

        if (metrics.getCompletedRequests() == null || metrics.getCompletedRequests() <= 0) {
            throw badRequest("Нельзя создать тест: completedRequests должен быть больше 0");
        }

        test.setNumRequests(metrics.getCompletedRequests());
        test.setNumWarmups(run.getNumWarmups());

        test.setTtftP50Ms(metrics.getTtftMs().getP50());
        test.setTtftP90Ms(metrics.getTtftMs().getP90());
        test.setTtftP99Ms(metrics.getTtftMs().getP99());

        test.setTpotP50Ms(metrics.getTpotMs().getP50());
        test.setTpotP90Ms(metrics.getTpotMs().getP90());
        test.setTpotP99Ms(metrics.getTpotMs().getP99());

        if (metrics.getItlMs() != null) {
            test.setItlP50Ms(metrics.getItlMs().getP50());
            test.setItlP90Ms(metrics.getItlMs().getP90());
            test.setItlP99Ms(metrics.getItlMs().getP99() != null ? metrics.getItlMs().getP99() : metrics.getItlP99Ms());
        } else {
            test.setItlP99Ms(metrics.getItlP99Ms());
        }

        if (metrics.getE2eMs() != null) {
            test.setE2eP50Ms(metrics.getE2eMs().getP50());
            test.setE2eP90Ms(metrics.getE2eMs().getP90());
            test.setE2eP99Ms(metrics.getE2eMs().getP99() != null ? metrics.getE2eMs().getP99() : metrics.getE2eP99Ms());
        } else {
            test.setE2eP99Ms(metrics.getE2eP99Ms());
        }

        test.setOutputThroughput(metrics.getOutputThroughput());
        test.setRequestThroughput(metrics.getRequestThroughput());

        if (metrics.getSuccessRate() != null) {
            test.setSuccessRate(metrics.getSuccessRate());
        } else {
            int failed = metrics.getFailedRequests() != null ? metrics.getFailedRequests() : 0;
            int total = metrics.getCompletedRequests() + failed;
            if (total > 0) {
                test.setSuccessRate((metrics.getCompletedRequests() * 100.0) / total);
            }
        }

        if (dto.getTelemetry() != null) {
            test.setPeakVramGb(dto.getTelemetry().getPeakVramGb());
            test.setGpuUtilizationPct(dto.getTelemetry().getGpuUtilizationPct());
            test.setGpuPowerWatts(dto.getTelemetry().getGpuPowerWatts());
            test.setNetworkRttMs(dto.getTelemetry().getNetworkRttMs());
        } else if (job.getNetworkRttMs() != null) {
            test.setNetworkRttMs(job.getNetworkRttMs());
        }

        String executionMode = dto.getExecutionMode() != null && !dto.getExecutionMode().isBlank()
                ? dto.getExecutionMode().trim()
                : (job.getAssignedExecutor() != null ? job.getAssignedExecutor().name() : null);
        test.setExecutionMode(executionMode);

        test.setSourceType(resolveSourceTypeForStand(job.getStand()));
        test.setSourceUrl("stand://jobs/" + job.getId());
        test.setMeasuredAt(run.getFinishedAt());

        test.setRawJson(dto.getRaw());

        if (job.getStand() != null && job.getStand().getName() != null && !job.getStand().getName().isBlank()) {
            test.setComment("Стенд: " + job.getStand().getName().trim());
        } else {
            test.setComment(null);
        }

        if (job.getClusterPlan() != null) {
            var plan = job.getClusterPlan();
            test.setPipelineStages(plan.nodes().size());
            test.setComment("Кластер " + plan.name() + " · TP " + job.getTp() + " · PP " + plan.nodes().size()
                    + " · узлы " + plan.ids() + " · " + plan.bandwidthGbps() + " Гбит/с · " + plan.latencyUs() + " мкс");
        }
        return test;
    }

    private TestSourceType resolveSourceTypeForStand(Stand stand) {
        if (stand == null || stand.isSimulator() || stand.getVerificationLevel() == StandVerificationLevel.SIMULATOR) {
            return TestSourceType.SIMULATOR;
        }
        if (stand.getVerificationLevel() == StandVerificationLevel.UNVERIFIED_API) {
            return TestSourceType.UNVERIFIED_API;
        }
        return TestSourceType.OUR_SERVICE;
    }

    private void validateResult(StandJobResultRequestDto dto) {
        if (dto.getMetrics().getTtftMs().getP50()
                > dto.getMetrics().getTtftMs().getP90()
                || dto.getMetrics().getTtftMs().getP90()
                > dto.getMetrics().getTtftMs().getP99()) {
            throw badRequest("TTFT должен удовлетворять условию p50 <= p90 <= p99");
        }

        if (dto.getMetrics().getTpotMs().getP50()
                > dto.getMetrics().getTpotMs().getP90()
                || dto.getMetrics().getTpotMs().getP90()
                > dto.getMetrics().getTpotMs().getP99()) {
            throw badRequest("TPOT должен удовлетворять условию p50 <= p90 <= p99");
        }

        if (dto.getRun().getFinishedAt().isBefore(dto.getRun().getStartedAt())) {
            throw badRequest("finishedAt не может быть раньше startedAt");
        }
    }

    private void ensureRunningOrCancelling(StandJob job) {
        if (job.getStatus() != StandJobStatus.RUNNING && job.getStatus() != StandJobStatus.CANCELLING) {
            throw new ResponseStatusException(
                    HttpStatus.CONFLICT,
                    "Заявка не находится в статусе RUNNING"
            );
        }

        if (job.getStartedAt() != null
                && job.getStartedAt().isBefore(OffsetDateTime.now().minusMinutes(15))) {
            job.setStatus(StandJobStatus.FAILED);
            job.setFinishedAt(OffsetDateTime.now());
            job.setError("таймаут");
            jobRepository.save(job);

            throw new ResponseStatusException(
                    HttpStatus.CONFLICT,
                    "Время выполнения заявки истекло"
            );
        }
    }

    private String buildSnapshotJson(StandJob job) {
        Map<String, Object> snapshot = new LinkedHashMap<>();
        snapshot.put("trigger", job.getCalculation() != null ? "CALCULATION" : "MANUAL_STAND");
        snapshot.put("calculationId", job.getCalculation() != null ? job.getCalculation().getId() : null);
        snapshot.put("targetStandId", job.getTargetStand() != null ? job.getTargetStand().getId() : null);
        snapshot.put("modelId", job.getModel().getId());
        snapshot.put("modelName", job.getModel().getName());
        snapshot.put("modelHfId", job.getModel().getHfId());
        snapshot.put("gpuId", job.getGpu().getId());
        snapshot.put("gpuName", job.getGpu().getName());
        snapshot.put("gpuCount", job.getGpuCount());
        snapshot.put("tp", job.getTp());
        if (job.getClusterPlan() != null) snapshot.put("pp", job.getClusterPlan().nodes().size());
        snapshot.put("weightsPrecision", job.getWeightsPrecision());
        snapshot.put("kvPrecision", job.getKvPrecision());
        if (job.getCpuOffloadGb() != null) snapshot.put("cpuOffloadGb", job.getCpuOffloadGb());
        snapshot.put("inputTokens", job.getInputTokens());
        snapshot.put("outputTokens", job.getOutputTokens());
        snapshot.put("concurrency", job.getConcurrency());
        snapshot.put("requestRate", job.getRequestRate());
        try {
            return objectMapper.writeValueAsString(snapshot);
        } catch (JacksonException e) {
            return null;
        }
    }

    private StandJob findJob(Long id) {
        return jobRepository.findById(id)
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.NOT_FOUND,
                        "Заявка стенда с ID " + id + " не найдена"
                ));
    }

    private StandJobResponseDto toResponse(StandJob job) {
        return toResponse(job, Map.of());
    }

    private StandJobResponseDto toResponse(
            StandJob job,
            Map<Long, TestSourceType> sourceTypesByTestId
    ) {
        return new StandJobResponseDto(
                job.getId(),
                job.getCalculation() == null ? null : job.getCalculation().getId(),
                job.getStatus(),
                job.getAssignedExecutor(),
                job.getProgressStage(),
                job.getProgressPct(),
                job.getRoutingReason(),
                job.getNetworkRttMs(),
                job.getCreatedAt(),
                job.getAssignedAt(),
                job.getStartedAt(),
                job.getFinishedAt(),
                job.getError(),
                job.getTestId(),
                toStandRef(job.getStand()),
                toStandRef(job.getTargetStand()),
                resolveSourceType(job, sourceTypesByTestId),
                toVariantDto(job),
                toLoadDto(job),
                visiblePlan(job)
        );
    }

    private com.example.backend.dto.ClusterPlan visiblePlan(StandJob job) {
        var plan = job.getClusterPlan();
        if (plan == null) return null;
        var auth = org.springframework.security.core.context.SecurityContextHolder.getContext().getAuthentication();
        if (auth != null && auth.getAuthorities().stream().anyMatch(a -> "ROLE_ADMIN".equals(a.getAuthority()))) {
            return plan;
        }
        var members = plan.nodes().stream()
                .map(node -> new com.example.backend.dto.ClusterPlan.Node(node.standId(), "")).toList();
        return new com.example.backend.dto.ClusterPlan(plan.name(), members, plan.bandwidthGbps(), plan.latencyUs());
    }

    public StandJobResponseDto.VariantDto toVariantDto(StandJob job) {
        return new StandJobResponseDto.VariantDto(
                new StandJobResponseDto.ModelDto(
                        job.getModel().getId(),
                        job.getModel().getName(),
                        job.getModel().getHfId()
                ),
                new StandJobResponseDto.GpuDto(
                        job.getGpu().getId(),
                        job.getGpu().getName()
                ),
                job.getGpuCount(),
                job.getPlatform() == null
                        ? null
                        : new StandJobResponseDto.PlatformDto(
                                job.getPlatform().getId(),
                                job.getPlatform().getName()
                        ),
                job.getTp(),
                job.getWeightsPrecision(),
                job.getKvPrecision(),
                job.getCpuOffloadGb()
        );
    }

    public StandJobResponseDto.LoadDto toLoadDto(StandJob job) {
        return new StandJobResponseDto.LoadDto(
                job.getInputTokens(),
                job.getOutputTokens(),
                job.getConcurrency(),
                job.getRequestRate(),
                job.getProfile(),
                job.getContextTokens(),
                job.getSessionsPerCopy(),
                job.getTotalSessions(),
                job.getTargetTtftSeconds(),
                job.getTargetTpotMs(),
                job.getTargetRps(),
                job.getRpsReservePercent()
        );
    }

    private StandJobResponseDto.StandRefDto toStandRef(Stand stand) {
        if (stand == null) {
            return null;
        }
        return new StandJobResponseDto.StandRefDto(stand.getId(), stand.getName());
    }

    private Map<Long, TestSourceType> loadSourceTypesForDeletedStands(List<StandJob> jobs) {
        List<Long> testIds = jobs.stream()
                .filter(job -> job.getStand() == null && job.getTestId() != null)
                .map(StandJob::getTestId)
                .distinct()
                .toList();
        if (testIds.isEmpty()) {
            return Map.of();
        }
        Map<Long, TestSourceType> sourceTypes = new HashMap<>();
        Iterable<BenchmarkTest> tests = benchmarkTestRepository.findAllById(testIds);
        if (tests != null) {
            for (BenchmarkTest test : tests) {
                if (test.getId() != null && test.getSourceType() != null) {
                    sourceTypes.put(test.getId(), test.getSourceType());
                }
            }
        }
        return sourceTypes;
    }

    private TestSourceType resolveSourceType(
            StandJob job,
            Map<Long, TestSourceType> sourceTypesByTestId
    ) {
        if (job.getStand() != null) {
            return resolveSourceTypeForStand(job.getStand());
        }
        if (job.getTestId() != null) {
            return sourceTypesByTestId.getOrDefault(job.getTestId(), TestSourceType.SIMULATOR);
        }
        return null;
    }

    private Map<Long, Long> loadActiveCounts() {
        Map<Long, Long> counts = new HashMap<>();
        List<Object[]> rows = jobRepository.countGroupedByStandAndStatuses(StandService.ACTIVE_JOB_STATUSES);
        if (rows == null || rows.isEmpty()) {
            rows = jobRepository.countGroupedByStandAndStatus(StandJobStatus.RUNNING);
        }
        if (rows == null) {
            return counts;
        }
        for (Object[] row : rows) {
            if (row != null && row.length >= 2 && row[0] != null && row[1] != null) {
                counts.put(((Number) row[0]).longValue(), ((Number) row[1]).longValue());
            }
        }
        return counts;
    }

    private String firstNotBlank(String first, String second, String fallback) {
        if (first != null && !first.isBlank()) {
            return first.trim();
        }

        if (second != null && !second.isBlank()) {
            return second.trim();
        }

        return fallback;
    }

    private ResponseStatusException badRequest(String message) {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, message);
    }
}
