package com.example.backend.service;

import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Objects;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import com.example.backend.dto.StandJobResultRequestDto;
import com.example.backend.dto.StandJobResultResponseDto;
import com.example.backend.dto.WorkerJobAssignmentDto;
import com.example.backend.dto.WorkerJobFailRequestDto;
import com.example.backend.dto.WorkerJobProgressRequestDto;
import com.example.backend.dto.WorkerJobProgressResponseDto;
import com.example.backend.dto.WorkerTaskAssignmentDto;
import com.example.backend.dto.WorkerTaskResultRequestDto;
import com.example.backend.entity.Stand;
import com.example.backend.entity.StandChannelStatus;
import com.example.backend.entity.StandJob;
import com.example.backend.entity.StandJobStatus;
import com.example.backend.entity.StandRegistry;
import com.example.backend.entity.StandTask;
import com.example.backend.entity.StandTaskStatus;
import com.example.backend.entity.StandTaskType;
import com.example.backend.entity.StandVerificationLevel;
import com.example.backend.repository.StandJobRepository;
import com.example.backend.repository.StandRepository;
import com.example.backend.repository.StandTaskRepository;

import lombok.RequiredArgsConstructor;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

@Service
@RequiredArgsConstructor
@Transactional
public class StandWorkerService {

    /** На сколько откладываем стенд, если карта занята чужой задачей. */
    private static final java.time.Duration GPU_BUSY_BACKOFF = java.time.Duration.ofMinutes(5);

    private final StandJobRepository jobRepository;
    private final StandRepository standRepository;
    private final StandTaskRepository taskRepository;
    private final StandService standService;
    private final StandJobService standJobService;
    private final StandJobScheduler scheduler;
    private final SecretCryptoService cryptoService;
    private final ObjectMapper objectMapper;

    public WorkerJobAssignmentDto claimNextJob(String workerId, boolean clusterCapable) {
        scheduler.schedulePendingJobs();
        var lockedOpt = jobRepository.lockNextAssignedForWorker(clusterCapable);
        if (lockedOpt.isEmpty()) {
            return null;
        }

        StandJob job = lockedOpt.get();
        OffsetDateTime now = OffsetDateTime.now();
        job.setStatus(StandJobStatus.RUNNING);
        job.setStartedAt(now);
        job.setWorkerId(workerId);
        job.setWorkerHeartbeatAt(now);
        job.setProgressStage("Захвачена воркером (" + job.getAssignedExecutor() + ")");
        job.setProgressPct(10);
        jobRepository.save(job);

        Stand stand = standRepository.findWithDetailsById(job.getStand().getId())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Стенд заявки не найден"));

        return new WorkerJobAssignmentDto(
                job.getId(),
                job.getCreatedAt(),
                job.getStartedAt(),
                job.getAssignedExecutor(),
                job.getBenchTool(),
                standJobService.toVariantDto(job),
                standJobService.toLoadDto(job),
                toTargetDto(stand),
                authorHfToken(job),
                job.getClusterPlan(),
                job.getClusterPlan() == null ? java.util.List.of() : job.getClusterPlan().ids().stream()
                        .map(id -> standRepository.findWithDetailsById(id).orElseThrow())
                        .map(this::toTargetDto).toList()
        );
    }

    /** Личный токен автора важнее общего; не расшифровался (сменили ключ) – молча берём общий. */
    private String authorHfToken(StandJob job) {
        if (job.getAuthor() == null || job.getAuthor().getHfTokenEnc() == null) return null;
        try {
            return cryptoService.decrypt(job.getAuthor().getHfTokenEnc());
        } catch (RuntimeException e) {
            return null;
        }
    }

