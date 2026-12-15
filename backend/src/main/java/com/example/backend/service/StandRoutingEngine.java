package com.example.backend.service;

import java.time.OffsetDateTime;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;

import org.springframework.stereotype.Service;

import com.example.backend.dto.StandJobRoutingResponseDto;
import com.example.backend.entity.AiModel;
import com.example.backend.entity.Stand;
import com.example.backend.entity.StandExecutorType;
import com.example.backend.entity.StandJob;
import com.example.backend.entity.StandStatus;
import com.example.backend.entity.StandVerificationLevel;

import lombok.RequiredArgsConstructor;

/**
 * Единый движок маршрутизации заявок:
 * 1) учитывает все способы исполнения одного физического стенда (Agent, HTTP API, SSH),
 * 2) соблюдает правило «1 физический стенд — 1 активный бенчмарк»,
 * 3) приоритизирует подтверждённые GPU с уже запущенной моделью, затем свободные GPU через Agent/SSH,
 *    затем неподтверждённый API и только в последнюю очередь симулятор.
 */
@Service
@RequiredArgsConstructor
public class StandRoutingEngine {

    private final StandService standService;

    public record RoutingDecision(
            boolean eligible,
            String reason,
            StandExecutorType preferredExecutor,
            int priorityScore
    ) {
        public RoutingDecision(boolean eligible, String reason) {
            this(eligible, reason, null, Integer.MAX_VALUE);
        }
    }

    public record AssignmentChoice(
            Stand stand,
            StandExecutorType executor,
            String reason
    ) {
    }

    static boolean pipelineCapable(Stand stand, Long gpuId, int tp) {
        return !stand.isSimulator() && !stand.isDraft() && stand.isSshEnabled() && stand.isSshAutoManage()
                && !stand.isSshIsContainer() && stand.getSshKnownHostKey() != null
                && stand.getGpu() != null && Objects.equals(stand.getGpu().getId(), gpuId)
                && stand.getGpuCount() != null && stand.getGpuCount() >= tp;
    }

    private RoutingDecision evaluateCluster(Stand head, StandJob job, List<Stand> stands,
            Map<Long, Long> counts, OffsetDateTime now) {
        var plan = job.getClusterPlan();
        if (!head.getId().equals(plan.ids().get(0))) {
            return new RoutingDecision(false, "Запуск через головной узел кластера " + plan.name());
        }
        for (Long id : plan.ids()) {
            var member = stands.stream().filter(s -> id.equals(s.getId())).findFirst().orElse(null);
            if (member == null || !pipelineCapable(member, job.getGpu().getId(), job.getTp())) {
                return new RoutingDecision(false, "Проверьте параметры узла №" + id);
            }
            var base = checkBaseCapability(member, job);
            if (!base.eligible()) return new RoutingDecision(false, member.getName() + " – " + base.reason());
            if (counts.getOrDefault(id, 0L) > 0 || member.isGpuBusy(now)) {
                return new RoutingDecision(false, member.getName() + " занят");
            }
            if (standService.needsInventory(member, job, now)
                    || !standService.availableExecutors(member, now).contains(StandExecutorType.SSH)) {
                return new RoutingDecision(false, "Ждём проверку SSH на " + member.getName());
            }
        }
        return new RoutingDecision(true, "Кластер " + plan.name(), StandExecutorType.SSH, 0);
    }

