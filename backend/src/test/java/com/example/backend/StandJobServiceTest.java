package com.example.backend;

import java.time.OffsetDateTime;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import com.example.backend.dto.BenchmarkTestRequestDto;
import com.example.backend.dto.BenchmarkTestResponseDto;
import com.example.backend.dto.StandJobFailRequestDto;
import com.example.backend.dto.StandJobResultRequestDto;
import com.example.backend.entity.AiModel;
import com.example.backend.entity.Gpu;
import com.example.backend.entity.StandJob;
import com.example.backend.entity.StandJobStatus;
import com.example.backend.entity.TestSourceType;
import com.example.backend.repository.StandJobRepository;
import com.example.backend.repository.StandRepository;
import com.example.backend.service.BenchmarkTestService;
import com.example.backend.service.StandAgentAuthService;
import com.example.backend.service.StandJobService;
import com.example.backend.service.StandRoutingEngine;

@ExtendWith(MockitoExtension.class)
class StandJobServiceTest {

    private static final String TOKEN = "test-agent-token";
    private static final String AUTHORIZATION = "Bearer " + TOKEN;

    @Mock
    private StandJobRepository jobRepository;

    @Mock
    private com.example.backend.repository.CalculationRepository calculationRepository;

    @Mock
    private com.example.backend.repository.AiModelRepository modelRepository;

    @Mock
    private com.example.backend.repository.GpuRepository gpuRepository;

    @Mock
    private com.example.backend.repository.ServerPlatformRepository platformRepository;

    @Mock
    private StandRepository standRepository;

    @Mock
    private com.example.backend.repository.BenchmarkTestRepository benchmarkTestRepository;

    @Mock
    private BenchmarkTestService benchmarkTestService;

    @Mock
    private StandAgentAuthService authService;

    @Mock
    private StandRoutingEngine routingEngine;

    @Mock
    private tools.jackson.databind.ObjectMapper objectMapper;

    @InjectMocks
    private StandJobService jobService;

    @Test
    void cancelChangesQueuedJobToCancelled() {
        StandJob job = createJob(StandJobStatus.QUEUED);

        when(jobRepository.findById(1L)).thenReturn(java.util.Optional.of(job));
        when(jobRepository.save(any(StandJob.class)))
                .thenAnswer(invocation -> invocation.getArgument(0));

        jobService.cancel(1L);

        assertEquals(StandJobStatus.CANCELLED, job.getStatus());
        assertNotNull(job.getFinishedAt());

        verify(jobRepository).save(job);
    }

    @Test
    void cancelDoneJobThrowsConflict() {
        StandJob job = createJob(StandJobStatus.DONE);

        when(jobRepository.findById(1L)).thenReturn(java.util.Optional.of(job));

        ResponseStatusException exception = assertThrows(
                ResponseStatusException.class,
                () -> jobService.cancel(1L)
        );

        assertEquals(HttpStatus.CONFLICT, exception.getStatusCode());
        assertEquals(StandJobStatus.DONE, job.getStatus());

        verify(jobRepository, never()).save(any());
    }

    @Test
    void getNextChangesQueuedJobToRunning() {
        StandJob job = createJob(StandJobStatus.QUEUED);
        job.setId(77L);

        AiModel model = mock(AiModel.class);
        Gpu gpu = mock(Gpu.class);

        when(model.getId()).thenReturn(10L);
        when(model.getName()).thenReturn("Test model");
        when(model.getHfId()).thenReturn("test/model");

        when(gpu.getId()).thenReturn(20L);
        when(gpu.getName()).thenReturn("Test GPU");

        job.setModel(model);
        job.setGpu(gpu);

        when(authService.authenticate(AUTHORIZATION))
                .thenReturn(StandAgentAuthService.AgentPrincipal.legacyPrincipal());
        when(jobRepository.findQueuedBatch())
                .thenReturn(java.util.List.of(job));
        when(standRepository.findAllByOrderByCreatedAtDescIdDesc())
                .thenReturn(java.util.List.of());
        when(routingEngine.hasLiveVerifiedGpuStandForJob(eq(job), any(), any()))
                .thenReturn(false);
        when(jobRepository.lockQueuedById(77L))
                .thenReturn(java.util.Optional.of(job));

        when(jobRepository.save(any(StandJob.class)))
                .thenAnswer(invocation -> invocation.getArgument(0));

        var response = jobService.getNext(AUTHORIZATION, java.util.List.of(" test/model ", "test/model", ""));

        assertNotNull(response);
        assertEquals(StandJobStatus.RUNNING, job.getStatus());
        assertNotNull(job.getStartedAt());

        verify(jobRepository).lockQueuedById(77L);
        verify(jobRepository).save(job);
    }