    public WorkerJobProgressResponseDto reportProgress(Long jobId, WorkerJobProgressRequestDto dto) {
        StandJob job = findJob(jobId);
        ensureWorkerOwned(job, dto.getWorkerId());

        if (job.getStatus() != StandJobStatus.RUNNING && job.getStatus() != StandJobStatus.CANCELLING) {
            return new WorkerJobProgressResponseDto(job.getId(), job.getStatus().name(), true);
        }

        job.setWorkerHeartbeatAt(OffsetDateTime.now());
        if (dto.getStage() != null && !dto.getStage().isBlank()) {
            job.setProgressStage(dto.getStage().trim());
        }
        if (dto.getProgressPct() != null) {
            job.setProgressPct(dto.getProgressPct());
        }
        if (dto.getNetworkRttMs() != null) {
            job.setNetworkRttMs(dto.getNetworkRttMs());
        }
        if (dto.getLogLine() != null && !dto.getLogLine().isBlank()) {
            String existing = job.getLog() == null ? "" : job.getLog();
            String combined = existing.isEmpty() ? dto.getLogLine() : existing + "\n" + dto.getLogLine();
            if (combined.length() > 10_000) {
                combined = combined.substring(combined.length() - 10_000);
            }
            job.setLog(combined);
        }
        jobRepository.save(job);

        return new WorkerJobProgressResponseDto(
                job.getId(),
                job.getStatus().name(),
                job.getStatus() == StandJobStatus.CANCELLING
        );
    }

    public StandJobResultResponseDto completeJob(Long jobId, String workerId, StandJobResultRequestDto dto) {
        StandJob job = findJob(jobId);
        ensureWorkerOwned(job, workerId);
        return standJobService.completeByWorker(job, dto);
    }

    public void failJob(Long jobId, WorkerJobFailRequestDto dto) {
        StandJob job = findJob(jobId);
        ensureWorkerOwned(job, dto.getWorkerId());

        if (job.getStatus() != StandJobStatus.RUNNING && job.getStatus() != StandJobStatus.CANCELLING) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Заявка не находится в статусе RUNNING/CANCELLING");
        }

        OffsetDateTime now = OffsetDateTime.now();
        if (dto.isRequeue() && job.getStatus() != StandJobStatus.CANCELLING) {
            // Воркер остановлен не по вине заявки — отдаём её следующему исполнителю
            Stand previousStand = job.getStand();
            job.setStatus(StandJobStatus.QUEUED);
            job.setStand(null);
            job.setWorkerId(null);
            job.setAssignedExecutor(null);
            job.setAssignedAt(null);
            job.setStartedAt(null);
            job.setProgressPct(0);
            if (dto.isStandBusy() && previousStand != null) {
                // Карта занята чужой задачей: замер был бы занижен. Стенд на время не нагружаем
                previousStand.setGpuBusyUntil(now.plus(GPU_BUSY_BACKOFF));
                previousStand.setGpuBusyReason(dto.getError());
                standRepository.save(previousStand);
                job.setProgressStage("В очереди: карта стенда занята");
                job.setRoutingReason(dto.getError() + " – заявка подождёт");
            } else {
                job.setProgressStage("В очереди: исполнитель перезапускался");
                job.setRoutingReason("Воркер остановлен во время теста – заявка будет выполнена заново");
            }
            jobRepository.save(job);
            if (dto.isCleanupRequired()) {
                if (job.getClusterPlan() != null) scheduler.cleanupCluster(job, now);
                else standService.requireCleanup(previousStand);
            }
            return;
        }
        if (dto.isCancelled() || job.getStatus() == StandJobStatus.CANCELLING) {
            job.setStatus(StandJobStatus.CANCELLED);
            job.setProgressStage("Отменена");
        } else {
            job.setStatus(StandJobStatus.FAILED);
            job.setProgressStage("Ошибка");
        }
        job.setFinishedAt(now);
        job.setError(dto.getError().trim());
        if (dto.getLog() != null) {
            job.setLog(dto.getLog());
        }
        jobRepository.save(job);