    public RoutingDecision checkBaseCapability(Stand stand, StandJob job) {
        if (job.getClusterPlan() != null && !job.getClusterPlan().ids().contains(stand.getId())) {
            return new RoutingDecision(false, "Вне кластера");
        }
        if (job.getClusterPlan() == null && job.getTargetStand() != null
                && !Objects.equals(job.getTargetStand().getId(), stand.getId())) {
            return new RoutingDecision(
                    false,
                    "Назначена на стенд " + job.getTargetStand().getName()
            );
        }

        if (stand.isDraft()) {
            return new RoutingDecision(false, "Черновик: настройка стенда не завершена");
        }

        if (!stand.isAcceptingJobs()) {
            return new RoutingDecision(false, "Стенд на паузе (приём заявок выключен)");
        }

        if (stand.isCleanupRequired()) {
            return new RoutingDecision(false, "Ожидает завершения и очистки предыдущего процесса");
        }

        if (!stand.isSimulator()) {
            Long requiredGpuId = job.getGpu() != null ? job.getGpu().getId() : null;
            Long standGpuId = stand.getGpu() != null ? stand.getGpu().getId() : null;
            if (standGpuId == null || !Objects.equals(standGpuId, requiredGpuId)) {
                String standGpuName = stand.getGpu() != null ? stand.getGpu().getName() : "не указан";
                return new RoutingDecision(false, "Другой GPU (" + standGpuName + ")");
            }

            int standGpuCount = stand.getGpuCount() != null ? stand.getGpuCount() : 0;
            int requiredGpuCount = job.getClusterPlan() != null ? job.getTp() : (job.getGpuCount() != null ? job.getGpuCount() : 1);
            if (standGpuCount < requiredGpuCount) {
                return new RoutingDecision(
                        false,
                        "Недостаточно карт: " + standGpuCount + " из " + requiredGpuCount
                );
            }
        }

        return new RoutingDecision(true, "OK");
    }

    /**
     * Стенд подключён только по адресу движка: сервис не может скачать и запустить другую модель,
     * тест возможен лишь на той, что уже запущена. Возвращает причину отказа или null.
     * Пока движок не отдал список моделей, ограничивать нечем.
     */
    public String engineOnlyModelProblem(Stand stand, AiModel model) {
        if (stand == null || model == null || stand.isSimulator()
                || !stand.isApiEnabled() || stand.isSshEnabled() || stand.isAgentEnabled()) {
            return null;
        }
        List<String> running = standService.parseDiscoveredModels(stand);
        if (running.isEmpty()) {
            return null;
        }
        String hfId = model.getHfId() == null ? "" : model.getHfId().trim();
        if (running.stream().anyMatch(id -> id.equalsIgnoreCase(hfId))) {
            return null;
        }
        standService.recheckEngine(stand);
        running = standService.parseDiscoveredModels(stand);
        if (running.isEmpty() || running.stream().anyMatch(id -> id.equalsIgnoreCase(hfId))) {
            return null;
        }
        return "Стенд «" + stand.getName() + "» подключён только по адресу движка, а в движке запущена "
                + String.join(", ", running)
                + ". Другую модель сервис сюда не скачает: выберите запущенную или добавьте стенду SSH-доступ";
    }

    public boolean awaitingInventory(Stand stand, StandJob job, OffsetDateTime now) {
        return !stand.isGpuBusy(now) && checkBaseCapability(stand, job).eligible()
                && standService.needsInventory(stand, job, now);
    }

    public boolean hasLiveVerifiedGpuStandForJob(
            StandJob job,
            List<Stand> allStands,
            OffsetDateTime now
    ) {
        OffsetDateTime effectiveNow = now != null ? now : OffsetDateTime.now();
        List<Stand> stands = allStands != null ? allStands : List.of();
        return stands.stream()
                .filter(other -> !other.isSimulator()
                        && other.getVerificationLevel() == StandVerificationLevel.VERIFIED_GPU)
                .filter(other -> checkBaseCapability(other, job).eligible())
                .anyMatch(other -> awaitingInventory(other, job, effectiveNow) || pickExecutorForStand(
                        other, job, standService.availableExecutors(other, effectiveNow)) != null);
    }

