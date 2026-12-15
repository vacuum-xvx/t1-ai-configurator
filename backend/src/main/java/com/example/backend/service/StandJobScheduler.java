package com.example.backend.service;

import java.time.OffsetDateTime;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

import com.example.backend.entity.Stand;
import com.example.backend.entity.StandExecutorType;
import com.example.backend.entity.StandJob;
import com.example.backend.entity.StandJobStatus;
import com.example.backend.entity.StandTask;
import com.example.backend.entity.StandTaskStatus;
import com.example.backend.entity.StandTaskType;
import com.example.backend.repository.StandJobRepository;
import com.example.backend.repository.StandRepository;
import com.example.backend.repository.StandTaskRepository;

import io.micrometer.core.instrument.Counter;
import io.micrometer.core.instrument.Gauge;
import io.micrometer.core.instrument.MeterRegistry;

/**
 * Единый планировщик заявок на тестирование:
 * - резервирует свободный подходящий стенд через FOR UPDATE SKIP LOCKED (безопасно при нескольких репликах backend),
 * - назначает конкретного исполнителя (HTTP_API / AGENT / SSH),
 * - отслеживает таймауты, обрывы heartbeat и гарантирует очистку стенда перед освобождением.
 */
@Service
public class StandJobScheduler {

    private static final Logger log = LoggerFactory.getLogger(StandJobScheduler.class);
    private static final long ASSIGNED_CLAIM_TIMEOUT_SECONDS = 90L;
    private static final long RUNNING_HEARTBEAT_TIMEOUT_SECONDS = 90L;
    /** Сколько раз возвращать в очередь заявку, потерянную вместе со стендом. */
    private static final int MAX_REQUEUES = 2;
    private static final Set<StandTaskStatus> OPEN_TASK_STATUSES = Set.of(
            StandTaskStatus.PENDING,
            StandTaskStatus.RUNNING
    );

    @org.springframework.beans.factory.annotation.Value("${stand.jobs.max-run-minutes:45}")
    private long runningMaxDurationMinutes = 45;

    private final StandJobRepository jobRepository;
    private final StandRepository standRepository;
    private final StandTaskRepository taskRepository;
    private final StandRoutingEngine routingEngine;
    private final StandHealthScheduler healthScheduler;
    private final TransactionTemplate requiresNewTx;
    private final MeterRegistry meterRegistry;

    @Autowired
    public StandJobScheduler(
            StandJobRepository jobRepository,
            StandRepository standRepository,
            StandTaskRepository taskRepository,
            StandRoutingEngine routingEngine,
            StandHealthScheduler healthScheduler,
            PlatformTransactionManager transactionManager,
            MeterRegistry meterRegistry
    ) {
        this.jobRepository = jobRepository;
        this.standRepository = standRepository;
        this.taskRepository = taskRepository;
        this.routingEngine = routingEngine;
        this.healthScheduler = healthScheduler;
        this.requiresNewTx = new TransactionTemplate(transactionManager);
        this.requiresNewTx.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
        this.meterRegistry = meterRegistry;

        if (meterRegistry != null) {
            Gauge.builder("stand_jobs_queued", jobRepository,
                            repo -> repo.countByStatus(StandJobStatus.QUEUED))
                    .description("Количество заявок стенда в очереди")
                    .register(meterRegistry);
            Gauge.builder("stand_jobs_active", jobRepository,
                            repo -> repo.countByStatusIn(StandService.ACTIVE_JOB_STATUSES))
                    .description("Количество активных заявок стенда (ASSIGNED/RUNNING/CANCELLING)")
                    .register(meterRegistry);
        }
    }

    @Scheduled(fixedDelayString = "${stand.scheduler.delay-ms:3000}")
    public void tick() {
        try {
            recoverStaleAndTimedOutJobs();
            schedulePendingJobs();
        } catch (Exception ex) {
            log.warn("Ошибка тика StandJobScheduler: {}", ex.getMessage());
        }
    }