    @Test
    void legacyAgentYieldsWhenLiveRealStandCanHandleJob() {
        StandJob job = createJob(StandJobStatus.QUEUED);
        job.setId(78L);

        AiModel model = mock(AiModel.class);
        when(model.getHfId()).thenReturn("test/model");
        job.setModel(model);

        when(authService.authenticate(AUTHORIZATION))
                .thenReturn(StandAgentAuthService.AgentPrincipal.legacyPrincipal());
        when(jobRepository.findQueuedBatch())
                .thenReturn(java.util.List.of(job));
        when(standRepository.findAllByOrderByCreatedAtDescIdDesc())
                .thenReturn(java.util.List.of());
        when(routingEngine.hasLiveVerifiedGpuStandForJob(eq(job), any(), any()))
                .thenReturn(true);

        assertNull(jobService.getNext(AUTHORIZATION, java.util.List.of("test/model")));

        verify(jobRepository, never()).lockQueuedById(any());
        verify(jobRepository, never()).save(any());
    }

    @Test
    void legacyAgentWithoutModelsGetsNothingFromSharedPool() {
        // Общий агент-симулятор забирал любую заявку (MetaX C550 × 2) и ронял её с «модель не развёрнута»
        when(authService.authenticate(AUTHORIZATION))
                .thenReturn(StandAgentAuthService.AgentPrincipal.legacyPrincipal());

        assertNull(jobService.getNext(AUTHORIZATION));
        assertNull(jobService.getNext(AUTHORIZATION, java.util.List.of(" ")));

        verify(jobRepository, never()).lockNextQueuedWithoutTarget();
        verify(jobRepository, never()).findQueuedBatch();
        verify(jobRepository, never()).save(any());
    }

    @Test
    void getNextReturnsNullWhenQueueIsEmpty() {
        when(authService.authenticate(AUTHORIZATION))
                .thenReturn(StandAgentAuthService.AgentPrincipal.legacyPrincipal());
        when(jobRepository.findQueuedBatch())
                .thenReturn(java.util.List.of());

        var response = jobService.getNext(AUTHORIZATION, java.util.List.of("test/model"));

        assertNull(response);
        verify(jobRepository, never()).save(any());
    }

    @Test
    void failChangesRunningJobToFailed() {
        StandJob job = createJob(StandJobStatus.RUNNING);

        StandJobFailRequestDto dto = new StandJobFailRequestDto();
        dto.setError("  Ошибка запуска  ");
        dto.setLog("Test log");

        when(authService.authenticate(AUTHORIZATION))
                .thenReturn(StandAgentAuthService.AgentPrincipal.legacyPrincipal());
        when(jobRepository.findById(1L)).thenReturn(java.util.Optional.of(job));

        jobService.fail(1L, AUTHORIZATION, dto);

        assertEquals(StandJobStatus.FAILED, job.getStatus());
        assertEquals("Ошибка запуска", job.getError());
        assertEquals("Test log", job.getLog());
        assertNotNull(job.getFinishedAt());

        verify(jobRepository).save(job);
    }