    public RoutingDecision evaluate(
            Stand stand,
            StandJob job,
            List<Stand> allStands,
            Map<Long, Long> runningCounts,
            OffsetDateTime now
    ) {
        OffsetDateTime effectiveNow = now != null ? now : OffsetDateTime.now();
        List<Stand> stands = allStands != null ? allStands : List.of();
        Map<Long, Long> counts = runningCounts != null ? runningCounts : Map.of();

        if (job.getClusterPlan() != null) {
            return evaluateCluster(stand, job, stands, counts, effectiveNow);
        }
        RoutingDecision base = checkBaseCapability(stand, job);
        if (!base.eligible()) {
            return base;
        }

        if (stand.isGpuBusy(effectiveNow)) {
            return new RoutingDecision(false, "Карта занята другой задачей – проверим позже");
        }

        if (counts.getOrDefault(stand.getId(), 0L) == 0 && standService.needsInventory(stand, job, effectiveNow)) {
            return new RoutingDecision(false, "Обновляем сведения о стенде перед тестом");
        }

        List<StandExecutorType> liveExecutors = standService.availableExecutors(stand, effectiveNow);
        StandStatus status = standService.computeStatus(stand, effectiveNow);
        if (liveExecutors.isEmpty()) {
            if (!stand.isAgentEnabled() && !stand.isSshEnabled() && !stand.isApiEnabled()) {
                return new RoutingDecision(false, "Не настроено подключение: укажите адрес движка или SSH-доступ");
            }
            if (status == StandStatus.CONNECTING) {
                return new RoutingDecision(false, "Ждём, пока подключение пройдёт проверку");
            }
            return new RoutingDecision(false, "Стенд офлайн");
        }

        long running = runningOf(stand, counts);
        // На первом этапе 1 физический стенд — максимум 1 активный бенчмарк,
        // даже если доступны SSH, API и агент одновременно.
        if (running >= 1) {
            return new RoutingDecision(
                    false,
                    "Стенд занят активным тестом (" + running + " из 1)"
            );
        }

        ExecutorSelection executorSelection = pickExecutorForStand(stand, job, liveExecutors);
        if (executorSelection == null) {
            String modelName = job.getModel() != null ? job.getModel().getName() : "не указана";
            return new RoutingDecision(false, "Нет модели " + modelName);
        }

        // Приоритет подтверждённых реальных GPU над симуляторами и неподтверждёнными API
        if ((stand.isSimulator() || stand.getVerificationLevel() == StandVerificationLevel.UNVERIFIED_API)
                && job.getTargetStand() == null) {
            if (hasLiveVerifiedGpuStandForJob(job, stands, effectiveNow)) {
                return new RoutingDecision(false, "Есть живой реальный GPU-стенд");
            }
        }

        int score = computePriorityScore(stand, executorSelection);
        String reason = executorSelection.reason();
        if (executorSelection.executor() == StandExecutorType.SSH && !executorSelection.hotModel()
                && stand.isSshAutoManage() && job.getModel() != null) {
            var storage = standService.storage(stand);
            if (storage != null && storage.models().stream().anyMatch(model ->
                    model.complete() && model.hfId().equalsIgnoreCase(job.getModel().getHfId()))) {
                score -= 10;
                reason += " · веса уже на диске";
            }
        }
        return new RoutingDecision(true, reason, executorSelection.executor(), score);
    }

    public Optional<AssignmentChoice> selectBestAssignment(
            StandJob job,
            List<Stand> allStands,
            Map<Long, Long> activeCounts,
            OffsetDateTime now
    ) {
        OffsetDateTime effectiveNow = now != null ? now : OffsetDateTime.now();
        List<Stand> stands = allStands != null ? allStands : List.of();
        Map<Long, Long> counts = activeCounts != null ? activeCounts : Map.of();

        return stands.stream()
                .map(stand -> Map.entry(stand, evaluate(stand, job, stands, counts, effectiveNow)))
                .filter(entry -> entry.getValue().eligible() && entry.getValue().preferredExecutor() != null)
                .min(Comparator
                        .comparingInt((Map.Entry<Stand, RoutingDecision> e) -> e.getValue().priorityScore())
                        .thenComparing(e -> e.getKey().getName(), Comparator.nullsLast(String.CASE_INSENSITIVE_ORDER))
                        .thenComparing(e -> e.getKey().getId(), Comparator.nullsLast(Comparator.naturalOrder())))
                .map(entry -> new AssignmentChoice(
                        entry.getKey(),
                        entry.getValue().preferredExecutor(),
                        entry.getValue().reason()
                ));
    }