    public void recoverStaleAndTimedOutJobs() {
        requiresNewTx.executeWithoutResult(status -> {
            OffsetDateTime now = OffsetDateTime.now();
            List<StandJob> activeJobs = jobRepository.findByStatusIn(StandService.ACTIVE_JOB_STATUSES);
            if (activeJobs == null || activeJobs.isEmpty()) {
                return;
            }

            for (StandJob job : activeJobs) {
                if (job.getStatus() == StandJobStatus.ASSIGNED) {
                    OffsetDateTime assignedAt = job.getAssignedAt() != null ? job.getAssignedAt() : job.getCreatedAt();
                    if (assignedAt != null && assignedAt.isBefore(now.minusSeconds(ASSIGNED_CLAIM_TIMEOUT_SECONDS))) {
                        log.info("Заявка {} не была забрана исполнителем {} за {}с – возвращаем в QUEUED",
                                job.getId(), job.getAssignedExecutor(), ASSIGNED_CLAIM_TIMEOUT_SECONDS);
                        job.setStatus(StandJobStatus.QUEUED);
                        job.setStand(null);
                        job.setAssignedExecutor(null);
                        job.setAssignedAt(null);
                        job.setProgressStage("Ожидает назначения");
                        job.setProgressPct(0);
                        job.setRoutingReason("Исполнитель не успел забрать заявку – переназначение");
                        jobRepository.save(job);
                    }
                    continue;
                }

                // RUNNING или CANCELLING
                boolean exceededMaxDuration = job.getStartedAt() != null
                        && job.getStartedAt().isBefore(now.minusMinutes(runningMaxDurationMinutes));
                OffsetDateTime lastPulse = resolveLastPulse(job);
                boolean lostHeartbeat = lastPulse != null
                        && lastPulse.isBefore(now.minusSeconds(RUNNING_HEARTBEAT_TIMEOUT_SECONDS));

                if (!exceededMaxDuration && !lostHeartbeat) {
                    continue;
                }

                String reason = exceededMaxDuration
                        ? "таймаут"
                        : "Потеряна связь с исполнителем во время выполнения теста";
                Stand lostStand = job.getStand();
                StandExecutorType lostExecutor = job.getAssignedExecutor();
                boolean requeue = !exceededMaxDuration
                        && job.getStatus() == StandJobStatus.RUNNING
                        && job.getAttempts() < MAX_REQUEUES;
                if (requeue) {
                    // Стенд пропал посреди теста – тест не виноват: возвращаем заявку в очередь,
                    // её возьмёт этот же стенд, когда вернётся, или другой подходящий
                    job.setAttempts(job.getAttempts() + 1);
                    job.setStatus(StandJobStatus.QUEUED);
                    job.setStand(null);
                    job.setAssignedExecutor(null);
                    job.setAssignedAt(null);
                    job.setStartedAt(null);
                    job.setWorkerId(null);
                    job.setWorkerHeartbeatAt(null);
                    job.setProgressStage("Ожидает назначения");
                    job.setProgressPct(0);
                    job.setRoutingReason("Связь со стендом "
                            + (lostStand != null ? lostStand.getName() + " " : "")
                            + "потеряна во время теста – заявка вернулась в очередь (повтор "
                            + job.getAttempts() + " из " + MAX_REQUEUES + ")");
                    jobRepository.save(job);
                    if (job.getClusterPlan() != null) cleanupCluster(job, now);
                    else markForCleanup(lostStand, lostExecutor, now);
                    log.info("Заявка {} потеряла стенд и вернулась в очередь, повтор {}", job.getId(), job.getAttempts());
                    continue;
                }
                if (!exceededMaxDuration && job.getStatus() == StandJobStatus.RUNNING) {
                    reason = reason + " (уже повторяли " + MAX_REQUEUES + " раза)";
                }
                if (job.getStatus() == StandJobStatus.CANCELLING) {
                    job.setStatus(StandJobStatus.CANCELLED);
                    job.setError("Остановлена (связь с исполнителем потеряна при отмене)");
                } else {
                    job.setStatus(StandJobStatus.FAILED);
                    job.setError(reason);
                }
                job.setFinishedAt(now);
                job.setProgressStage(job.getStatus() == StandJobStatus.CANCELLED ? "Отменена" : "Завершена с ошибкой");
                jobRepository.save(job);

                if (job.getClusterPlan() != null) cleanupCluster(job, now);
                else markForCleanup(job.getStand(), job.getAssignedExecutor(), now);
            }
        });
    }

    /** Процесс теста на стенде мог остаться: не отдаём стенд новым заявкам, пока его не очистят. */
    void cleanupCluster(StandJob job, OffsetDateTime now) {
        if (job.getClusterPlan() == null) return;
        for (var member : standRepository.findAllById(job.getClusterPlan().ids())) {
            markForCleanup(member, StandExecutorType.SSH, now);
        }
    }

    private void markForCleanup(Stand stand, StandExecutorType executor, OffsetDateTime now) {
        if (stand != null && executor != StandExecutorType.HTTP_API) {
            // Не освобождаем стенд сразу, пока потенциально не остановлен процесс на нём!
            stand.setCleanupRequired(true);
            stand.setCleanupError(null);
            standRepository.save(stand);
            if (stand.isSshEnabled() && taskRepository != null) {
                boolean alreadyPending = taskRepository.existsByStandIdAndTaskTypeAndStatusIn(
                        stand.getId(), StandTaskType.CLEANUP_BENCH, OPEN_TASK_STATUSES
                );
                if (!alreadyPending) {
                    StandTask cleanupTask = new StandTask();
                    cleanupTask.setStand(stand);
                    cleanupTask.setTaskType(StandTaskType.CLEANUP_BENCH);
                    cleanupTask.setStatus(StandTaskStatus.PENDING);
                    cleanupTask.setCreatedAt(now);
                    taskRepository.save(cleanupTask);
                }
            }
        }
    }