    @Test
    void failQueuedJobThrowsConflict() {
        StandJob job = createJob(StandJobStatus.QUEUED);

        StandJobFailRequestDto dto = new StandJobFailRequestDto();
        dto.setError("Ошибка");

        when(authService.authenticate(AUTHORIZATION))
                .thenReturn(StandAgentAuthService.AgentPrincipal.legacyPrincipal());
        when(jobRepository.findById(1L)).thenReturn(java.util.Optional.of(job));

        ResponseStatusException exception = assertThrows(
                ResponseStatusException.class,
                () -> jobService.fail(1L, AUTHORIZATION, dto)
        );

        assertEquals(HttpStatus.CONFLICT, exception.getStatusCode());
        assertEquals(StandJobStatus.QUEUED, job.getStatus());

        verify(jobRepository, never()).save(any());
    }

    @Test
    void lateResultChangesJobToFailedAndThrowsConflict() {
        StandJob job = createJob(StandJobStatus.RUNNING);
        job.setStartedAt(OffsetDateTime.now().minusMinutes(16));

        when(authService.authenticate(AUTHORIZATION))
                .thenReturn(StandAgentAuthService.AgentPrincipal.legacyPrincipal());
        when(jobRepository.findById(1L)).thenReturn(java.util.Optional.of(job));

        ResponseStatusException exception = assertThrows(
                ResponseStatusException.class,
                () -> jobService.complete(
                        1L,
                        AUTHORIZATION,
                        (StandJobResultRequestDto) null
                )
        );

        assertEquals(HttpStatus.CONFLICT, exception.getStatusCode());
        assertEquals(StandJobStatus.FAILED, job.getStatus());
        assertEquals("таймаут", job.getError());
        assertNotNull(job.getFinishedAt());

        verify(jobRepository).save(job);
        verifyNoInteractions(benchmarkTestService);
    }

    @Test
    void lateFailRequestAlsoDetectsTimeout() {
        StandJob job = createJob(StandJobStatus.RUNNING);
        job.setStartedAt(OffsetDateTime.now().minusMinutes(16));

        StandJobFailRequestDto dto = new StandJobFailRequestDto();
        dto.setError("Ошибка агента");

        when(authService.authenticate(AUTHORIZATION))
                .thenReturn(StandAgentAuthService.AgentPrincipal.legacyPrincipal());
        when(jobRepository.findById(1L)).thenReturn(java.util.Optional.of(job));

        ResponseStatusException exception = assertThrows(
                ResponseStatusException.class,
                () -> jobService.fail(1L, AUTHORIZATION, dto)
        );

        assertEquals(HttpStatus.CONFLICT, exception.getStatusCode());
        assertEquals(StandJobStatus.FAILED, job.getStatus());
        assertEquals("таймаут", job.getError());

        verify(jobRepository).save(job);
    }

    @Test
    void failTimedOutJobsDelegatesToRepositoryWithDefaultMaxRunThreshold() {
        jobService.failTimedOutJobs();

        var timeoutCaptor =
                org.mockito.ArgumentCaptor.forClass(OffsetDateTime.class);
        var finishedCaptor =
                org.mockito.ArgumentCaptor.forClass(OffsetDateTime.class);

        verify(jobRepository).failTimedOutJobs(
                eq(StandJobStatus.RUNNING),
                eq(StandJobStatus.FAILED),
                timeoutCaptor.capture(),
                finishedCaptor.capture(),
                eq("таймаут")
        );

        OffsetDateTime timeout = timeoutCaptor.getValue();
        OffsetDateTime finishedAt = finishedCaptor.getValue();

        // По умолчанию stand.jobs.max-run-minutes = 45: больше, чем воркер ждёт загрузку модели (20 мин)
        assertEquals(45, java.time.Duration.between(
                timeout,
                finishedAt
        ).toMinutes());

        assertEquals(timeout.getOffset(), finishedAt.getOffset());
    }

    private StandJob createJob(StandJobStatus status) {
        StandJob job = new StandJob();
        job.setId(1L);
        job.setStatus(status);
        job.setCreatedAt(OffsetDateTime.now().minusMinutes(20));
        job.setStartedAt(
                status == StandJobStatus.RUNNING
                        ? OffsetDateTime.now().minusMinutes(5)
                        : null
        );
        return job;
    }