    public String explainWaitingReason(
            StandJob job,
            List<Stand> allStands,
            Map<Long, Long> activeCounts,
            OffsetDateTime now
    ) {
        if (allStands == null || allStands.isEmpty()) {
            return "В системе нет зарегистрированных стендов";
        }
        List<StandJobRoutingResponseDto.StandCandidateDto> ranked = rankStands(job, allStands, activeCounts, now);
        if (job.getTargetStand() != null) {
            return ranked.stream()
                    .filter(c -> Objects.equals(c.standId(), job.getTargetStand().getId()))
                    .findFirst()
                    .map(c -> "Стенд «" + c.standName() + "»: " + c.reason())
                    .orElse("Целевой стенд недоступен");
        }

        if (ranked.stream().anyMatch(c -> "Обновляем сведения о стенде перед тестом".equals(c.reason()))) {
            return "Обновляем сведения о подходящих стендах";
        }
        Optional<StandJobRoutingResponseDto.StandCandidateDto> busy = ranked.stream()
                .filter(c -> c.reason() != null && c.reason().startsWith("Стенд занят"))
                .findFirst();
        if (busy.isPresent()) {
            return "Ожидает освобождения стенда «" + busy.get().standName() + "»";
        }

        Optional<StandJobRoutingResponseDto.StandCandidateDto> cleanup = ranked.stream()
                .filter(c -> c.reason() != null && c.reason().startsWith("Ожидает завершения"))
                .findFirst();
        if (cleanup.isPresent()) {
            return "Стенд «" + cleanup.get().standName() + "» завершает очистку после предыдущего теста";
        }

        String modelName = job.getModel() != null ? job.getModel().getName() : "модель";
        String gpuName = job.getGpu() != null ? job.getGpu().getName() : "GPU";
        return "Нет подходящего готового стенда для " + modelName + " (" + job.getGpuCount() + "× " + gpuName + ")";
    }

    public List<StandJobRoutingResponseDto.StandCandidateDto> rankStands(
            StandJob job,
            List<Stand> allStands,
            Map<Long, Long> runningCounts,
            OffsetDateTime now
    ) {
        OffsetDateTime effectiveNow = now != null ? now : OffsetDateTime.now();
        List<Stand> stands = allStands != null ? allStands : List.of();
        Map<Long, Long> counts = runningCounts != null ? runningCounts : Map.of();

        return stands.stream()
                .map(stand -> {
                    RoutingDecision decision = evaluate(stand, job, stands, counts, effectiveNow);
                    return new StandJobRoutingResponseDto.StandCandidateDto(
                            stand.getId(),
                            stand.getName(),
                            standService.computeStatus(stand, effectiveNow),
                            stand.isSimulator(),
                            stand.isAcceptingJobs(),
                            runningOf(stand, counts),
                            maxConcurrentOf(stand),
                            decision.eligible(),
                            decision.preferredExecutor(),
                            standService.availableExecutors(stand, effectiveNow),
                            decision.reason()
                    );
                })
                .sorted(Comparator
                        .comparing(StandJobRoutingResponseDto.StandCandidateDto::eligible).reversed()
                        .thenComparing(StandJobRoutingResponseDto.StandCandidateDto::isSimulator)
                        .thenComparing(candidate -> candidate.status() != StandStatus.ONLINE)
                        .thenComparingLong(StandJobRoutingResponseDto.StandCandidateDto::runningJobsCount)
                        .thenComparing(
                                StandJobRoutingResponseDto.StandCandidateDto::standName,
                                Comparator.nullsLast(String.CASE_INSENSITIVE_ORDER)
                        )
                        .thenComparing(
                                StandJobRoutingResponseDto.StandCandidateDto::standId,
                                Comparator.nullsLast(Comparator.naturalOrder())
                        ))
                .toList();
    }