    public int schedulePendingJobs() {
        List<StandJob> queued = jobRepository.findQueuedBatch();
        if (queued == null || queued.isEmpty()) {
            return 0;
        }
        int assigned = 0;
        Set<Long> requested = new HashSet<>();
        for (StandJob candidate : queued) {
            Boolean didAssign = requiresNewTx.execute(status -> tryAssignSingleJob(candidate.getId(), requested));
            if (Boolean.TRUE.equals(didAssign)) {
                assigned++;
            }
        }
        return assigned;
    }

    private boolean tryAssignSingleJob(Long jobId, Set<Long> requested) {
        Optional<StandJob> lockedJobOpt = jobRepository.lockQueuedById(jobId);
        if (lockedJobOpt.isEmpty()) {
            return false;
        }
        StandJob job = lockedJobOpt.get();
        OffsetDateTime now = OffsetDateTime.now();

        List<Stand> allStands = standRepository.findAllByOrderByCreatedAtDescIdDesc();
        Map<Long, Long> activeCounts = loadActiveCounts();

        for (Stand stand : allStands) {
            if (activeCounts.getOrDefault(stand.getId(), 0L) == 0
                    && routingEngine.awaitingInventory(stand, job, now) && requested.add(stand.getId())) {
                healthScheduler.requestInventory(stand.getId(), job.getCreatedAt());
            }
        }

        Optional<StandRoutingEngine.AssignmentChoice> choiceOpt =
                routingEngine.selectBestAssignment(job, allStands, activeCounts, now);
        if (choiceOpt.isEmpty()) {
            String waitingReason = routingEngine.explainWaitingReason(job, allStands, activeCounts, now);
            if (!waitingReason.equals(job.getRoutingReason())) {
                job.setRoutingReason(waitingReason);
                jobRepository.save(job);
            }
            return false;
        }

        StandRoutingEngine.AssignmentChoice choice = choiceOpt.get();
        if (job.getClusterPlan() != null) {
            for (Long id : job.getClusterPlan().ids().stream().sorted().toList()) {
                if (standRepository.lockById(id).isEmpty()
                        || jobRepository.countByStandIdAndStatusIn(id, StandService.ACTIVE_JOB_STATUSES) > 0) {
                    return false;
                }
            }
        }
        Optional<Stand> lockedStandOpt = standRepository.lockById(choice.stand().getId());
        if (lockedStandOpt.isEmpty()) {
            return false;
        }
        Stand stand = lockedStandOpt.get();
        if (stand.isCleanupRequired()
                || jobRepository.countByStandIdAndStatusIn(stand.getId(), StandService.ACTIVE_JOB_STATUSES) > 0) {
            return false;
        }

        job.setStand(stand);
        job.setStatus(StandJobStatus.ASSIGNED);
        job.setAssignedExecutor(choice.executor());
        job.setAssignedAt(now);
        job.setRoutingReason(null);
        job.setProgressStage("Назначена (" + choice.executor().name() + ")");
        job.setProgressPct(5);

        try {
            jobRepository.saveAndFlush(job);
            recordAssignmentMetric(choice.executor());
            return true;
        } catch (DataIntegrityViolationException race) {
            // Частичный уникальный индекс uq_stand_jobs_one_active_per_stand сработал при гонке реплик
            log.debug("Конкурентное назначение на стенд {} предотвращено уникальным индексом", stand.getId());
            return false;
        }
    }

    private OffsetDateTime resolveLastPulse(StandJob job) {
        if (job.getWorkerHeartbeatAt() != null) {
            return job.getWorkerHeartbeatAt();
        }
        if (job.getAssignedExecutor() == StandExecutorType.AGENT
                && job.getStand() != null
                && job.getStand().getLastSeenAt() != null) {
            return job.getStand().getLastSeenAt();
        }
        return job.getStartedAt();
    }

    private Map<Long, Long> loadActiveCounts() {
        Map<Long, Long> counts = new HashMap<>();
        List<Object[]> rows = jobRepository.countGroupedByStandAndStatuses(StandService.ACTIVE_JOB_STATUSES);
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

    private void recordAssignmentMetric(StandExecutorType executor) {
        if (meterRegistry != null) {
            Counter.builder("stand_scheduler_assignments_total")
                    .tag("executor", executor.name())
                    .description("Количество назначений заявок планировщиком")
                    .register(meterRegistry)
                    .increment();
        }
    }
}
