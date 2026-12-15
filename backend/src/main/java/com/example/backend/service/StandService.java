package com.example.backend.service;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.regex.Pattern;
import java.util.stream.Collectors;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import com.example.backend.dto.StandCreatedResponseDto;
import com.example.backend.dto.StandEngineImageRequestDto;
import com.example.backend.dto.StandEngineImageResponseDto;
import com.example.backend.dto.StandHeartbeatRequestDto;
import com.example.backend.dto.StandHeartbeatResponseDto;
import com.example.backend.dto.StandRegistryRequestDto;
import com.example.backend.dto.StandRegistryResponseDto;
import com.example.backend.dto.StandRequestDto;
import com.example.backend.dto.StandResponseDto;
import com.example.backend.dto.StandTaskResponseDto;
import com.example.backend.dto.StandTokenResponseDto;
import com.example.backend.dto.StandTrustHostKeyRequestDto;
import com.example.backend.entity.AiModel;
import com.example.backend.entity.Gpu;
import com.example.backend.entity.ServerPlatform;
import com.example.backend.entity.Stand;
import com.example.backend.entity.StandChannelStatus;
import com.example.backend.entity.StandEngineImage;
import com.example.backend.entity.StandEngineImageKind;
import com.example.backend.entity.StandExecutorType;
import com.example.backend.entity.StandJob;
import com.example.backend.entity.StandJobStatus;
import com.example.backend.entity.StandOnboardingMode;
import com.example.backend.entity.StandRegistry;
import com.example.backend.entity.StandSshAuthType;
import com.example.backend.entity.StandStatus;
import com.example.backend.entity.StandTask;
import com.example.backend.entity.StandTaskStatus;
import com.example.backend.entity.StandTaskType;
import com.example.backend.entity.StandVerificationLevel;
import com.example.backend.repository.AiModelRepository;
import com.example.backend.repository.GpuRepository;
import com.example.backend.repository.ServerPlatformRepository;
import com.example.backend.repository.StandEngineImageRepository;
import com.example.backend.repository.StandJobRepository;
import com.example.backend.repository.StandRegistryRepository;
import com.example.backend.repository.StandRepository;
import com.example.backend.repository.StandTaskRepository;

import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;

@Service
@Transactional
public class StandService {

    public static final long INVENTORY_FRESH_SECONDS = 15L;

    @org.springframework.beans.factory.annotation.Value("${stand.health.enabled:true}")
    private boolean healthEnabled = true;

    public static final long ONLINE_THRESHOLD_SECONDS = 30L;
    public static final Set<StandJobStatus> ACTIVE_JOB_STATUSES = Set.of(
            StandJobStatus.ASSIGNED,
            StandJobStatus.RUNNING,
            StandJobStatus.CANCELLING
    );
    private static final Pattern SAFE_REMOTE_DIR_PATTERN =
            Pattern.compile("^(?:\\$HOME|~)?/[A-Za-z0-9._/-]+$");
    private static final Pattern SAFE_CONTAINER_NAME_PATTERN =
            Pattern.compile("^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$");

    private final StandRepository standRepository;
    private final StandRegistryRepository registryRepository;
    private final StandEngineImageRepository imageRepository;
    private final StandJobRepository jobRepository;
    private final StandTaskRepository taskRepository;
    private final GpuRepository gpuRepository;
    private final ServerPlatformRepository platformRepository;
    private final AiModelRepository modelRepository;
    private final StandAgentAuthService authService;
    private final SecretCryptoService cryptoService;
    private final SsrfGuard ssrfGuard;
    private final ObjectMapper objectMapper;

    /** Необязательно: в юнит-тестах сервис собирают без него – тогда sshKeyId не поддерживается. */
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    @org.springframework.context.annotation.Lazy
    private ProfileService profileService;

    @Autowired
    public StandService(
            StandRepository standRepository,
            StandRegistryRepository registryRepository,
            StandEngineImageRepository imageRepository,
            StandJobRepository jobRepository,
            StandTaskRepository taskRepository,
            GpuRepository gpuRepository,
            ServerPlatformRepository platformRepository,
            AiModelRepository modelRepository,
            StandAgentAuthService authService,
            SecretCryptoService cryptoService,
            SsrfGuard ssrfGuard,
            ObjectMapper objectMapper
    ) {
        this.standRepository = standRepository;
        this.registryRepository = registryRepository;
        this.imageRepository = imageRepository;
        this.jobRepository = jobRepository;
        this.taskRepository = taskRepository;
        this.gpuRepository = gpuRepository;
        this.platformRepository = platformRepository;
        this.modelRepository = modelRepository;
        this.authService = authService;
        this.cryptoService = cryptoService != null ? cryptoService : new SecretCryptoService("");
        this.ssrfGuard = ssrfGuard != null
                ? ssrfGuard
                : new SsrfGuard("sim-llama-8b.stand,sim-qwen3-30b.stand,llm-sim,ssh-mock-stand");
        this.objectMapper = objectMapper != null ? objectMapper : JsonMapper.builder().build();
    }

    /**
     * Конструктор для обратной совместимости существующих unit-тестов.
     */
    public StandService(
            StandRepository standRepository,
            StandRegistryRepository registryRepository,
            StandEngineImageRepository imageRepository,
            StandJobRepository jobRepository,
            GpuRepository gpuRepository,
            ServerPlatformRepository platformRepository,
            AiModelRepository modelRepository,
            StandAgentAuthService authService
    ) {
        this(
                standRepository,
                registryRepository,
                imageRepository,
                jobRepository,
                null,
                gpuRepository,
                platformRepository,
                modelRepository,
                authService,
                new SecretCryptoService(""),
                new SsrfGuard("sim-llama-8b.stand,sim-qwen3-30b.stand,llm-sim,ssh-mock-stand"),
                JsonMapper.builder().build()
        );
    }

    public boolean isAgentOnline(Stand stand, OffsetDateTime now) {
        if (!stand.isAgentEnabled()) {
            return false;
        }
        OffsetDateTime lastSeenAt = stand.getLastSeenAt();
        if (lastSeenAt == null) {
            return false;
        }
        OffsetDateTime effectiveNow = now != null ? now : OffsetDateTime.now();
        return lastSeenAt.isAfter(effectiveNow.minusSeconds(ONLINE_THRESHOLD_SECONDS));
    }

    public List<StandExecutorType> availableExecutors(Stand stand, OffsetDateTime now) {
        List<StandExecutorType> executors = new ArrayList<>();
        if (isAgentOnline(stand, now)) {
            executors.add(StandExecutorType.AGENT);
        }
        if (stand.isApiEnabled() && stand.getApiStatus() == StandChannelStatus.READY) {
            executors.add(StandExecutorType.HTTP_API);
        }
        if (stand.isSshEnabled() && stand.getSshStatus() == StandChannelStatus.READY) {
            executors.add(StandExecutorType.SSH);
        }
        return executors;
    }

    public StandStatus computeStatus(Stand stand, OffsetDateTime now) {
        if (!availableExecutors(stand, now).isEmpty()) {
            return StandStatus.ONLINE;
        }

        boolean hasAnyEnabledChannel = stand.isAgentEnabled() || stand.isSshEnabled() || stand.isApiEnabled();
        if (!hasAnyEnabledChannel) {
            return StandStatus.CONNECTING;
        }

        boolean agentEverSeen = stand.isAgentEnabled() && stand.getLastSeenAt() != null;
        boolean sshFailed = stand.isSshEnabled() && stand.getSshStatus() == StandChannelStatus.ERROR;
        boolean apiFailed = stand.isApiEnabled() && stand.getApiStatus() == StandChannelStatus.ERROR;

        if (agentEverSeen || sshFailed || apiFailed) {
            return StandStatus.OFFLINE;
        }
        return StandStatus.CONNECTING;
    }