        if (dto.isCleanupRequired()) {
            if (job.getClusterPlan() != null) scheduler.cleanupCluster(job, now);
            else standService.requireCleanup(job.getStand());
        }
    }

    public WorkerTaskAssignmentDto claimNextTask(String workerId) {
        var lockedOpt = taskRepository.lockNextPending();
        if (lockedOpt.isEmpty()) {
            return null;
        }
        StandTask task = lockedOpt.get();
        task.setStatus(StandTaskStatus.RUNNING);
        task.setWorkerId(workerId);
        task.setStartedAt(OffsetDateTime.now());
        taskRepository.save(task);

        Stand stand = standRepository.findWithDetailsById(task.getStand().getId())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Стенд задачи не найден"));

        JsonNode payloadNode = null;
        if (task.getPayloadJson() != null && !task.getPayloadJson().isBlank()) {
            try {
                payloadNode = objectMapper.readTree(task.getPayloadJson());
            } catch (JacksonException ignored) {
                payloadNode = null;
            }
        }

        // Проверка образа с машины – для образа из задачи, а не сохранённого у стенда
        String imageOverride = task.getTaskType() == StandTaskType.CHECK_IMAGE
                && payloadNode != null && payloadNode.hasNonNull("imageRef")
                ? payloadNode.get("imageRef").asText()
                : null;
        return new WorkerTaskAssignmentDto(
                task.getId(),
                stand.getId(),
                task.getTaskType(),
                payloadNode,
                toTargetDto(stand, imageOverride)
        );
    }

    public void completeTask(Long taskId, WorkerTaskResultRequestDto dto) {
        StandTask task = findTask(taskId);
        OffsetDateTime now = OffsetDateTime.now();
        task.setStatus(StandTaskStatus.DONE);
        task.setFinishedAt(now);
        task.setLogsText(dto.getLogs());
        task.setError(null);
        if (dto.getResult() != null) {
            try {
                task.setResultJson(objectMapper.writeValueAsString(dto.getResult()));
            } catch (JacksonException ignored) {
                // ignore malformed optional payload
            }
        }
        taskRepository.save(task);

        applyTaskResultToStand(task, dto.getResult(), now);
    }

    public void failTask(Long taskId, WorkerTaskResultRequestDto dto) {
        StandTask task = findTask(taskId);
        OffsetDateTime now = OffsetDateTime.now();
        task.setStatus(StandTaskStatus.FAILED);
        task.setFinishedAt(now);
        task.setLogsText(dto.getLogs());
        task.setError(dto.getError() != null && !dto.getError().isBlank() ? dto.getError().trim() : "Ошибка выполнения задачи");
        taskRepository.save(task);

        Stand stand = task.getStand();
        if (task.getTaskType() == StandTaskType.INSPECT_SSH || task.getTaskType() == StandTaskType.PROVISION_SSH) {
            stand.setSshStatus(StandChannelStatus.ERROR);
            stand.setSshCheckedAt(now);
            stand.setSshLastError(task.getError());
            standRepository.save(stand);
        } else if (task.getTaskType() == StandTaskType.CHECK_IMAGE) {
            // Зайти на стенд не удалось – образ с него не проверен; пишем причину для того же образа
            String ref = null;
            try {
                JsonNode payload = task.getPayloadJson() == null ? null : objectMapper.readTree(task.getPayloadJson());
                ref = payload != null && payload.hasNonNull("imageRef") ? payload.get("imageRef").asText() : null;
            } catch (JacksonException ignored) {
                ref = null;
            }
            if (ref != null) {
                stand.setImageCheckRef(ref);
                stand.setImageCheckStatus("FAILED");
                stand.setImageCheckMessage("Не удалось проверить с машины: " + task.getError());
                stand.setImageCheckAt(now);
                standRepository.save(stand);
            }
        } else if (task.getTaskType() == StandTaskType.CLEANUP_BENCH) {
            // Стенд остаётся заблокированным, а причина видна на карточке; фон повторит попытку
            stand.setCleanupError(task.getError());
            standRepository.save(stand);
        } else if (task.getTaskType() == StandTaskType.CHECK_TUNNEL_API) {
            stand.setApiStatus(StandChannelStatus.ERROR);
            stand.setApiCheckedAt(now);
            stand.setApiLastError(task.getError());
            standRepository.save(stand);
        }
    }

    private void applyTaskResultToStand(StandTask task, JsonNode result, OffsetDateTime now) {
        Stand stand = standRepository.findWithDetailsById(task.getStand().getId()).orElse(task.getStand());

        if (task.getTaskType() == StandTaskType.CLEANUP_BENCH) {
            stand.setCleanupRequired(false);
            stand.setCleanupError(null);
            standRepository.save(stand);
            return;
        }

        // Отчёт о диске приходит с проверкой стенда и после удаления модели
        if (result != null && result.isObject() && result.hasNonNull("storage") && result.get("storage").isObject()) {
            stand.setStorageJson(result.get("storage").toString());
            stand.setStorageCheckedAt(now);
        }

        if (task.getTaskType() == StandTaskType.DELETE_MODEL) {
            standRepository.save(stand);
            return;
        }

        if (task.getTaskType() == StandTaskType.CHECK_IMAGE) {
            if (result != null && result.isObject()) {
                applyImageCheck(stand, result.get("imageCheck"), now);
                standRepository.save(stand);
            }
            return;
        }

        if (result == null || !result.isObject()) {
            return;
        }

        if (task.getTaskType() == StandTaskType.INSPECT_SSH || task.getTaskType() == StandTaskType.PROVISION_SSH) {
            boolean hostKeyPending = result.has("hostKeyTrustRequired")
                    && result.get("hostKeyTrustRequired").asBoolean(false);
            // Ключ сервера закрепляем только после подтверждения отпечатка: иначе повторная
            // проверка молча доверилась бы ключу, который человек не сверял
            if (!hostKeyPending && result.hasNonNull("knownHostKey")) {
                stand.setSshKnownHostKey(result.get("knownHostKey").asText());
            }
            if (result.hasNonNull("hostFingerprint")) {
                stand.setSshHostFingerprint(result.get("hostFingerprint").asText());
            }
            if (result.hasNonNull("isContainer")) {
                stand.setSshIsContainer(result.get("isContainer").asBoolean());
            }
            if (result.hasNonNull("hasDocker")) {
                stand.setSshHasDocker(result.get("hasDocker").asBoolean());
            }
            if (result.hasNonNull("ramTotalGb")) {
                stand.setSshRamTotalGb(result.get("ramTotalGb").asDouble());
            }
            if (result.hasNonNull("ramAvailableGb")) {
                stand.setSshRamAvailableGb(result.get("ramAvailableGb").asDouble());
            }
            if (result.hasNonNull("hardwareDescription") && !result.get("hardwareDescription").asText().isBlank()) {
                stand.setHardwareDescription(result.get("hardwareDescription").asText());
            }
            if (!stand.isSimulator()) {
                stand.setVerificationLevel(StandVerificationLevel.VERIFIED_GPU);
            }

            if (!hostKeyPending) {
                stand.setSshStatus(StandChannelStatus.READY);
                stand.setSshLastError(null);
            } else {
                stand.setSshStatus(StandChannelStatus.UNCONFIGURED);
                stand.setSshLastError("Подтвердите отпечаток SSH-ключа сервера");
            }
            stand.setSshCheckedAt(now);

            applyImageCheck(stand, result.get("imageCheck"), now);

            updateDiscoveredModelsFromJson(stand, result.get("localEngineModels"), now);
            standRepository.save(stand);
        } else if (task.getTaskType() == StandTaskType.CHECK_TUNNEL_API) {
            updateDiscoveredModelsFromJson(stand, result.get("models"), now);
            stand.setApiStatus(StandChannelStatus.READY);
            stand.setApiCheckedAt(now);
            stand.setApiLastError(null);
            standRepository.save(stand);
        }
    }

    private void updateDiscoveredModelsFromJson(Stand stand, JsonNode modelsNode, OffsetDateTime now) {
        if (modelsNode == null || !modelsNode.isArray()) {
            return;
        }
        List<String> hfIds = new ArrayList<>();
        for (JsonNode item : modelsNode) {
            if (item.isTextual() && !item.asText().isBlank()) {
                hfIds.add(item.asText().trim());
            }
        }
        try {
            stand.setApiDiscoveredModels(objectMapper.writeValueAsString(hfIds));
        } catch (JacksonException ignored) {
            // ignore
        }
        if (!hfIds.isEmpty()) {
            standService.syncModelsByHfIds(stand, hfIds);
            if (stand.isApiEnabled()) {
                stand.setApiStatus(StandChannelStatus.READY);
                stand.setApiCheckedAt(now);
                stand.setApiLastError(null);
            }
        }
    }

    /** Итог проверки образа со стенда: LOCAL, OK, FAILED или SKIPPED – для образа из imageCheck.image. */
    private void applyImageCheck(Stand stand, JsonNode imageCheck, OffsetDateTime now) {
        if (imageCheck == null || !imageCheck.isObject() || !imageCheck.hasNonNull("status")) {
            return;
        }
        stand.setImageCheckRef(imageCheck.hasNonNull("image") ? imageCheck.get("image").asText() : null);
        stand.setImageCheckStatus(imageCheck.get("status").asText());
        stand.setImageCheckMessage(imageCheck.hasNonNull("message") ? imageCheck.get("message").asText() : null);
        stand.setImageCheckAt(now);
    }

    private WorkerJobAssignmentDto.StandTargetDto toTargetDto(Stand stand) {
        return toTargetDto(stand, null);
    }

    private WorkerJobAssignmentDto.StandTargetDto toTargetDto(Stand stand, String imageOverride) {
        String resolvedImage = imageOverride != null && !imageOverride.isBlank()
                ? imageOverride
                : stand.getEngineImageRef();
        if ((resolvedImage == null || resolvedImage.isBlank()) && stand.getEngineImage() != null) {
            resolvedImage = stand.getEngineImage().getFullImage();
        }
        // Доступ к закрытому Registry – по домену образа: так он находится и для образа,
        // сохранённого у стенда строкой (свой образ или удалённый из каталога)
        StandRegistry registry = standService.findRegistryForImage(resolvedImage);
        if (registry == null && stand.getEngineImage() != null) {
            registry = stand.getEngineImage().getRegistry();
        }
        return new WorkerJobAssignmentDto.StandTargetDto(
                stand.getId(),
                stand.getName(),
                stand.isSimulator(),
                stand.getRuntime(),
                stand.getRuntimeVersion(),
                resolvedImage,
                stand.isSshEnabled(),
                stand.getSshHost(),
                stand.getSshPort(),
                stand.getSshUser(),
                stand.getSshAuthType(),
                cryptoService.decrypt(stand.getSshSecretEnc()),
                stand.getSshKnownHostKey(),
                stand.isSshIsContainer(),
                stand.isSshHasDocker(),
                stand.isSshAutoManage(),
                stand.getSshWorkDir(),
                stand.getSshHfCacheDir(),
                stand.getSshEngineContainer(),
                stand.getSshEnginePort(),
                stand.isApiEnabled(),
                stand.getApiUrl(),
                cryptoService.decrypt(stand.getApiKeyEnc()),
                stand.isApiViaSshTunnel(),
                stand.getApiRemotePort(),
                standService.parseDiscoveredModels(stand),
                registry != null ? registry.getDomain() : null,
                registry != null ? registry.getUsername() : null,
                registry != null ? cryptoService.decrypt(registry.getPassword()) : null,
                stand.getGpuCount(),
                stand.getGpu() != null ? stand.getGpu().getVramGb() : null
        );
    }

    private void ensureWorkerOwned(StandJob job, String workerId) {
        if (job.getWorkerId() != null && workerId != null && !Objects.equals(job.getWorkerId(), workerId)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Заявка выполняется другим воркером");
        }
    }

    private StandJob findJob(Long jobId) {
        return jobRepository.findById(jobId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Заявка с ID " + jobId + " не найдена"));
    }

    private StandTask findTask(Long taskId) {
        return taskRepository.findById(taskId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Задача с ID " + taskId + " не найдена"));
    }
}
