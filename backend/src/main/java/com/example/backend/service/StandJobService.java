package com.example.backend.service;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.OffsetDateTime;
import java.util.List;

import org.springframework.beans.factory.annotation.Value;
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
import com.example.backend.entity.AiModel;
import com.example.backend.entity.Calculation;
import com.example.backend.entity.Gpu;
import com.example.backend.entity.ServerPlatform;
import com.example.backend.entity.StandJob;
import com.example.backend.entity.StandJobStatus;
import com.example.backend.entity.TestSourceType;
import com.example.backend.repository.AiModelRepository;
import com.example.backend.repository.CalculationRepository;
import com.example.backend.repository.GpuRepository;
import com.example.backend.repository.ServerPlatformRepository;
import com.example.backend.repository.StandJobRepository;

import lombok.RequiredArgsConstructor;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.ObjectMapper;

@Service
@RequiredArgsConstructor
@Transactional
public class StandJobService {

    private final StandJobRepository jobRepository;
    private final CalculationRepository calculationRepository;
    private final AiModelRepository modelRepository;
    private final GpuRepository gpuRepository;
    private final ServerPlatformRepository platformRepository;
    private final BenchmarkTestService benchmarkTestService;
    private final ObjectMapper objectMapper;

    @Value("${stand.agent.token:}")
    private String agentToken;

    public StandJobResponseDto create(StandJobCreateRequestDto dto) {

        if (dto.getVariant().getTp() > dto.getVariant().getGpuCount()) {
            throw badRequest("TP не может быть больше количества GPU");
        }

        Calculation calculation = calculationRepository.findById(dto.getCalculationId())
                .orElseThrow(() -> badRequest("Расчёт с ID " + dto.getCalculationId() + " не найден"));

        AiModel model = modelRepository.findById(dto.getVariant().getModel().getId())
                .orElseThrow(() -> badRequest("Модель с ID " + dto.getVariant().getModel().getId() + " не найдена"));

        Gpu gpu = gpuRepository.findById(dto.getVariant().getGpu().getId())
                .orElseThrow(() -> badRequest("GPU с ID " + dto.getVariant().getGpu().getId() + " не найден"));

        ServerPlatform platform = null;

        if (dto.getVariant().getPlatform() != null) {
            platform = platformRepository.findById(
                    dto.getVariant().getPlatform().getId()
            ).orElseThrow(() -> badRequest("Платформа с ID " + dto.getVariant().getPlatform().getId() + " не найдена"));
        }

        StandJob job = new StandJob();

        job.setCalculation(calculation);
        job.setModel(model);
        job.setGpu(gpu);
        job.setPlatform(platform);

        job.setGpuCount(dto.getVariant().getGpuCount());
        job.setTp(dto.getVariant().getTp());
        job.setWeightsPrecision(dto.getVariant().getWeightsPrecision().trim());
        job.setKvPrecision(dto.getVariant().getKvPrecision().trim());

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
        job.setContextTokens(dto.getLoad().getContextTokens());
        job.setSessionsPerCopy(dto.getLoad().getSessionsPerCopy());
        job.setTotalSessions(dto.getLoad().getTotalSessions());
        job.setTargetTtftSeconds(dto.getLoad().getTargetTtftSeconds());
        job.setTargetTpotMs(dto.getLoad().getTargetTpotMs());
        job.setTargetRps(dto.getLoad().getTargetRps());
        job.setRpsReservePercent(dto.getLoad().getRpsReservePercent());

        job.setStatus(StandJobStatus.QUEUED);
        job.setCreatedAt(OffsetDateTime.now());

        return toResponse(jobRepository.save(job));
    }

    @Transactional(readOnly = true)
    public List<StandJobResponseDto> getAll() {
        return jobRepository.findAllByOrderByCreatedAtDescIdDesc()
                .stream()
                .map(this::toResponse)
                .toList();
    }

    @Transactional(readOnly = true)
    public StandJobResponseDto getById(Long id) {
        return toResponse(findJob(id));
    }

    public void cancel(Long id) {
        StandJob job = findJob(id);

        if (job.getStatus() != StandJobStatus.QUEUED) {
            throw new ResponseStatusException(
                    HttpStatus.CONFLICT,
                    "Отменить можно только заявку со статусом QUEUED"
            );
        }

        job.setStatus(StandJobStatus.CANCELLED);
        job.setFinishedAt(OffsetDateTime.now());

        jobRepository.save(job);
    }

    public StandAgentJobResponseDto getNext(String authorization) {
        checkAgentToken(authorization);

        return jobRepository.lockNextQueued()
                .map(job -> {
                    job.setStatus(StandJobStatus.RUNNING);
                    job.setStartedAt(OffsetDateTime.now());

                    jobRepository.save(job);

                    return new StandAgentJobResponseDto(
                            job.getId(),
                            job.getCreatedAt(),
                            job.getStartedAt(),
                            new StandJobResponseDto.VariantDto(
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
                                    job.getKvPrecision()
                            ),
                            new StandJobResponseDto.LoadDto(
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
                            )
                    );
                })
                .orElse(null);
    }
    public void validateAgentToken(String authorization) {
        checkAgentToken(authorization);
    }