    @Transactional(readOnly = true)
    public List<StandResponseDto> getAll() {
        List<Stand> stands = standRepository.findAllByOrderByCreatedAtDescIdDesc();
        Map<Long, Long> activeCounts = loadActiveJobCounts();
        Map<Long, Long> doneCounts = toCountMap(
                jobRepository.countGroupedByStandAndStatus(StandJobStatus.DONE)
        );

        OffsetDateTime now = OffsetDateTime.now();
        return stands.stream()
                .map(stand -> toResponse(
                        stand,
                        now,
                        activeCounts.getOrDefault(stand.getId(), 0L),
                        doneCounts.getOrDefault(stand.getId(), 0L)
                ))
                .toList();
    }

    @Transactional(readOnly = true)
    public StandResponseDto getById(Long id) {
        Stand stand = findStandWithDetails(id);
        long active = countActiveJobsForStand(id);
        long done = jobRepository.countByStandIdAndStatus(id, StandJobStatus.DONE);
        return toResponse(stand, OffsetDateTime.now(), active, done);
    }

    public StandCreatedResponseDto create(StandRequestDto dto) {
        String name = dto.getName().trim();
        if (standRepository.existsByNameIgnoreCase(name)) {
            throw conflict("Стенд с названием '" + name + "' уже существует");
        }

        Stand stand = new Stand();
        applyStandFields(stand, dto, true);

        String plaintextToken = null;
        if (stand.isAgentEnabled()) {
            plaintextToken = StandTokenUtil.generateToken();
            stand.setTokenHash(StandTokenUtil.sha256Hex(plaintextToken));
            stand.setTokenPrefix(StandTokenUtil.prefix(plaintextToken));
        } else {
            stand.setTokenHash(null);
            stand.setTokenPrefix(null);
        }
        stand.setCreatedAt(OffsetDateTime.now());
        stand.setLastSeenAt(null);

        Stand saved = standRepository.save(stand);
        StandResponseDto response = toResponse(saved, OffsetDateTime.now(), 0L, 0L);
        return StandCreatedResponseDto.from(response, plaintextToken);
    }

    public StandResponseDto update(Long id, StandRequestDto dto) {
        Stand stand = findStandWithDetails(id);
        requireAdminIfNotDraft(stand);
        String name = dto.getName().trim();

        if (standRepository.existsByNameIgnoreCaseAndIdNot(name, id)) {
            throw conflict("Стенд с названием '" + name + "' уже существует");
        }

        applyStandFields(stand, dto, false);
        if (stand.isAgentEnabled() && (stand.getTokenHash() == null || stand.getTokenHash().isBlank())) {
            String newToken = StandTokenUtil.generateToken();
            stand.setTokenHash(StandTokenUtil.sha256Hex(newToken));
            stand.setTokenPrefix(StandTokenUtil.prefix(newToken));
        }

        Stand saved = standRepository.save(stand);

        long active = countActiveJobsForStand(id);
        long done = jobRepository.countByStandIdAndStatus(id, StandJobStatus.DONE);
        return toResponse(saved, OffsetDateTime.now(), active, done);
    }

    public StandResponseDto setAccepting(Long id, boolean accepting) {
        Stand stand = findStandWithDetails(id);
        stand.setAcceptingJobs(accepting);
        Stand saved = standRepository.save(stand);

        long active = countActiveJobsForStand(id);
        long done = jobRepository.countByStandIdAndStatus(id, StandJobStatus.DONE);
        return toResponse(saved, OffsetDateTime.now(), active, done);
    }

    public StandTokenResponseDto rotateToken(Long id) {
        Stand stand = findStandWithDetails(id);
        String newToken = StandTokenUtil.generateToken();
        stand.setAgentEnabled(true);
        stand.setTokenHash(StandTokenUtil.sha256Hex(newToken));
        stand.setTokenPrefix(StandTokenUtil.prefix(newToken));
        Stand saved = standRepository.save(stand);

        return new StandTokenResponseDto(
                saved.getId(),
                saved.getTokenPrefix(),
                newToken
        );
    }

    public StandResponseDto trustHostKey(Long id, StandTrustHostKeyRequestDto dto) {
        Stand stand = findStandWithDetails(id);
        requireAdminIfNotDraft(stand);
        stand.setSshKnownHostKey(dto.getKnownHostKey().trim());
        if (dto.getFingerprint() != null && !dto.getFingerprint().isBlank()) {
            stand.setSshHostFingerprint(dto.getFingerprint().trim());
        }
        Stand saved = standRepository.save(stand);
        return toResponse(saved, OffsetDateTime.now(), countActiveJobsForStand(id),
                jobRepository.countByStandIdAndStatus(id, StandJobStatus.DONE));
    }

    public StandResponseDto checkApiConnection(Long id) {
        Stand stand = findStandWithDetails(id);
        if (!stand.isApiEnabled()) {
            throw badRequest("Для стенда не включён Inference API");
        }
        if (stand.isApiViaSshTunnel()) {
            throw badRequest("API доступен через SSH-туннель – используйте проверку через Benchmark Worker");
        }
        String baseUrl = ssrfGuard.validateApiUrl(stand.getApiUrl());
        String apiKey = cryptoService.decrypt(stand.getApiKeyEnc());

        HttpClient client = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(5))
                .followRedirects(HttpClient.Redirect.NEVER)
                .build();

        OffsetDateTime now = OffsetDateTime.now();
        try {
            HttpRequest.Builder reqBuilder = HttpRequest.newBuilder()
                    .uri(URI.create(baseUrl + "/v1/models"))
                    .timeout(Duration.ofSeconds(5))
                    .GET();
            if (apiKey != null && !apiKey.isBlank()) {
                reqBuilder.header("Authorization", "Bearer " + apiKey);
            }
            HttpResponse<String> response = client.send(reqBuilder.build(), HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() < 200 || response.statusCode() >= 300) {
                throw new IOException("HTTP " + response.statusCode() + " от " + baseUrl + "/v1/models");
            }

            List<String> discovered = parseOpenAiModels(response.body());
            stand.setApiDiscoveredModels(writeJson(discovered));
            stand.setApiStatus(StandChannelStatus.READY);
            stand.setApiCheckedAt(now);
            stand.setApiLastError(null);
            syncModelsByHfIds(stand, discovered);
        } catch (Exception ex) {
            if (ex instanceof InterruptedException) {
                Thread.currentThread().interrupt();
            }
            stand.setApiStatus(StandChannelStatus.ERROR);
            stand.setApiCheckedAt(now);
            stand.setApiLastError(trimError(ex.getMessage()));
        }