    private record ExecutorSelection(StandExecutorType executor, boolean hotModel, String reason) {
    }

    private ExecutorSelection pickExecutorForStand(
            Stand stand,
            StandJob job,
            List<StandExecutorType> liveExecutors
    ) {
        String hfId = job.getModel() != null ? job.getModel().getHfId() : null;
        Long requiredModelId = job.getModel() != null ? job.getModel().getId() : null;
        Set<AiModel> standModels = stand.getModels() != null ? stand.getModels() : Set.of();
        boolean hasCatalogModel = requiredModelId != null && (standModels.stream()
                .anyMatch(model -> Objects.equals(model.getId(), requiredModelId))
                || StandService.matchesModelFamily(stand, job.getModel()));

        List<String> discovered = standService.parseDiscoveredModels(stand);
        boolean apiHasHotModel = hfId != null && !hfId.isBlank() && discovered.stream()
                .anyMatch(m -> m.equalsIgnoreCase(hfId.trim()));

        // 1. Приоритет: уже запущенная подходящая модель (горячий API или онлайн-агент с моделью)
        if (liveExecutors.contains(StandExecutorType.HTTP_API)
                && (apiHasHotModel || (discovered.isEmpty() && hasCatalogModel))) {
            return new ExecutorSelection(
                    StandExecutorType.HTTP_API,
                    true,
                    stand.isSimulator()
                            ? "Симулятор (HTTP API)"
                            : "Готовый API с запущенной моделью"
            );
        }

        if (liveExecutors.contains(StandExecutorType.AGENT)
                && (stand.isSupportsAllModels() || hasCatalogModel)) {
            return new ExecutorSelection(
                    StandExecutorType.AGENT,
                    hasCatalogModel,
                    stand.isSimulator()
                            ? "Симулятор (резерв)"
                            : formatGpuLabel(stand) + " · агент"
            );
        }

        if (liveExecutors.contains(StandExecutorType.SSH)
                && (stand.isSupportsAllModels() || hasCatalogModel || stand.isSshAutoManage())) {
            String envType = stand.isSshIsContainer() ? "SSH (контейнер)" : "SSH";
            return new ExecutorSelection(
                    StandExecutorType.SSH,
                    apiHasHotModel,
                    stand.isSimulator()
                            ? "Симулятор (" + envType + ")"
                            : formatGpuLabel(stand) + " · " + envType
            );
        }

        return null;
    }

    private int computePriorityScore(Stand stand, ExecutorSelection selection) {
        int classBase;
        if (stand.isSimulator()) {
            classBase = 300;
        } else if (stand.getVerificationLevel() == StandVerificationLevel.UNVERIFIED_API) {
            classBase = 200;
        } else {
            classBase = 0; // VERIFIED_GPU
        }

        int hotPenalty = selection.hotModel() ? 0 : 20;
        int executorPenalty = switch (selection.executor()) {
            case HTTP_API -> 0;
            case AGENT -> 5;
            case SSH -> 10;
        };
        return classBase + hotPenalty + executorPenalty;
    }

    private String formatGpuLabel(Stand stand) {
        if (stand.getGpu() == null) {
            return "GPU-стенд";
        }
        return (stand.getGpuCount() != null ? stand.getGpuCount() : 0) + "× " + stand.getGpu().getName();
    }

    private long runningOf(Stand stand, Map<Long, Long> counts) {
        if (stand.getId() == null) {
            return 0L;
        }
        return counts.getOrDefault(stand.getId(), 0L);
    }

    private int maxConcurrentOf(Stand stand) {
        Integer max = stand.getMaxConcurrentJobs();
        return max != null && max > 0 ? max : 1;
    }
}