    @Test
    void completeCreatesSimulatorTestAndFinishesJob() throws Exception {
        StandJob job = createJob(StandJobStatus.RUNNING);

        AiModel model = mock(AiModel.class);
        Gpu gpu = mock(Gpu.class);

        when(model.getId()).thenReturn(10L);

        when(gpu.getId()).thenReturn(20L);

        job.setModel(model);
        job.setGpu(gpu);
        job.setGpuCount(2);
        job.setTp(2);
        job.setWeightsPrecision("BF16");
        job.setKvPrecision("BF16");
        job.setInputTokens(2000);
        job.setOutputTokens(500);
        job.setConcurrency(16);
        job.setRequestRate(5.0);

        StandJobResultRequestDto dto = new StandJobResultRequestDto();

        StandJobResultRequestDto.MetricsDto metrics =
                new StandJobResultRequestDto.MetricsDto();

        StandJobResultRequestDto.PercentilesDto ttft =
                new StandJobResultRequestDto.PercentilesDto();
        ttft.setP50(50.0);
        ttft.setP90(60.0);
        ttft.setP99(70.0);

        StandJobResultRequestDto.PercentilesDto tpot =
                new StandJobResultRequestDto.PercentilesDto();
        tpot.setP50(4.0);
        tpot.setP90(5.0);
        tpot.setP99(6.0);

        metrics.setTtftMs(ttft);
        metrics.setTpotMs(tpot);
        metrics.setOutputThroughput(2500.0);
        metrics.setRequestThroughput(5.5);
        metrics.setCompletedRequests(100);
        metrics.setFailedRequests(0);
        metrics.setDurationS(60.0);

        StandJobResultRequestDto.RunDto run =
                new StandJobResultRequestDto.RunDto();

        run.setRuntime("vLLM");
        run.setRuntimeVersion("0.11.0");
        run.setTool("vllm bench serve");
        run.setToolVersion("0.11.0");
        run.setCommand("vllm bench serve ...");
        run.setNumPrompts(100);
        run.setNumWarmups(10);
        run.setStartedAt(OffsetDateTime.now().minusMinutes(2));
        run.setFinishedAt(OffsetDateTime.now().minusMinutes(1));

        dto.setMetrics(metrics);
        dto.setRun(run);

        BenchmarkTestResponseDto test =
                mock(BenchmarkTestResponseDto.class);

        when(test.id()).thenReturn(123L);

        when(authService.authenticate(AUTHORIZATION))
                .thenReturn(StandAgentAuthService.AgentPrincipal.legacyPrincipal());
        when(jobRepository.findById(1L))
                .thenReturn(java.util.Optional.of(job));

        when(benchmarkTestService.createFromStandJob(any()))
                .thenReturn(test);

        when(objectMapper.writeValueAsString(dto))
                .thenReturn("{\"metrics\":{},\"run\":{}}");

        when(jobRepository.save(any(StandJob.class)))
                .thenAnswer(invocation -> invocation.getArgument(0));

        var response = jobService.complete(1L, AUTHORIZATION, dto);

        assertEquals(123L, response.testId());
        assertEquals(StandJobStatus.DONE, job.getStatus());
        assertEquals(123L, job.getTestId());
        assertNotNull(job.getFinishedAt());
        assertNotNull(job.getResultJson());

        ArgumentCaptor<BenchmarkTestRequestDto> captor =
                ArgumentCaptor.forClass(BenchmarkTestRequestDto.class);

        verify(benchmarkTestService).createFromStandJob(captor.capture());

        BenchmarkTestRequestDto testRequest = captor.getValue();

        assertEquals(TestSourceType.SIMULATOR, testRequest.getSourceType());
        assertEquals("stand://jobs/1", testRequest.getSourceUrl());
        assertEquals(10L, testRequest.getModelId());
        assertEquals(20L, testRequest.getGpuId());
        assertEquals(2, testRequest.getGpuCount());
        assertEquals(2000, testRequest.getInputTokens());
        assertEquals(500, testRequest.getOutputTokens());
        assertEquals(50.0, testRequest.getTtftP50Ms());
        assertEquals(6.0, testRequest.getTpotP99Ms());

        verify(jobRepository).save(job);
    }
}