        Stand saved = standRepository.save(stand);
        return toResponse(saved, now, countActiveJobsForStand(id),
                jobRepository.countByStandIdAndStatus(id, StandJobStatus.DONE));
    }

    /** Стенд для фоновой проверки связи: id, канал и когда проверяли в последний раз. */
    public record HealthCandidate(
            Long id, boolean api, boolean ssh, OffsetDateTime checkedAt, boolean busy, boolean cleanupRequired) {
    }

    /**
     * Стенд надо очистить после сбоя теста (мог остаться процесс бенчмарка или движка).
     * Ставим флаг и сразу задачу очистки воркеру; у стенда без SSH чистить нечего — флаг не ставим,
     * иначе он навсегда перестанет получать заявки.
     */
    public void requireCleanup(Stand stand) {
        if (stand == null || !stand.isSshEnabled()) {
            return;
        }
        stand.setCleanupRequired(true);
        standRepository.save(stand);
        enqueueCleanupIfMissing(stand);
    }

    /** Задача очистки, если открытой ещё нет. Возвращает true, если поставили новую. */
    public boolean enqueueCleanupIfMissing(Stand stand) {
        if (taskRepository == null || stand == null || !stand.isSshEnabled()) {
            return false;
        }
        if (taskRepository.existsByStandIdAndTaskTypeAndStatusIn(
                stand.getId(), StandTaskType.CLEANUP_BENCH, List.of(StandTaskStatus.PENDING, StandTaskStatus.RUNNING))) {
            return false;
        }
        StandTask task = new StandTask();
        task.setStand(stand);
        task.setTaskType(StandTaskType.CLEANUP_BENCH);
        task.setStatus(StandTaskStatus.PENDING);
        task.setCreatedAt(OffsetDateTime.now());
        taskRepository.save(task);
        return true;
    }

    /** Повторная очистка из фоновой проверки — если прошлая не удалась (стенд был недоступен). */
    /** «Проверить снова»: сразу ставим задачу восстановления, не дожидаясь фоновой проверки. */
    public StandResponseDto retryRecovery(Long id) {
        Stand stand = findStandWithDetails(id);
        if (!stand.isCleanupRequired()) {
            throw badRequest("Стенд не ждёт восстановления");
        }
        if (!stand.isSshEnabled()) {
            return releaseRecovery(id);
        }
        enqueueCleanupIfMissing(stand);
        return getById(id);
    }

    /** «Снять блокировку»: человек сам убедился, что стенд готов. */
    public StandResponseDto releaseRecovery(Long id) {
        Stand stand = findStandWithDetails(id);
        stand.setCleanupRequired(false);
        stand.setCleanupError(null);
        standRepository.save(stand);
        return getById(id);
    }

    public boolean retryCleanup(Long standId) {
        Stand stand = findStandWithDetails(standId);
        if (!stand.isCleanupRequired()) {
            return false;
        }
        if (!stand.isSshEnabled()) {
            stand.setCleanupRequired(false);
            standRepository.save(stand);
            return false;
        }
        return enqueueCleanupIfMissing(stand);
    }

    /**
     * Стенды, которые пора проверить в фоне. Занятые заявкой пропускаем — раз тест идёт, связь есть,
     * а лишний SSH-вход только мешает. SSH без закреплённого ключа сервера не трогаем: его подтверждает человек.
     */
    @Transactional(readOnly = true)
    public List<HealthCandidate> findHealthCandidates() {
        List<HealthCandidate> result = new ArrayList<>();
        // Активные заявки — одним запросом на все стенды, а не по запросу на стенд каждые 15 секунд
        Map<Long, Long> activeCounts = loadActiveJobCounts();
        for (Stand stand : standRepository.findAll()) {
            boolean api = stand.isApiEnabled() && !stand.isApiViaSshTunnel();
            boolean ssh = stand.isSshEnabled()
                    && stand.getSshKnownHostKey() != null
                    && !stand.getSshKnownHostKey().isBlank();
            if (!api && !ssh) {
                continue;
            }
            boolean busy = activeCounts.getOrDefault(stand.getId(), 0L) > 0;
            OffsetDateTime checkedAt = api ? stand.getApiCheckedAt() : stand.getSshCheckedAt();
            result.add(new HealthCandidate(stand.getId(), api, ssh, checkedAt, busy, stand.isCleanupRequired()));
        }
        return result;
    }

    // Порог фиксирован относительно поступления заявки. Пока она ждёт, очередной тик
    // не порождает новые проверки каждые 15 секунд.
    public boolean needsInventory(Stand stand, StandJob job, OffsetDateTime now) {
        if (!healthEnabled || stand.isSimulator() || job.getCreatedAt() == null
                || job.getCreatedAt().plusSeconds(30).isBefore(now)) {
            return false;
        }
        OffsetDateTime cutoff = job.getCreatedAt().minusSeconds(INVENTORY_FRESH_SECONDS);
        return sshDue(stand, cutoff) || apiDue(stand, cutoff);
    }

    /** Повторная проверка перед отказом адресной заявке из-за старого списка моделей. */
    public void recheckEngine(Stand stand) {
        OffsetDateTime cutoff = OffsetDateTime.now().minusSeconds(INVENTORY_FRESH_SECONDS);
        if (healthEnabled && stand.getApiCheckedAt() != null && apiDue(stand, cutoff)) {
            refreshInventory(stand.getId(), cutoff);
        }
    }

    private boolean sshDue(Stand stand, OffsetDateTime cutoff) {
        return stand.isSshEnabled() && stand.getSshKnownHostKey() != null
                && !stand.getSshKnownHostKey().isBlank()
                && (stand.getSshCheckedAt() == null || stand.getSshCheckedAt().isBefore(cutoff));
    }

    private boolean apiDue(Stand stand, OffsetDateTime cutoff) {
        return stand.isApiEnabled() && !stand.isApiViaSshTunnel()
                && (stand.getApiCheckedAt() == null || stand.getApiCheckedAt().isBefore(cutoff));
    }

    /** Отдельная транзакция фонового потока. SKIP LOCKED защищает от дублирования между репликами. */
    public void refreshInventory(Long standId, OffsetDateTime cutoff) {
        Stand stand = standRepository.lockById(standId).orElse(null);
        if (stand == null || stand.isDraft() || !stand.isAcceptingJobs() || stand.isCleanupRequired()
                || stand.isGpuBusy(OffsetDateTime.now()) || countActiveJobsForStand(standId) > 0) {
            return;
        }
        if (sshDue(stand, cutoff)) {
            enqueueBackgroundSshCheck(standId);
        }
        if (apiDue(stand, cutoff)) {
            checkApiConnection(standId);
        }
    }

    /** Фоновая SSH-проверка: ставит задачу воркеру, не переводя стенд в «проверяется», и не дублирует открытую. */
    public boolean enqueueBackgroundSshCheck(Long standId) {
        if (taskRepository == null) {
            return false;
        }
        if (standRepository.lockById(standId).isEmpty()
                || taskRepository.existsByStandIdAndTaskTypeAndStatusIn(
                standId, StandTaskType.INSPECT_SSH, List.of(StandTaskStatus.PENDING, StandTaskStatus.RUNNING))) {
            return false;
        }
        Stand stand = findStandWithDetails(standId);
        StandTask task = new StandTask();
        task.setStand(stand);
        task.setTaskType(StandTaskType.INSPECT_SSH);
        task.setStatus(StandTaskStatus.PENDING);
        task.setPayloadJson(writeJson(Map.of("background", true)));
        task.setCreatedAt(OffsetDateTime.now());
        taskRepository.save(task);
        return true;
    }

    public StandTaskResponseDto enqueueStandTask(Long standId, StandTaskType taskType, Map<String, Object> payload) {
        if (taskRepository == null) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Очередь задач воркера недоступна");
        }
        Stand stand = findStandWithDetails(standId);
        if (taskType != StandTaskType.INSPECT_SSH
                || (payload != null && Boolean.TRUE.equals(payload.get("trustHostKey")))) {
            requireAdminIfNotDraft(stand);
        }
        if ((taskType == StandTaskType.INSPECT_SSH
                || taskType == StandTaskType.PROVISION_SSH
                || taskType == StandTaskType.CHECK_TUNNEL_API
                || taskType == StandTaskType.CLEANUP_BENCH
                || taskType == StandTaskType.CHECK_IMAGE
                || taskType == StandTaskType.DELETE_MODEL)
                && !stand.isSshEnabled()) {
            throw badRequest("Для стенда не настроен SSH-доступ");
        }
        if (taskType == StandTaskType.CHECK_IMAGE) {
            if (stand.getSshKnownHostKey() == null || stand.getSshKnownHostKey().isBlank()) {
                throw badRequest("Сначала проверьте подключение и подтвердите ключ сервера");
            }
            Object ref = payload != null ? payload.get("imageRef") : null;
            if (!(ref instanceof String text) || text.isBlank()) {
                throw badRequest("Укажите образ");
            }
            try {
                ImageRef.parse(text);
            } catch (IllegalArgumentException e) {
                throw badRequest(e.getMessage());
            }
        }
        if (taskType == StandTaskType.DELETE_MODEL) {
            validateModelDeletion(stand, payload);
        }
        if (taskType == StandTaskType.INSPECT_SSH) {
            stand.setSshStatus(StandChannelStatus.CHECKING);
            standRepository.save(stand);
        } else if (taskType == StandTaskType.CHECK_TUNNEL_API) {
            stand.setApiStatus(StandChannelStatus.CHECKING);
            standRepository.save(stand);
        }

        StandTask task = new StandTask();
        task.setStand(stand);
        task.setTaskType(taskType);
        task.setStatus(StandTaskStatus.PENDING);
        task.setPayloadJson(payload == null ? null : writeJson(payload));
        task.setCreatedAt(OffsetDateTime.now());
        return toTaskResponse(taskRepository.save(task));
    }

    @Transactional(readOnly = true)
    public StandTaskResponseDto getTask(Long taskId) {
        if (taskRepository == null) {
            throw notFound("Задача с ID " + taskId + " не найдена");
        }
        StandTask task = taskRepository.findById(taskId)
                .orElseThrow(() -> notFound("Задача с ID " + taskId + " не найдена"));
        return toTaskResponse(task);
    }

    @Transactional(readOnly = true)
    public List<StandTaskResponseDto> getTasksForStand(Long standId) {
        if (taskRepository == null) {
            return List.of();
        }
        findStandWithDetails(standId);
        return taskRepository.findTop10ByStandIdOrderByCreatedAtDescIdDesc(standId).stream()
                .map(this::toTaskResponse)
                .toList();
    }

    public void delete(Long id) {
        Stand stand = standRepository.findById(id)
                .orElseThrow(() -> notFound("Стенд с ID " + id + " не найден"));
        requireAdminIfNotDraft(stand);

        if (countActiveJobsForStand(id) > 0) {
            throw conflict("Нельзя удалить стенд: на нём выполняются заявки");
        }

        // Заявки, поставленные именно на этот стенд, иначе остались бы в очереди без исполнителя
        OffsetDateTime now = OffsetDateTime.now();
        List<StandJob> orphaned = jobRepository.findByStatusIn(List.of(StandJobStatus.QUEUED)).stream()
                .filter(job -> (job.getTargetStand() != null && Objects.equals(job.getTargetStand().getId(), id))
                        || (job.getClusterPlan() != null && job.getClusterPlan().ids().contains(id)))
                .toList();
        for (StandJob job : orphaned) {
            job.setStatus(StandJobStatus.CANCELLED);
            job.setFinishedAt(now);
            job.setError("Стенд «" + stand.getName() + "» удалён");
            job.setProgressStage("Отменена");
        }
        jobRepository.saveAll(orphaned);

        try {
            standRepository.delete(stand);
            standRepository.flush();
        } catch (DataIntegrityViolationException exception) {
            throw conflict("Нельзя удалить стенд: он связан с существующими записями");
        }
    }

    public StandHeartbeatResponseDto heartbeat(
            String authorization,
            StandHeartbeatRequestDto dto
    ) {
        StandAgentAuthService.AgentPrincipal principal = authService.authenticate(authorization);
        if (principal.legacy() || principal.stand() == null) {
            return new StandHeartbeatResponseDto(null, StandStatus.ONLINE.name(), true, 0, List.of());
        }

        Stand stand = principal.stand();
        OffsetDateTime now = OffsetDateTime.now();
        stand.setLastSeenAt(now);
        stand.setAgentEnabled(true);

        int syncedModelsCount = 0;
        if (dto != null) {
            if (dto.getRuntime() != null && !dto.getRuntime().isBlank()) {
                stand.setRuntime(dto.getRuntime().trim());
            }
            if (dto.getRuntimeVersion() != null && !dto.getRuntimeVersion().isBlank()) {
                stand.setRuntimeVersion(dto.getRuntimeVersion().trim());
            }
            if (dto.getAgentVersion() != null && !dto.getAgentVersion().isBlank()) {
                stand.setAgentVersion(dto.getAgentVersion().trim());
            }

            if (Boolean.TRUE.equals(dto.getSyncModels()) && dto.getModelHfIds() != null) {
                syncedModelsCount = syncModelsByHfIds(stand, dto.getModelHfIds());
            }

            // Если агент сообщает, что он свободен (activeJobId == null) и SSH не требует очистки,
            // снимаем флаг cleanupRequired — агент подтвердил завершение старого прогона.
            if (dto.getActiveJobId() == null && stand.isCleanupRequired() && !stand.isSshEnabled()) {
                stand.setCleanupRequired(false);
            }
        }

        // Обновляем heartbeat активных агентских заявок и собираем список заявок на отмену
        List<Long> cancelJobIds = new ArrayList<>();
        List<StandJob> activeJobs = jobRepository.findByStandIdAndStatusIn(stand.getId(), ACTIVE_JOB_STATUSES);
        if (activeJobs != null) {
            for (StandJob job : activeJobs) {
                if (job.getAssignedExecutor() == null || job.getAssignedExecutor() == StandExecutorType.AGENT) {
                    job.setWorkerHeartbeatAt(now);
                    jobRepository.save(job);
                    if (job.getStatus() == StandJobStatus.CANCELLING) {
                        cancelJobIds.add(job.getId());
                    }
                }
            }
        }

        Stand saved = standRepository.save(stand);
        return new StandHeartbeatResponseDto(
                saved.getId(),
                StandStatus.ONLINE.name(),
                saved.isAcceptingJobs(),
                syncedModelsCount,
                cancelJobIds
        );
    }

    /** Registry, из которого стенд будет качать образ, – по домену ссылки; null, если такого нет. */
    @Transactional(readOnly = true)
    public StandRegistry findRegistryForImage(String imageRef) {
        if (imageRef == null || imageRef.isBlank()) {
            return null;
        }
        ImageRef ref;
        try {
            ref = ImageRef.parse(imageRef);
        } catch (IllegalArgumentException e) {
            return null;
        }
        return registryRepository.findFirstByDomainIgnoreCase(ref.domain())
                .or(() -> ImageRef.isDockerHub(ref.domain())
                        ? registryRepository.findAllByOrderByCreatedAtAscIdAsc().stream()
                                .filter(item -> ImageRef.isDockerHub(item.getDomain()))
                                .findFirst()
                        : java.util.Optional.empty())
                .orElse(null);
    }

    @Transactional(readOnly = true)
    public List<StandRegistryResponseDto> getRegistries() {
        return registryRepository.findAllByOrderByCreatedAtAscIdAsc().stream()
                .map(this::toRegistryResponse)
                .toList();
    }

    public StandRegistryResponseDto createRegistry(StandRegistryRequestDto dto) {
        String name = dto.getName().trim();
        String domain = dto.getDomain().trim();

        if (registryRepository.existsByDomainIgnoreCase(domain)) {
            throw conflict("Registry с доменом '" + domain + "' уже существует");
        }

        StandRegistry registry = new StandRegistry();
        registry.setName(name);
        registry.setDomain(domain);
        registry.setUsername(trimToNull(dto.getUsername()));
        registry.setPassword(
                dto.getPassword() == null || dto.getPassword().isBlank()
                        ? null
                        : cryptoService.encrypt(dto.getPassword())
        );
        registry.setCreatedAt(OffsetDateTime.now());

        return toRegistryResponse(registryRepository.save(registry));
    }

    public StandRegistryResponseDto updateRegistry(Long id, StandRegistryRequestDto dto) {
        StandRegistry registry = registryRepository.findById(id)
                .orElseThrow(() -> notFound("Registry с ID " + id + " не найден"));
        String domain = dto.getDomain().trim();
        if (registryRepository.existsByDomainIgnoreCaseAndIdNot(domain, id)) {
            throw conflict("Registry с доменом '" + domain + "' уже существует");
        }
        registry.setName(dto.getName().trim());
        registry.setDomain(domain);
        registry.setUsername(trimToNull(dto.getUsername()));
        // Пустой пароль – оставить сохранённый; без логина пароль не нужен
        if (registry.getUsername() == null) {
            registry.setPassword(null);
        } else if (dto.getPassword() != null && !dto.getPassword().isBlank()) {
            registry.setPassword(cryptoService.encrypt(dto.getPassword()));
        }
        return toRegistryResponse(registryRepository.save(registry));
    }

    /** Удаляет Registry вместе с его образами; стенды с этими образами сохраняют ссылку строкой. */
    public void deleteRegistry(Long id) {
        StandRegistry registry = registryRepository.findById(id)
                .orElseThrow(() -> notFound("Registry с ID " + id + " не найден"));
        List<StandEngineImage> images = imageRepository.findAllByRegistryId(id);
        detachImagesFromStands(images);
        imageRepository.deleteAll(images);
        imageRepository.flush();
        registryRepository.delete(registry);
    }

    @Transactional(readOnly = true)
    public List<StandEngineImageResponseDto> getImages() {
        return imageRepository.findAllByOrderByCreatedAtDescIdDesc().stream()
                .map(this::toImageResponse)
                .toList();
    }

    public StandEngineImageResponseDto createImage(StandEngineImageRequestDto dto) {
        return saveImage(new StandEngineImage(), dto);
    }

    public StandEngineImageResponseDto updateImage(Long id, StandEngineImageRequestDto dto) {
        StandEngineImage image = imageRepository.findById(id)
                .orElseThrow(() -> notFound("Образ движка с ID " + id + " не найден"));
        return saveImage(image, dto);
    }

    private StandEngineImageResponseDto saveImage(StandEngineImage image, StandEngineImageRequestDto dto) {
        StandRegistry registry = registryRepository.findById(dto.getRegistryId())
                .orElseThrow(() -> badRequest("Registry с ID " + dto.getRegistryId() + " не найден"));

        String name = dto.getName().trim();
        String tag = (dto.getTag() == null || dto.getTag().isBlank())
                ? "latest"
                : dto.getTag().trim();
        try {
            ImageRef.parse(registry.getDomain() + "/" + name + ":" + tag);
        } catch (IllegalArgumentException e) {
            throw badRequest(e.getMessage());
        }

        boolean duplicate = image.getId() == null
                ? imageRepository.existsByRegistryIdAndNameIgnoreCaseAndTagIgnoreCase(registry.getId(), name, tag)
                : imageRepository.existsByRegistryIdAndNameIgnoreCaseAndTagIgnoreCaseAndIdNot(
                        registry.getId(), name, tag, image.getId());
        if (duplicate) {
            throw conflict("Образ '" + name + ":" + tag + "' уже есть в этом Registry");
        }

        image.setRegistry(registry);
        image.setName(name);
        image.setTag(tag);
        image.setKind(dto.getKind() != null ? dto.getKind() : StandEngineImageKind.GPU);
        image.setArch(trimToNull(dto.getArch()));
        image.setSummary(trimToNull(dto.getSummary()));
        if (image.getCreatedAt() == null) {
            image.setCreatedAt(OffsetDateTime.now());
        }

        return toImageResponse(imageRepository.save(image));
    }

    /** Удаляет образ; стенды, где он выбран, сохраняют ссылку строкой и продолжают работать. */
    public void deleteImage(Long id) {
        StandEngineImage image = imageRepository.findById(id)
                .orElseThrow(() -> notFound("Образ движка с ID " + id + " не найден"));
        detachImagesFromStands(List.of(image));
        imageRepository.delete(image);
    }

    private void detachImagesFromStands(List<StandEngineImage> images) {
        if (images.isEmpty()) {
            return;
        }
        Map<Long, String> refs = new HashMap<>();
        images.forEach(image -> refs.put(image.getId(), image.getFullImage()));
        List<Stand> stands = standRepository.findAllByEngineImageIdIn(refs.keySet());
        for (Stand stand : stands) {
            if (stand.getEngineImageRef() == null || stand.getEngineImageRef().isBlank()) {
                stand.setEngineImageRef(refs.get(stand.getEngineImage().getId()));
            }
            stand.setEngineImage(null);
        }
        standRepository.saveAll(stands);
        standRepository.flush();
    }

    /** Нормализует семейства: обрезка, нижний регистр, без дублей; null — если пусто. */
    public static String joinModelFamilies(List<String> families) {
        String joined = families.stream()
                .filter(Objects::nonNull)
                .map(family -> family.trim().toLowerCase(java.util.Locale.ROOT))
                .filter(family -> !family.isEmpty() && !family.contains(","))
                .distinct()
                .collect(java.util.stream.Collectors.joining(","));
        if (joined.length() > 1000) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Слишком много семейств моделей");
        }
        return joined.isEmpty() ? null : joined;
    }

    public static List<String> parseModelFamilies(String raw) {
        if (raw == null || raw.isBlank()) {
            return List.of();
        }
        return java.util.Arrays.stream(raw.split(","))
                .map(String::trim)
                .filter(family -> !family.isEmpty())
                .toList();
    }

    /** Модель подходит, если её HF ID или название содержит семейство (без учёта регистра, «-», «_», пробелов). */
    public static boolean matchesModelFamily(Stand stand, AiModel model) {
        if (stand == null || model == null) {
            return false;
        }
        List<String> families = parseModelFamilies(stand.getModelFamilies());
        if (families.isEmpty()) {
            return false;
        }
        String haystack = normalizeFamilyKey((model.getHfId() == null ? "" : model.getHfId()) + " " + model.getName());
        return families.stream().map(StandService::normalizeFamilyKey).anyMatch(haystack::contains);
    }

    private static String normalizeFamilyKey(String value) {
        return value == null ? "" : value.toLowerCase(java.util.Locale.ROOT).replaceAll("[\\s_\\-.]+", "");
    }

    public List<String> parseDiscoveredModels(Stand stand) {
        if (stand == null || stand.getApiDiscoveredModels() == null || stand.getApiDiscoveredModels().isBlank()) {
            return List.of();
        }
        try {
            JsonNode node = objectMapper.readTree(stand.getApiDiscoveredModels());
            if (!node.isArray()) {
                return List.of();
            }
            List<String> out = new ArrayList<>();
            for (JsonNode item : node) {
                if (item.isTextual() && !item.asText().isBlank()) {
                    out.add(item.asText());
                }
            }
            return out;
        } catch (JacksonException e) {
            return List.of();
        }
    }

    public int syncModelsByHfIds(Stand stand, List<String> hfIds) {
        if (hfIds == null) {
            return 0;
        }
        Set<AiModel> synced = new LinkedHashSet<>();
        for (String hfId : hfIds) {
            if (hfId != null && !hfId.isBlank()) {
                List<AiModel> matched = modelRepository.findAllByHfIdIgnoreCase(hfId.trim());
                if (matched != null) {
                    synced.addAll(matched);
                }
            }
        }
        stand.getModels().clear();
        stand.getModels().addAll(synced);
        return synced.size();
    }

    public StandTaskResponseDto toTaskResponse(StandTask task) {
        JsonNode resultNode = null;
        if (task.getResultJson() != null && !task.getResultJson().isBlank()) {
            try {
                resultNode = objectMapper.readTree(task.getResultJson());
            } catch (JacksonException ignored) {
                resultNode = null;
            }
        }
        return new StandTaskResponseDto(
                task.getId(),
                task.getStand().getId(),
                task.getTaskType(),
                task.getStatus(),
                task.getWorkerId(),
                resultNode,
                task.getLogsText(),
                task.getError(),
                task.getCreatedAt(),
                task.getStartedAt(),
                task.getFinishedAt()
        );
    }

    private void applyStandFields(Stand stand, StandRequestDto dto, boolean creating) {
        boolean simulator = dto.isSimulator();
        int resolvedGpuCount = dto.getGpuCount() != null
                ? dto.getGpuCount()
                : (simulator ? 0 : 1);

        boolean draft = dto.getDraft() != null ? dto.getDraft() : (!creating && stand.isDraft());
        if (!simulator) {
            // Черновик можно сохранить до выбора GPU – проверим при завершении настройки
            if (dto.getGpuId() == null && !draft) {
                throw badRequest("Для реального GPU-стенда необходимо указать GPU");
            }
            if (resolvedGpuCount < 1) {
                throw badRequest("Количество GPU должно быть не меньше 1");
            }
        } else if (resolvedGpuCount < 0) {
            throw badRequest("Количество GPU не может быть отрицательным");
        }

        Gpu gpu = dto.getGpuId() == null
                ? null
                : gpuRepository.findById(dto.getGpuId())
                        .orElseThrow(() -> badRequest("GPU с ID " + dto.getGpuId() + " не найден"));

        ServerPlatform platform = dto.getPlatformId() == null
                ? null
                : platformRepository.findById(dto.getPlatformId())
                        .orElseThrow(() -> badRequest("Платформа с ID " + dto.getPlatformId() + " не найдена"));

        StandEngineImage engineImage = dto.getEngineImageId() == null
                ? null
                : imageRepository.findById(dto.getEngineImageId())
                        .orElseThrow(() -> badRequest("Образ движка с ID " + dto.getEngineImageId() + " не найден"));

        if (dto.getMaxConcurrentJobs() != null && dto.getMaxConcurrentJobs() < 1) {
            throw badRequest("Лимит параллельных заявок должен быть не меньше 1");
        }

        StandOnboardingMode mode = dto.getOnboardingMode() != null
                ? dto.getOnboardingMode()
                : (creating ? StandOnboardingMode.MANUAL : stand.getOnboardingMode());

        boolean sshEnabled = dto.getSshEnabled() != null
                ? dto.getSshEnabled()
                : (creating ? (mode == StandOnboardingMode.SSH_HOST || mode == StandOnboardingMode.SSH_CONTAINER) : stand.isSshEnabled());

        boolean apiEnabled = dto.getApiEnabled() != null
                ? dto.getApiEnabled()
                : (creating ? (mode == StandOnboardingMode.INFERENCE_API) : stand.isApiEnabled());

        boolean agentEnabled = dto.getAgentEnabled() != null
                ? dto.getAgentEnabled()
                : (creating ? (mode == StandOnboardingMode.MANUAL) : stand.isAgentEnabled());

        StandVerificationLevel verificationLevel;
        if (simulator) {
            verificationLevel = StandVerificationLevel.SIMULATOR;
        } else if (dto.getVerificationLevel() != null) {
            verificationLevel = dto.getVerificationLevel();
        } else if (mode == StandOnboardingMode.INFERENCE_API && !sshEnabled && !agentEnabled) {
            verificationLevel = StandVerificationLevel.UNVERIFIED_API;
        } else if (creating) {
            verificationLevel = StandVerificationLevel.VERIFIED_GPU;
        } else {
            verificationLevel = stand.getVerificationLevel();
        }

        stand.setName(dto.getName().trim());
        stand.setHost(dto.getHost().trim());
        stand.setSimulator(simulator);
        stand.setOnboardingMode(mode);
        stand.setVerificationLevel(verificationLevel);
        stand.setGpu(gpu);
        stand.setGpuCount(resolvedGpuCount);
        stand.setPlatform(platform);
        stand.setHardwareDescription(trimToNull(dto.getHardwareDescription()));
        stand.setEngineImage(engineImage);
        stand.setEngineImageRef(trimToNull(dto.getEngineImageRef()));
        if (dto.getRuntime() != null) {
            stand.setRuntime(trimToNull(dto.getRuntime()));
        }
        if (dto.getRuntimeVersion() != null) {
            stand.setRuntimeVersion(trimToNull(dto.getRuntimeVersion()));
        }
        stand.setSupportsAllModels(dto.isSupportsAllModels());
        if (dto.getModelFamilies() != null) {
            stand.setModelFamilies(joinModelFamilies(dto.getModelFamilies()));
        }
        stand.setComment(trimToNull(dto.getComment()));

        stand.setAgentEnabled(agentEnabled);
        applySshFields(stand, dto, sshEnabled, mode, creating);
        applyApiFields(stand, dto, apiEnabled, creating);

        if (dto.getDraft() != null) {
            stand.setDraft(dto.getDraft());
        } else if (creating) {
            stand.setDraft(false);
        }

        if (dto.getAcceptingJobs() != null) {
            stand.setAcceptingJobs(dto.getAcceptingJobs());
        } else if (creating) {
            stand.setAcceptingJobs(true);
        }

        if (dto.getMaxConcurrentJobs() != null) {
            stand.setMaxConcurrentJobs(dto.getMaxConcurrentJobs());
        } else if (creating) {
            stand.setMaxConcurrentJobs(1);
        }

        if (dto.getModelIds() != null) {
            Set<AiModel> resolvedModels = resolveModels(dto.getModelIds());
            stand.getModels().clear();
            stand.getModels().addAll(resolvedModels);
        } else if (creating) {
            stand.getModels().clear();
        }
    }

    private void applySshFields(
            Stand stand,
            StandRequestDto dto,
            boolean sshEnabled,
            StandOnboardingMode mode,
            boolean creating
    ) {
        stand.setSshEnabled(sshEnabled);
        if (!sshEnabled) {
            if (dto.getSshEnabled() != null) {
                stand.setSshStatus(StandChannelStatus.UNCONFIGURED);
                stand.setSshLastError(null);
            }
            return;
        }

        String rawSshHost = trimToNull(dto.getSshHost()) != null
                ? dto.getSshHost()
                : (trimToNull(stand.getSshHost()) != null ? stand.getSshHost() : dto.getHost());
        String validatedHost = ssrfGuard.validateSshHost(rawSshHost);
        String rawUser = trimToNull(dto.getSshUser()) != null
                ? dto.getSshUser()
                : (trimToNull(stand.getSshUser()) != null ? stand.getSshUser() : "root");
        String validatedUser = ssrfGuard.validateSshUser(rawUser);

        boolean hostChanged = !Objects.equals(stand.getSshHost(), validatedHost)
                || !Objects.equals(stand.getSshPort(), dto.getSshPort() != null ? dto.getSshPort() : stand.getSshPort());

        stand.setSshHost(validatedHost);
        stand.setSshPort(dto.getSshPort() != null ? dto.getSshPort() : (stand.getSshPort() != null ? stand.getSshPort() : 22));
        stand.setSshUser(validatedUser);
        stand.setSshAuthType(dto.getSshAuthType() != null
                ? dto.getSshAuthType()
                : (stand.getSshAuthType() != null ? stand.getSshAuthType() : StandSshAuthType.KEY));

        if (dto.getSshKeyId() != null) {
            String key = profileService == null ? null : com.example.backend.security.CurrentUser.username()
                    .flatMap(username -> profileService.ownSshKey(username, dto.getSshKeyId()))
                    .orElse(null);
            if (key == null) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Сохранённый SSH-ключ не найден");
            }
            stand.setSshAuthType(StandSshAuthType.KEY);
            stand.setSshSecretEnc(cryptoService.encrypt(key));
        } else if (dto.getSshSecret() != null && !dto.getSshSecret().isBlank()) {
            stand.setSshSecretEnc(cryptoService.encrypt(dto.getSshSecret()));
        }
        if (dto.getSshKnownHostKey() != null && !dto.getSshKnownHostKey().isBlank()) {
            stand.setSshKnownHostKey(dto.getSshKnownHostKey().trim());
        } else if (hostChanged && !creating) {
            stand.setSshKnownHostKey(null);
            stand.setSshHostFingerprint(null);
            stand.setSshStatus(StandChannelStatus.UNCONFIGURED);
        }

        if (dto.getSshIsContainer() != null) {
            stand.setSshIsContainer(dto.getSshIsContainer());
        } else if (creating) {
            stand.setSshIsContainer(mode == StandOnboardingMode.SSH_CONTAINER);
        }
        if (dto.getSshAutoManage() != null) {
            stand.setSshAutoManage(dto.getSshAutoManage());
        }
        if (dto.getSshInstallAgent() != null) {
            stand.setSshInstallAgent(dto.getSshInstallAgent());
        }
        if (dto.getSshWorkDir() != null) {
            stand.setSshWorkDir(validateRemoteDir(dto.getSshWorkDir()));
        }
        if (dto.getSshHfCacheDir() != null) {
            stand.setSshHfCacheDir(validateRemoteDir(dto.getSshHfCacheDir()));
        }
        if (dto.getSshEngineContainer() != null) {
            stand.setSshEngineContainer(validateContainerName(dto.getSshEngineContainer()));
        }
        if (dto.getSshEnginePort() != null) {
            stand.setSshEnginePort(dto.getSshEnginePort());
        } else if (stand.getSshEnginePort() == null) {
            stand.setSshEnginePort(8000);
        }
    }

    private void applyApiFields(Stand stand, StandRequestDto dto, boolean apiEnabled, boolean creating) {
        stand.setApiEnabled(apiEnabled);
        if (!apiEnabled) {
            if (dto.getApiEnabled() != null) {
                stand.setApiStatus(StandChannelStatus.UNCONFIGURED);
                stand.setApiLastError(null);
            }
            return;
        }

        boolean viaTunnel = dto.getApiViaSshTunnel() != null
                ? dto.getApiViaSshTunnel()
                : stand.isApiViaSshTunnel();
        stand.setApiViaSshTunnel(viaTunnel);
        if (dto.getApiRemotePort() != null) {
            stand.setApiRemotePort(dto.getApiRemotePort());
        } else if (stand.getApiRemotePort() == null) {
            stand.setApiRemotePort(8000);
        }

        if (viaTunnel) {
            if (!stand.isSshEnabled()) {
                throw badRequest("Для доступа к Inference API через SSH-туннель необходимо включить SSH");
            }
            stand.setApiUrl(trimToNull(dto.getApiUrl()));
        } else {
            String rawApiUrl = trimToNull(dto.getApiUrl()) != null ? dto.getApiUrl() : stand.getApiUrl();
            String validatedUrl = ssrfGuard.validateApiUrl(rawApiUrl);
            if (!Objects.equals(stand.getApiUrl(), validatedUrl) && !creating) {
                stand.setApiStatus(StandChannelStatus.UNCONFIGURED);
            }
            stand.setApiUrl(validatedUrl);
        }

        if (dto.getApiKey() != null && !dto.getApiKey().isBlank()) {
            stand.setApiKeyEnc(cryptoService.encrypt(dto.getApiKey().trim()));
        }
    }

    private List<String> parseOpenAiModels(String body) {
        if (body == null || body.isBlank()) {
            return List.of();
        }
        try {
            JsonNode root = objectMapper.readTree(body);
            JsonNode data = root.get("data");
            if (data == null || !data.isArray()) {
                return List.of();
            }
            List<String> models = new ArrayList<>();
            for (JsonNode item : data) {
                JsonNode idNode = item.get("id");
                if (idNode != null && idNode.isTextual() && !idNode.asText().isBlank()) {
                    models.add(idNode.asText().trim());
                }
            }
            return models;
        } catch (JacksonException e) {
            return List.of();
        }
    }

    private String writeJson(Object value) {
        try {
            return objectMapper.writeValueAsString(value);
        } catch (JacksonException e) {
            throw badRequest("Не удалось сериализовать JSON");
        }
    }

    private Set<AiModel> resolveModels(List<Long> modelIds) {
        if (modelIds.isEmpty()) {
            return Set.of();
        }
        if (modelIds.stream().anyMatch(Objects::isNull)) {
            throw badRequest("Список моделей не должен содержать пустые значения");
        }

        Set<Long> uniqueIds = new LinkedHashSet<>(modelIds);
        List<AiModel> found = modelRepository.findAllById(uniqueIds);
        if (found.size() != uniqueIds.size()) {
            Set<Long> foundIds = found.stream()
                    .map(AiModel::getId)
                    .collect(Collectors.toSet());
            uniqueIds.removeAll(foundIds);
            throw badRequest("Модели с ID " + uniqueIds + " не найдены");
        }
        return new LinkedHashSet<>(found);
    }

    private Stand findStandWithDetails(Long id) {
        return standRepository.findWithDetailsById(id)
                .orElseThrow(() -> notFound("Стенд с ID " + id + " не найден"));
    }

    private long countActiveJobsForStand(Long standId) {
        long active = jobRepository.countByStandIdAndStatusIn(standId, ACTIVE_JOB_STATUSES);
        if (active == 0L) {
            active = jobRepository.countByStandIdAndStatus(standId, StandJobStatus.RUNNING);
        }
        return active;
    }

    private Map<Long, Long> loadActiveJobCounts() {
        List<Object[]> rows = jobRepository.countGroupedByStandAndStatuses(ACTIVE_JOB_STATUSES);
        if (rows == null || rows.isEmpty()) {
            rows = jobRepository.countGroupedByStandAndStatus(StandJobStatus.RUNNING);
        }
        return toCountMap(rows);
    }

    private StandResponseDto toResponse(
            Stand stand,
            OffsetDateTime now,
            long runningJobsCount,
            long completedJobsCount
    ) {
        StandResponseDto.GpuDto gpuDto = stand.getGpu() == null
                ? null
                : new StandResponseDto.GpuDto(stand.getGpu().getId(), stand.getGpu().getName());

        StandResponseDto.PlatformDto platformDto = stand.getPlatform() == null
                ? null
                : new StandResponseDto.PlatformDto(stand.getPlatform().getId(), stand.getPlatform().getName());

        StandEngineImageResponseDto imageDto = stand.getEngineImage() == null
                ? null
                : toImageResponse(stand.getEngineImage());

        List<StandResponseDto.ModelDto> modelDtos = stand.getModels().stream()
                .sorted(Comparator
                        .comparing(AiModel::getName, Comparator.nullsLast(String.CASE_INSENSITIVE_ORDER))
                        .thenComparing(AiModel::getId, Comparator.nullsLast(Comparator.naturalOrder())))
                .map(model -> new StandResponseDto.ModelDto(
                        model.getId(),
                        model.getName(),
                        model.getHfId()
                ))
                .toList();

        List<StandExecutorType> executors = availableExecutors(stand, now);

        StandResponseDto.SshConfigDto sshDto = new StandResponseDto.SshConfigDto(
                stand.isSshEnabled(),
                stand.getSshHost(),
                stand.getSshPort(),
                stand.getSshUser(),
                stand.getSshAuthType(),
                stand.getSshSecretEnc() != null && !stand.getSshSecretEnc().isBlank(),
                stand.getSshKnownHostKey() != null && !stand.getSshKnownHostKey().isBlank(),
                stand.getSshHostFingerprint(),
                stand.isSshIsContainer(),
                stand.isSshHasDocker(),
                stand.isSshAutoManage(),
                stand.isSshInstallAgent(),
                stand.getSshWorkDir(),
                stand.getSshHfCacheDir(),
                stand.getSshEngineContainer(),
                stand.getSshEnginePort(),
                stand.getSshStatus(),
                stand.getSshCheckedAt(),
                stand.getSshLastError(),
                stand.getSshRamTotalGb(),
                stand.getSshRamAvailableGb()
        );

        StandResponseDto.ApiConfigDto apiDto = new StandResponseDto.ApiConfigDto(
                stand.isApiEnabled(),
                stand.getApiUrl(),
                stand.getApiKeyEnc() != null && !stand.getApiKeyEnc().isBlank(),
                stand.isApiViaSshTunnel(),
                stand.getApiRemotePort(),
                parseDiscoveredModels(stand),
                stand.getApiStatus(),
                stand.getApiCheckedAt(),
                stand.getApiLastError()
        );

        return new StandResponseDto(
                stand.getId(),
                stand.getName(),
                stand.getHost(),
                computeStatus(stand, now),
                stand.isSimulator(),
                stand.getOnboardingMode(),
                stand.getVerificationLevel(),
                stand.isAcceptingJobs(),
                stand.getMaxConcurrentJobs(),
                stand.isSupportsAllModels(),
                parseModelFamilies(stand.getModelFamilies()),
                !executors.isEmpty() && stand.isAcceptingJobs() && !stand.isCleanupRequired() && !stand.isDraft(),
                stand.isCleanupRequired(),
                executors,
                gpuDto,
                stand.getGpuCount(),
                platformDto,
                stand.getHardwareDescription(),
                imageDto,
                stand.getEngineImageRef(),
                stand.getRuntime(),
                stand.getRuntimeVersion(),
                stand.getAgentVersion(),
                stand.isAgentEnabled(),
                modelDtos,
                stand.getTokenPrefix(),
                stand.getLastSeenAt(),
                sshDto,
                apiDto,
                runningJobsCount,
                completedJobsCount,
                stand.getComment(),
                stand.getCreatedAt(),
                stand.isDraft(),
                stand.isCleanupRequired() ? stand.getCleanupError() : null,
                stand.isGpuBusy(now) ? stand.getGpuBusyReason() : null,
                imageOnStand(stand),
                storage(stand)
        );
    }

    /** org/name с Hugging Face: из него воркер собирает имя папки models--org--name, путь не принимаем. */
    private static final java.util.regex.Pattern HF_ID = java.util.regex.Pattern.compile("^[A-Za-z0-9][\\w.-]*/[\\w.-]+$");

    /**
     * Удалять можно только на стенде, которым управляет сервис, и не во время теста: идущий тест
     * может читать эти веса. Модель должна быть в последнем отчёте о диске – удаляем то, что видели.
     */
    private void validateModelDeletion(Stand stand, Map<String, Object> payload) {
        if (!stand.isSshAutoManage()) {
            throw badRequest("Стендом управляет владелец: удалять модели с него сервис не может");
        }
        Object raw = payload != null ? payload.get("hfId") : null;
        String hfId = raw instanceof String text ? text.trim() : "";
        if (!HF_ID.matcher(hfId).matches() || hfId.contains("..")) {
            throw badRequest("Укажите модель в виде org/name");
        }
        StandResponseDto.StorageDto storage = storage(stand);
        if (storage == null || storage.models().stream().noneMatch(model -> model.hfId().equals(hfId))) {
            throw badRequest("Модели " + hfId + " нет среди скачанных на стенде – обновите сведения о диске");
        }
        if (jobRepository != null && jobRepository.countByStandIdAndStatusIn(stand.getId(),
                List.of(StandJobStatus.RUNNING)) > 0) {
            throw new ResponseStatusException(HttpStatus.CONFLICT,
                    "На стенде идёт тест – удалить модель можно после него");
        }
    }

    /** Диск стенда из последнего отчёта воркера; битый или пустой JSON – как будто отчёта нет. */
    StandResponseDto.StorageDto storage(Stand stand) {
        if (stand.getStorageJson() == null || stand.getStorageJson().isBlank()) {
            return null;
        }
        try {
            JsonNode node = objectMapper.readTree(stand.getStorageJson());
            List<StandResponseDto.CachedModelDto> models = new ArrayList<>();
            for (JsonNode model : node.path("models")) {
                String hfId = model.path("hfId").asText("");
                if (hfId.isBlank()) {
                    continue;
                }
                models.add(new StandResponseDto.CachedModelDto(
                        hfId,
                        model.hasNonNull("sizeGb") ? model.get("sizeGb").asDouble() : null,
                        model.path("complete").asBoolean(true)
                ));
            }
            return new StandResponseDto.StorageDto(
                    node.hasNonNull("freeGb") ? node.get("freeGb").asDouble() : null,
                    node.hasNonNull("path") ? node.get("path").asText() : null,
                    models,
                    stand.getStorageCheckedAt()
            );
        } catch (JacksonException e) {
            return null;
        }
    }

    /** Результат проверки образа со стенда – только если он про образ, выбранный сейчас. */
    private StandResponseDto.ImageOnStandDto imageOnStand(Stand stand) {
        String current = trimToNull(stand.getEngineImageRef());
        if (current == null && stand.getEngineImage() != null) {
            current = stand.getEngineImage().getFullImage();
        }
        if (current == null || stand.getImageCheckStatus() == null
                || !current.equals(stand.getImageCheckRef())) {
            return null;
        }
        return new StandResponseDto.ImageOnStandDto(
                stand.getImageCheckRef(),
                stand.getImageCheckStatus(),
                stand.getImageCheckMessage(),
                stand.getImageCheckAt()
        );
    }

    private StandRegistryResponseDto toRegistryResponse(StandRegistry registry) {
        boolean hasPassword = registry.getPassword() != null && !registry.getPassword().isBlank();
        return new StandRegistryResponseDto(
                registry.getId(),
                registry.getName(),
                registry.getDomain(),
                registry.getUsername(),
                hasPassword,
                registry.getCreatedAt()
        );
    }

    private StandEngineImageResponseDto toImageResponse(StandEngineImage image) {
        StandRegistry registry = image.getRegistry();
        return new StandEngineImageResponseDto(
                image.getId(),
                registry != null ? registry.getId() : null,
                registry != null ? registry.getName() : null,
                registry != null ? registry.getDomain() : null,
                image.getName(),
                image.getTag(),
                image.getFullImage(),
                image.getKind(),
                image.getArch(),
                image.getSummary(),
                image.getCreatedAt()
        );
    }

    private Map<Long, Long> toCountMap(List<Object[]> rows) {
        Map<Long, Long> counts = new HashMap<>();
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

    private String trimToNull(String value) {
        if (value == null) {
            return null;
        }
        String trimmed = value.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }

    private String trimError(String message) {
        if (message == null || message.isBlank()) {
            return "Не удалось подключиться к API";
        }
        return message.length() > 500 ? message.substring(0, 500) : message;
    }

    private void requireAdminIfNotDraft(Stand stand) {
        Authentication auth = SecurityContextHolder.getContext().getAuthentication();
        if (auth == null) {
            return;
        }
        boolean isAdmin = auth.getAuthorities().stream()
                .anyMatch(authority -> "ROLE_ADMIN".equals(authority.getAuthority()));
        if (!isAdmin && !stand.isDraft()) {
            throw new ResponseStatusException(
                    HttpStatus.FORBIDDEN,
                    "Управлять подключённым стендом может только администратор"
            );
        }
    }

    private String validateRemoteDir(String raw) {
        String trimmed = trimToNull(raw);
        if (trimmed == null) {
            return null;
        }
        if (trimmed.length() > 255
                || !SAFE_REMOTE_DIR_PATTERN.matcher(trimmed).matches()
                || Arrays.asList(trimmed.split("/")).contains("..")) {
            throw badRequest(
                    "Некорректный путь на стенде: используйте абсолютный путь или $HOME/... без двоеточий и '..'"
            );
        }
        return trimmed;
    }

    private String validateContainerName(String raw) {
        String trimmed = trimToNull(raw);
        if (trimmed == null) {
            return null;
        }
        if (!SAFE_CONTAINER_NAME_PATTERN.matcher(trimmed).matches()) {
            throw badRequest("Некорректное имя Docker-контейнера движка");
        }
        return trimmed;
    }

    private ResponseStatusException badRequest(String message) {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, message);
    }

    private ResponseStatusException notFound(String message) {
        return new ResponseStatusException(HttpStatus.NOT_FOUND, message);
    }

    private ResponseStatusException conflict(String message) {
        return new ResponseStatusException(HttpStatus.CONFLICT, message);
    }
}