    public StandJobResultResponseDto complete(Long id, String authorization, StandJobResultRequestDto dto) {

        checkAgentToken(authorization);

        StandJob job = findJob(id);
        ensureRunning(job);

        validateResult(dto);

        BenchmarkTestRequestDto testDto = toBenchmarkTestRequest(job, dto);

        if (dto.getMetrics().getFailedRequests() == null) {
            dto.getMetrics().setFailedRequests(
                    Math.max(
                            0,
                            dto.getRun().getNumPrompts()
                                    - dto.getMetrics().getCompletedRequests()
                    )
            );
        }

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

        job.setStatus(StandJobStatus.DONE);
        job.setFinishedAt(OffsetDateTime.now());
        job.setTestId(test.id());

        jobRepository.save(job);

        return new StandJobResultResponseDto(test.id());
    }

    public void fail(
            Long id,
            String authorization,
            StandJobFailRequestDto dto) {

        checkAgentToken(authorization);

        StandJob job = findJob(id);
        ensureRunning(job);

        job.setStatus(StandJobStatus.FAILED);
        job.setFinishedAt(OffsetDateTime.now());
        job.setError(dto.getError().trim());
        job.setLog(dto.getLog());

        jobRepository.save(job);
    }

    @Transactional
    public void failTimedOutJobs() {
        OffsetDateTime now = OffsetDateTime.now();

        jobRepository.failTimedOutJobs(
                StandJobStatus.RUNNING,
                StandJobStatus.FAILED,
                now.minusMinutes(15),
                now,
                "таймаут"
        );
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

        test.setRuntime(firstNotBlank(run.getRuntime(), run.getTool(), "vLLM"));
        test.setRuntimeVersion(firstNotBlank(
                run.getRuntimeVersion(),
                run.getToolVersion(),
                "unknown"
        ));

        if (job.getInputTokens() == null){
            throw badRequest("Невозможно сохранить тест: в заявке отсутствуют inputTokens");
        }

        if (job.getOutputTokens() == null){
            throw badRequest("Невозможно сохранить тест: в заявке отсутствуют outputTokens");
        }

        if (job.getConcurrency() == null){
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

        test.setItlP99Ms(metrics.getItlP99Ms());
        test.setE2eP99Ms(metrics.getE2eP99Ms());

        test.setOutputThroughput(metrics.getOutputThroughput());
        test.setRequestThroughput(metrics.getRequestThroughput());

        test.setSourceType(TestSourceType.SIMULATOR);
        test.setSourceUrl("stand://jobs/" + job.getId());
        test.setMeasuredAt(run.getFinishedAt());

        test.setRawJson(dto.getRaw());

        String comment = "Инструмент: "
                + firstNotBlank(run.getTool(), run.getRuntime(), "unknown")
                + " "
                + firstNotBlank(run.getToolVersion(), run.getRuntimeVersion(), "");

        if (run.getCommand() != null && !run.getCommand().isBlank()) {
            comment += ". Команда: " + run.getCommand();
        }

        test.setComment(comment);

        return test;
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

    private void ensureRunning(StandJob job) {
        if (job.getStatus() != StandJobStatus.RUNNING) {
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

    private void checkAgentToken(String authorization) {
        if (agentToken == null || agentToken.isBlank()) {
            throw new ResponseStatusException(
                    HttpStatus.UNAUTHORIZED,
                    "Токен агента не настроен на сервере"
            );
        }

        if (authorization == null || !authorization.startsWith("Bearer ")) {
            throw new ResponseStatusException(
                    HttpStatus.UNAUTHORIZED,
                    "Отсутствует Bearer-токен"
            );
        }

        String providedToken = authorization.substring(7);

        boolean valid = MessageDigest.isEqual(
                agentToken.getBytes(StandardCharsets.UTF_8),
                providedToken.getBytes(StandardCharsets.UTF_8)
        );

        if (!valid) {
            throw new ResponseStatusException(
                    HttpStatus.UNAUTHORIZED,
                    "Недействительный токен агента"
            );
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
        var variant = new StandJobResponseDto.VariantDto(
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
                job.getKvPrecision()
        );

        var load = new StandJobResponseDto.LoadDto(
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

        return new StandJobResponseDto(
                job.getId(),
                job.getCalculation().getId(),
                job.getStatus(),
                job.getCreatedAt(),
                job.getStartedAt(),
                job.getFinishedAt(),
                job.getError(),
                job.getTestId(),
                variant,
                load
        );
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
