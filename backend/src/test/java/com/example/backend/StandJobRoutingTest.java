package com.example.backend;

import java.time.OffsetDateTime;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import static org.mockito.ArgumentMatchers.any;
import org.mockito.Mock;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.server.ResponseStatusException;

import com.example.backend.config.StandAgentAuthInterceptor;
import com.example.backend.controller.StandJobController;
import com.example.backend.dto.BenchmarkTestRequestDto;
import com.example.backend.dto.BenchmarkTestResponseDto;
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
import com.example.backend.entity.Stand;
import com.example.backend.entity.StandJob;
import com.example.backend.entity.StandJobStatus;
import com.example.backend.entity.StandStatus;
import com.example.backend.entity.TestSourceType;
import com.example.backend.exception.GlobalExceptionHandler;
import com.example.backend.repository.AiModelRepository;
import com.example.backend.repository.BenchmarkTestRepository;
import com.example.backend.repository.CalculationRepository;
import com.example.backend.repository.GpuRepository;
import com.example.backend.repository.ServerPlatformRepository;
import com.example.backend.repository.StandEngineImageRepository;
import com.example.backend.repository.StandJobRepository;
import com.example.backend.repository.StandRegistryRepository;
import com.example.backend.repository.StandRepository;
import com.example.backend.service.BenchmarkTestService;
import com.example.backend.service.StandAgentAuthService;
import com.example.backend.service.StandJobService;
import com.example.backend.service.StandRoutingEngine;
import com.example.backend.service.StandService;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;

@ExtendWith(MockitoExtension.class)
class StandJobRoutingTest {

    @Mock
    private StandJobRepository jobRepository;

    @Mock
    private CalculationRepository calculationRepository;

    @Mock
    private AiModelRepository modelRepository;

    @Mock
    private GpuRepository gpuRepository;

    @Mock
    private ServerPlatformRepository platformRepository;

    @Mock
    private StandRepository standRepository;

    @Mock
    private StandRegistryRepository registryRepository;

    @Mock
    private StandEngineImageRepository imageRepository;

    @Mock
    private BenchmarkTestRepository benchmarkTestRepository;

    @Mock
    private BenchmarkTestService benchmarkTestService;

    @Mock
    private StandAgentAuthService authService;

    private final ObjectMapper objectMapper = JsonMapper.builder().build();

    private StandService standService;
    private StandRoutingEngine routingEngine;
    private StandJobService jobService;

    @BeforeEach
    void setUp() {
        standService = new StandService(
                standRepository,
                registryRepository,
                imageRepository,
                jobRepository,
                gpuRepository,
                platformRepository,
                modelRepository,
                authService
        );
        routingEngine = new StandRoutingEngine(standService);
        jobService = new StandJobService(
                jobRepository,
                calculationRepository,
                modelRepository,
                gpuRepository,
                platformRepository,
                standRepository,
                benchmarkTestRepository,
                benchmarkTestService,
                authService,
                routingEngine,
                objectMapper
        );
    }

    @Test
    void inventoryRefreshIsLimitedToCompatibleIdleHardwareAndBoundedInTime() {
        var gpu = gpu(1L, "H100");
        var model = model(2L, "Qwen", "Qwen/Qwen3-8B");
        var stand = realStand(10L, "4 GPU", gpu, 4, true, Set.of());
        var job = queuedJob(3L, model, gpu, 2, null);
        var now = OffsetDateTime.now();
        job.setCreatedAt(now);
        stand.setSshEnabled(true);
        stand.setSshKnownHostKey("trusted");
        stand.setSshCheckedAt(now.minusSeconds(16));
        assertTrue(routingEngine.awaitingInventory(stand, job, now));
        assertFalse(routingEngine.evaluate(stand, job, List.of(stand), Map.of(), now).eligible());
        assertFalse(routingEngine.awaitingInventory(stand, job, now.plusSeconds(31)));
        stand.setSshCheckedAt(now.minusSeconds(14));
        assertFalse(routingEngine.awaitingInventory(stand, job, now.plusSeconds(10)));
        stand.setApiEnabled(true);
        assertTrue(routingEngine.awaitingInventory(stand, job, now));
        stand.setApiCheckedAt(now);
        assertFalse(routingEngine.awaitingInventory(stand, job, now));
        stand.setApiCheckedAt(null);
        job.setGpuCount(8);
        assertFalse(routingEngine.awaitingInventory(stand, job, now));
        job.setGpuCount(1);
        stand.setAcceptingJobs(false);
        assertFalse(routingEngine.awaitingInventory(stand, job, now));
        stand.setAcceptingJobs(true);
        stand.setGpuBusyUntil(now.plusMinutes(1));
        assertFalse(routingEngine.awaitingInventory(stand, job, now));
    }

    @Test
    void prefersCompleteLocalWeightsOverDownloadingTheSameModel() {
        var gpu = gpu(1L, "H100");
        var model = model(2L, "Qwen", "Qwen/Qwen3-8B");
        var first = realStand(1L, "A", gpu, 4, true, Set.of());
        var second = realStand(2L, "B", gpu, 4, true, Set.of());
        var stands = List.of(first, second);
        for (var stand : stands) {
            stand.setAgentEnabled(false);
            stand.setSshEnabled(true);
            stand.setSshAutoManage(true);
            stand.setSshStatus(com.example.backend.entity.StandChannelStatus.READY);
        }
        var job = queuedJob(3L, model, gpu, 1, null);
        second.setStorageJson("""
                {"models":[{"hfId":"Qwen/Qwen3-8B","complete":true}]}
                """);
        assertEquals(second, routingEngine.selectBestAssignment(job, stands, Map.of(), OffsetDateTime.now()).orElseThrow().stand());
        second.setStorageJson(second.getStorageJson().replace("true", "false"));
        assertEquals(first, routingEngine.selectBestAssignment(job, stands, Map.of(), OffsetDateTime.now()).orElseThrow().stand());
    }

    @Test
    void realGpuStandMatchesGpuCountAndModel() {
        Gpu h100 = gpu(1L, "NVIDIA H100 SXM");
        AiModel llama = model(10L, "Llama 3.3 70B", "meta-llama/Llama-3.3-70B-Instruct");
        Stand realStand = realStand(100L, "H100-Node-1", h100, 4, false, Set.of(llama));
        StandJob job = queuedJob(50L, llama, h100, 4, null);

        when(authService.authenticate("Bearer stnd_real"))
                .thenReturn(StandAgentAuthService.AgentPrincipal.ofStand(realStand));
        when(standRepository.saveAndFlush(realStand)).thenReturn(realStand);
        when(jobRepository.countGroupedByStandAndStatus(StandJobStatus.RUNNING)).thenReturn(List.of());
        when(jobRepository.findQueuedBatch()).thenReturn(List.of(job));
        when(standRepository.findAllByOrderByCreatedAtDescIdDesc()).thenReturn(List.of(realStand));
        when(jobRepository.lockQueuedById(50L)).thenReturn(Optional.of(job));
        when(jobRepository.save(any(StandJob.class))).thenAnswer(inv -> inv.getArgument(0));

        StandAgentJobResponseDto response = jobService.getNext("Bearer stnd_real");

        assertNotNull(response);
        assertEquals(50L, response.id());
        assertEquals(StandJobStatus.RUNNING, job.getStatus());
        assertEquals(realStand, job.getStand());
        assertNotNull(job.getStartedAt());
        assertNotNull(realStand.getLastSeenAt());
        verify(standRepository).saveAndFlush(realStand);
        verify(jobRepository).lockQueuedById(50L);
        verify(jobRepository).save(job);
    }

    @Test
    void realGpuStandSkipsWrongGpuOrInsufficientCardsOrMissingModel() {
        Gpu h100 = gpu(1L, "NVIDIA H100 SXM");
        Gpu a100 = gpu(2L, "NVIDIA A100 80GB");
        AiModel llama70b = model(10L, "Llama 3.3 70B", "meta-llama/Llama-3.3-70B-Instruct");
        AiModel qwen7b = model(11L, "Qwen 2.5 7B", "Qwen/Qwen2.5-7B-Instruct");

        Stand realStand = realStand(100L, "H100-Node-1", h100, 2, false, Set.of(llama70b));

        StandJob wrongGpuJob = queuedJob(1L, llama70b, a100, 2, null);
        StandJob tooManyCardsJob = queuedJob(2L, llama70b, h100, 4, null);
        StandJob missingModelJob = queuedJob(3L, qwen7b, h100, 2, null);
        StandJob matchingJob = queuedJob(4L, llama70b, h100, 2, null);

        when(authService.authenticate("Bearer stnd_real"))
                .thenReturn(StandAgentAuthService.AgentPrincipal.ofStand(realStand));
        when(standRepository.saveAndFlush(realStand)).thenReturn(realStand);
        when(jobRepository.countGroupedByStandAndStatus(StandJobStatus.RUNNING)).thenReturn(List.of());
        when(jobRepository.findQueuedBatch())
                .thenReturn(List.of(wrongGpuJob, tooManyCardsJob, missingModelJob, matchingJob));
        when(standRepository.findAllByOrderByCreatedAtDescIdDesc()).thenReturn(List.of(realStand));
        when(jobRepository.lockQueuedById(4L)).thenReturn(Optional.of(matchingJob));
        when(jobRepository.save(any(StandJob.class))).thenAnswer(inv -> inv.getArgument(0));

        StandAgentJobResponseDto response = jobService.getNext("Bearer stnd_real");

        assertNotNull(response);
        assertEquals(4L, response.id());
        verify(jobRepository, never()).lockQueuedById(1L);
        verify(jobRepository, never()).lockQueuedById(2L);
        verify(jobRepository, never()).lockQueuedById(3L);
        verify(jobRepository).lockQueuedById(4L);
    }

    @Test
    void supportsAllModelsStandTakesAnyModelMatchingGpu() {
        Gpu h100 = gpu(1L, "NVIDIA H100 SXM");
        AiModel anyModel = model(99L, "Mistral Large", "mistralai/Mistral-Large-Instruct");
        Stand stand = realStand(100L, "H100-AllModels", h100, 8, true, Set.of());
        StandJob job = queuedJob(60L, anyModel, h100, 4, null);

        when(authService.authenticate("Bearer stnd_all"))
                .thenReturn(StandAgentAuthService.AgentPrincipal.ofStand(stand));
        when(standRepository.saveAndFlush(stand)).thenReturn(stand);
        when(jobRepository.countGroupedByStandAndStatus(StandJobStatus.RUNNING)).thenReturn(List.of());
        when(jobRepository.findQueuedBatch()).thenReturn(List.of(job));
        when(standRepository.findAllByOrderByCreatedAtDescIdDesc()).thenReturn(List.of(stand));
        when(jobRepository.lockQueuedById(60L)).thenReturn(Optional.of(job));
        when(jobRepository.save(any(StandJob.class))).thenAnswer(inv -> inv.getArgument(0));

        StandAgentJobResponseDto response = jobService.getNext("Bearer stnd_all");

        assertNotNull(response);
        assertEquals(60L, response.id());
        assertEquals(stand, job.getStand());
    }

    @Test
    void targetStandJobOnlyClaimedByTargetStand() {
        Gpu h100 = gpu(1L, "NVIDIA H100 SXM");
        AiModel llama = model(10L, "Llama 3.3 70B", "meta-llama/Llama-3.3-70B-Instruct");
        Stand standA = realStand(101L, "H100-A", h100, 4, true, Set.of());
        Stand standB = realStand(102L, "H100-B", h100, 4, true, Set.of());
        standA.setLastSeenAt(OffsetDateTime.now());
        standB.setLastSeenAt(OffsetDateTime.now());

        StandJob targetedToB = queuedJob(70L, llama, h100, 4, standB);

        when(authService.authenticate("Bearer stnd_a"))
                .thenReturn(StandAgentAuthService.AgentPrincipal.ofStand(standA));
        when(standRepository.saveAndFlush(standA)).thenReturn(standA);
        when(jobRepository.countGroupedByStandAndStatus(StandJobStatus.RUNNING)).thenReturn(List.of());
        when(jobRepository.findQueuedBatch()).thenReturn(List.of(targetedToB));
        when(standRepository.findAllByOrderByCreatedAtDescIdDesc()).thenReturn(List.of(standA, standB));

        assertNull(jobService.getNext("Bearer stnd_a"));
        verify(jobRepository, never()).lockQueuedById(70L);

        when(authService.authenticate("Bearer stnd_b"))
                .thenReturn(StandAgentAuthService.AgentPrincipal.ofStand(standB));
        when(standRepository.saveAndFlush(standB)).thenReturn(standB);
        when(jobRepository.lockQueuedById(70L)).thenReturn(Optional.of(targetedToB));
        when(jobRepository.save(any(StandJob.class))).thenAnswer(inv -> inv.getArgument(0));

        StandAgentJobResponseDto claimedByB = jobService.getNext("Bearer stnd_b");
        assertNotNull(claimedByB);
        assertEquals(70L, claimedByB.id());
        assertEquals(standB, targetedToB.getStand());
    }

    @Test
    void simulatorYieldsWhenOnlineRealGpuStandCanHandleJob() {
        Gpu h100 = gpu(1L, "NVIDIA H100 SXM");
        AiModel llama = model(10L, "Llama 3.3 70B", "meta-llama/Llama-3.3-70B-Instruct");

        Stand realStand = realStand(101L, "H100-Real", h100, 4, true, Set.of());
        realStand.setLastSeenAt(OffsetDateTime.now().minusSeconds(5));
        Stand simStand = simulatorStand(201L, "Sim-Stand", true, Set.of());
        StandJob job = queuedJob(80L, llama, h100, 4, null);

        when(authService.authenticate("Bearer stnd_sim"))
                .thenReturn(StandAgentAuthService.AgentPrincipal.ofStand(simStand));
        when(standRepository.saveAndFlush(simStand)).thenReturn(simStand);
        when(jobRepository.countGroupedByStandAndStatus(StandJobStatus.RUNNING)).thenReturn(List.of());
        when(jobRepository.findQueuedBatch()).thenReturn(List.of(job));
        when(standRepository.findAllByOrderByCreatedAtDescIdDesc()).thenReturn(List.of(realStand, simStand));

        // 1. Real GPU stand is ONLINE and accepting -> simulator yields (204)
        assertNull(jobService.getNext("Bearer stnd_sim"));
        verify(jobRepository, never()).lockQueuedById(80L);

        // 2. Real GPU stand goes OFFLINE -> simulator claims job
        realStand.setLastSeenAt(OffsetDateTime.now().minusSeconds(90));
        when(jobRepository.lockQueuedById(80L)).thenReturn(Optional.of(job));
        when(jobRepository.save(any(StandJob.class))).thenAnswer(inv -> inv.getArgument(0));

        StandAgentJobResponseDto claimedWhenOffline = jobService.getNext("Bearer stnd_sim");
        assertNotNull(claimedWhenOffline);
        assertEquals(80L, claimedWhenOffline.id());
        assertEquals(simStand, job.getStand());

        // 3. Reset job, make real GPU stand ONLINE but PAUSED -> simulator claims job
        job.setStatus(StandJobStatus.QUEUED);
        job.setStand(null);
        job.setStartedAt(null);
        realStand.setLastSeenAt(OffsetDateTime.now().minusSeconds(5));
        realStand.setAcceptingJobs(false);

        StandAgentJobResponseDto claimedWhenPaused = jobService.getNext("Bearer stnd_sim");
        assertNotNull(claimedWhenPaused);
        assertEquals(80L, claimedWhenPaused.id());
    }

    @Test
    void busierStandYieldsToLessLoadedOnlineEligiblePeer() {
        Gpu h100 = gpu(1L, "NVIDIA H100 SXM");
        AiModel llama = model(10L, "Llama 3.3 70B", "meta-llama/Llama-3.3-70B-Instruct");

        Stand standA = realStand(101L, "H100-A", h100, 4, true, Set.of());
        standA.setMaxConcurrentJobs(2);
        standA.setLastSeenAt(OffsetDateTime.now().minusSeconds(2));

        Stand standB = realStand(102L, "H100-B", h100, 4, true, Set.of());
        standB.setMaxConcurrentJobs(2);
        standB.setLastSeenAt(OffsetDateTime.now().minusSeconds(2));

        StandJob job = queuedJob(90L, llama, h100, 4, null);

        when(standRepository.findAllByOrderByCreatedAtDescIdDesc()).thenReturn(List.of(standA, standB));
        when(jobRepository.countGroupedByStandAndStatus(StandJobStatus.RUNNING))
                .thenReturn(List.<Object[]>of(new Object[]{101L, 1L}));
        when(jobRepository.findQueuedBatch()).thenReturn(List.of(job));

        // Stand A has 1 running job, Stand B has 0 running jobs -> Stand A yields
        when(authService.authenticate("Bearer stnd_a"))
                .thenReturn(StandAgentAuthService.AgentPrincipal.ofStand(standA));
        when(standRepository.saveAndFlush(standA)).thenReturn(standA);

        assertNull(jobService.getNext("Bearer stnd_a"));
        verify(jobRepository, never()).lockQueuedById(90L);

        // Stand B has 0 running jobs (equal to min) -> Stand B claims
        when(authService.authenticate("Bearer stnd_b"))
                .thenReturn(StandAgentAuthService.AgentPrincipal.ofStand(standB));
        when(standRepository.saveAndFlush(standB)).thenReturn(standB);
        when(jobRepository.lockQueuedById(90L)).thenReturn(Optional.of(job));
        when(jobRepository.save(any(StandJob.class))).thenAnswer(inv -> inv.getArgument(0));

        StandAgentJobResponseDto claimedByB = jobService.getNext("Bearer stnd_b");
        assertNotNull(claimedByB);
        assertEquals(90L, claimedByB.id());
        assertEquals(standB, job.getStand());
    }

    @Test
    void pausedStandUpdatesLastSeenAndReturnsNull() {
        Gpu h100 = gpu(1L, "NVIDIA H100 SXM");
        Stand pausedStand = realStand(101L, "H100-Paused", h100, 4, true, Set.of());
        pausedStand.setAcceptingJobs(false);
        pausedStand.setLastSeenAt(null);

        when(authService.authenticate("Bearer stnd_paused"))
                .thenReturn(StandAgentAuthService.AgentPrincipal.ofStand(pausedStand));
        when(standRepository.saveAndFlush(pausedStand)).thenReturn(pausedStand);

        StandAgentJobResponseDto result = jobService.getNext("Bearer stnd_paused");

        assertNull(result);
        assertNotNull(pausedStand.getLastSeenAt());
        verify(standRepository).saveAndFlush(pausedStand);
        verify(jobRepository, never()).findQueuedBatch();
        verify(jobRepository, never()).lockQueuedById(any());
    }

    @Test
    void completeFromRealStandCreatesOurServiceBenchmarkAndRejectsForeignStand() throws Exception {
        Gpu h100 = gpu(1L, "NVIDIA H100 SXM");
        AiModel llama = model(10L, "Llama 3.3 70B", "meta-llama/Llama-3.3-70B-Instruct");
        Stand ownerStand = realStand(101L, "H100-Owner", h100, 4, true, Set.of());
        Stand foreignStand = realStand(102L, "H100-Foreign", h100, 4, true, Set.of());

        StandJob job = queuedJob(500L, llama, h100, 4, null);
        job.setStatus(StandJobStatus.RUNNING);
        job.setStartedAt(OffsetDateTime.now().minusMinutes(2));
        job.setStand(ownerStand);

        StandJobResultRequestDto resultDto = validResultRequest();

        when(jobRepository.findById(500L)).thenReturn(Optional.of(job));

        // Foreign stand receives 403 Forbidden
        when(authService.authenticate("Bearer stnd_foreign"))
                .thenReturn(StandAgentAuthService.AgentPrincipal.ofStand(foreignStand));

        ResponseStatusException forbidden = assertThrows(
                ResponseStatusException.class,
                () -> jobService.complete(500L, "Bearer stnd_foreign", resultDto)
        );
        assertEquals(HttpStatus.FORBIDDEN, forbidden.getStatusCode());
        verifyNoInteractions(benchmarkTestService);

        // Also check fail() rejects foreign stand with 403 Forbidden
        StandJobFailRequestDto failDto = new StandJobFailRequestDto();
        failDto.setError("some error");
        ResponseStatusException failForbidden = assertThrows(
                ResponseStatusException.class,
                () -> jobService.fail(500L, "Bearer stnd_foreign", failDto)
        );
        assertEquals(HttpStatus.FORBIDDEN, failForbidden.getStatusCode());

        // Owner stand succeeds and creates OUR_SERVICE benchmark
        when(authService.authenticate("Bearer stnd_owner"))
                .thenReturn(StandAgentAuthService.AgentPrincipal.ofStand(ownerStand));
        BenchmarkTestResponseDto createdTest = mock(BenchmarkTestResponseDto.class);
        when(createdTest.id()).thenReturn(900L);
        when(benchmarkTestService.createFromStandJob(any())).thenReturn(createdTest);
        when(jobRepository.save(any(StandJob.class))).thenAnswer(inv -> inv.getArgument(0));

        StandJobResultResponseDto result = jobService.complete(500L, "Bearer stnd_owner", resultDto);

        assertEquals(900L, result.testId());
        assertEquals(StandJobStatus.DONE, job.getStatus());

        ArgumentCaptor<BenchmarkTestRequestDto> captor = ArgumentCaptor.forClass(BenchmarkTestRequestDto.class);
        verify(benchmarkTestService).createFromStandJob(captor.capture());
        assertEquals(TestSourceType.OUR_SERVICE, captor.getValue().getSourceType());

        StandJobResponseDto responseDto = jobService.getById(500L);
        assertEquals(TestSourceType.OUR_SERVICE, responseDto.sourceType());
        assertNotNull(responseDto.stand());
        assertEquals(101L, responseDto.stand().id());
        assertEquals("H100-Owner", responseDto.stand().name());
    }

    @Test
    void completeFromSimulatorStandCreatesSimulatorBenchmark() {
        Gpu h100 = gpu(1L, "NVIDIA H100 SXM");
        AiModel llama = model(10L, "Llama 3.3 70B", "meta-llama/Llama-3.3-70B-Instruct");
        Stand simStand = simulatorStand(201L, "Sim-1", true, Set.of());

        StandJob job = queuedJob(501L, llama, h100, 4, null);
        job.setStatus(StandJobStatus.RUNNING);
        job.setStartedAt(OffsetDateTime.now().minusMinutes(1));
        job.setStand(simStand);

        when(authService.authenticate("Bearer stnd_sim"))
                .thenReturn(StandAgentAuthService.AgentPrincipal.ofStand(simStand));
        when(jobRepository.findById(501L)).thenReturn(Optional.of(job));

        BenchmarkTestResponseDto createdTest = mock(BenchmarkTestResponseDto.class);
        when(createdTest.id()).thenReturn(901L);
        when(benchmarkTestService.createFromStandJob(any())).thenReturn(createdTest);
        when(jobRepository.save(any(StandJob.class))).thenAnswer(inv -> inv.getArgument(0));

        StandJobResultResponseDto result = jobService.complete(501L, "Bearer stnd_sim", validResultRequest());

        assertEquals(901L, result.testId());
        ArgumentCaptor<BenchmarkTestRequestDto> captor = ArgumentCaptor.forClass(BenchmarkTestRequestDto.class);
        verify(benchmarkTestService).createFromStandJob(captor.capture());
        assertEquals(TestSourceType.SIMULATOR, captor.getValue().getSourceType());

        StandJobResponseDto responseDto = jobService.getById(501L);
        assertEquals(TestSourceType.SIMULATOR, responseDto.sourceType());
    }

    @Test
    void deletedStandJobPreservesOurServiceSourceTypeFromBenchmarkTest() {
        Gpu h100 = gpu(1L, "NVIDIA H100 SXM");
        AiModel llama = model(10L, "Llama 3.3 70B", "meta-llama/Llama-3.3-70B-Instruct");

        StandJob ourDeletedStandJob = queuedJob(701L, llama, h100, 4, null);
        ourDeletedStandJob.setStatus(StandJobStatus.DONE);
        ourDeletedStandJob.setStand(null);
        ourDeletedStandJob.setTestId(9001L);

        StandJob simDeletedStandJob = queuedJob(702L, llama, h100, 4, null);
        simDeletedStandJob.setStatus(StandJobStatus.DONE);
        simDeletedStandJob.setStand(null);
        simDeletedStandJob.setTestId(9002L);

        StandJob orphanTestJob = queuedJob(703L, llama, h100, 4, null);
        orphanTestJob.setStatus(StandJobStatus.DONE);
        orphanTestJob.setStand(null);
        orphanTestJob.setTestId(9003L);

        StandJob queuedWithoutTest = queuedJob(704L, llama, h100, 4, null);

        BenchmarkTest ourTest = new BenchmarkTest();
        ourTest.setId(9001L);
        ourTest.setSourceType(TestSourceType.OUR_SERVICE);

        BenchmarkTest simTest = new BenchmarkTest();
        simTest.setId(9002L);
        simTest.setSourceType(TestSourceType.SIMULATOR);

        when(jobRepository.findRecent(org.mockito.ArgumentMatchers.any()))
                .thenReturn(List.of(ourDeletedStandJob, simDeletedStandJob, orphanTestJob, queuedWithoutTest));
        when(benchmarkTestRepository.findAllById(List.of(9001L, 9002L, 9003L)))
                .thenReturn(List.of(ourTest, simTest));

        List<StandJobResponseDto> allJobs = jobService.getAll();
        assertEquals(4, allJobs.size());
        assertEquals(TestSourceType.OUR_SERVICE, allJobs.get(0).sourceType());
        assertNull(allJobs.get(0).stand());
        assertEquals(TestSourceType.SIMULATOR, allJobs.get(1).sourceType());
        assertEquals(TestSourceType.SIMULATOR, allJobs.get(2).sourceType());
        assertNull(allJobs.get(3).sourceType());

        when(jobRepository.findById(701L)).thenReturn(Optional.of(ourDeletedStandJob));
        when(benchmarkTestRepository.findById(9001L)).thenReturn(Optional.of(ourTest));
        StandJobResponseDto singleOur = jobService.getById(701L);
        assertEquals(TestSourceType.OUR_SERVICE, singleOur.sourceType());

        when(jobRepository.findById(703L)).thenReturn(Optional.of(orphanTestJob));
        when(benchmarkTestRepository.findById(9003L)).thenReturn(Optional.empty());
        StandJobResponseDto singleMissing = jobService.getById(703L);
        assertEquals(TestSourceType.SIMULATOR, singleMissing.sourceType());
    }

    @Test
    void routingDiagnosticRanksEligibleRealBeforeSimulatorAndExplainsRejections() throws Exception {
        OffsetDateTime now = OffsetDateTime.now();
        Gpu h100 = gpu(1L, "NVIDIA H100 SXM");
        Gpu a100 = gpu(2L, "NVIDIA A100 80GB");
        AiModel llama = model(10L, "Llama 3.3 70B", "meta-llama/Llama-3.3-70B-Instruct");

        StandJob job = queuedJob(600L, llama, h100, 4, null);

        // Eligible real GPU (2 running out of 4)
        Stand realBusy = realStand(1L, "H100-Busy", h100, 4, true, Set.of());
        realBusy.setMaxConcurrentJobs(4);
        realBusy.setLastSeenAt(now.minusSeconds(5));

        // Eligible real GPU (0 running out of 2) -> least loaded, only one eligible
        Stand realFree = realStand(2L, "H100-Free", h100, 4, true, Set.of());
        realFree.setMaxConcurrentJobs(2);
        realFree.setLastSeenAt(now.minusSeconds(5));

        // Paused stand
        Stand paused = realStand(3L, "H100-Paused", h100, 4, true, Set.of());
        paused.setAcceptingJobs(false);
        paused.setLastSeenAt(now.minusSeconds(5));

        // Wrong GPU
        Stand wrongGpu = realStand(4L, "A100-Node", a100, 4, true, Set.of());
        wrongGpu.setLastSeenAt(now.minusSeconds(5));

        // Insufficient cards
        Stand tooFewCards = realStand(5L, "H100-Small", h100, 2, true, Set.of());
        tooFewCards.setLastSeenAt(now.minusSeconds(5));

        // Missing model
        Stand noModel = realStand(6L, "H100-EmptyModels", h100, 4, false, Set.of());
        noModel.setLastSeenAt(now.minusSeconds(5));

        // Offline stand
        Stand offline = realStand(7L, "H100-Offline", h100, 4, true, Set.of());
        offline.setLastSeenAt(now.minusMinutes(5));

        // Simulator yields to live real GPU
        Stand simulator = simulatorStand(8L, "Sim-Node", true, Set.of());
        simulator.setLastSeenAt(now.minusSeconds(5));

        when(jobRepository.findById(600L)).thenReturn(Optional.of(job));
        when(standRepository.findAllByOrderByCreatedAtDescIdDesc()).thenReturn(List.of(
                simulator, offline, noModel, tooFewCards, wrongGpu, paused, realBusy, realFree
        ));
        when(jobRepository.countGroupedByStandAndStatus(StandJobStatus.RUNNING))
                .thenReturn(List.<Object[]>of(new Object[]{1L, 1L}));

        StandJobRoutingResponseDto routing = jobService.getRouting(600L);

        assertEquals(600L, routing.jobId());
        assertEquals(StandJobStatus.QUEUED, routing.status());
        assertEquals(8, routing.stands().size());

        // First candidate must be the eligible real GPU stand
        StandJobRoutingResponseDto.StandCandidateDto first = routing.stands().get(0);
        assertEquals(2L, first.standId());
        assertTrue(first.eligible());
        assertFalse(first.isSimulator());
        assertTrue(first.reason().contains("H100"));

        // Verify all Russian rejection reasons are clear and accurate
        Map<Long, StandJobRoutingResponseDto.StandCandidateDto> byId = routing.stands().stream()
                .collect(java.util.stream.Collectors.toMap(
                        StandJobRoutingResponseDto.StandCandidateDto::standId,
                        c -> c
                ));

        assertFalse(byId.get(1L).eligible());
        assertTrue(
                byId.get(1L).reason().contains("занят")
                        || byId.get(1L).reason().contains("менее загруженный")
        );

        assertFalse(byId.get(3L).eligible());
        assertTrue(byId.get(3L).reason().contains("паузе"));

        assertFalse(byId.get(4L).eligible());
        assertTrue(byId.get(4L).reason().contains("Другой GPU"));

        assertFalse(byId.get(5L).eligible());
        assertTrue(byId.get(5L).reason().contains("Недостаточно карт"));

        assertFalse(byId.get(6L).eligible());
        assertTrue(byId.get(6L).reason().contains("Нет модели"));

        assertFalse(byId.get(7L).eligible());
        assertEquals(StandStatus.OFFLINE, byId.get(7L).status());
        assertTrue(byId.get(7L).reason().toLowerCase().contains("офлайн"));

        assertFalse(byId.get(8L).eligible());
        assertTrue(byId.get(8L).isSimulator());
        assertTrue(byId.get(8L).reason().contains("реальный GPU"));

        // Also test rankStands directly when real GPU is offline -> eligible real/sim ordering
        offline.setLastSeenAt(now.minusMinutes(5));
        List<StandJobRoutingResponseDto.StandCandidateDto> rankedWithSimEligible = routingEngine.rankStands(
                job,
                List.of(simulator, realFree, offline),
                Map.of(),
                now
        );
        assertEquals(2L, rankedWithSimEligible.get(0).standId());
        assertTrue(rankedWithSimEligible.get(0).eligible());

        List<StandJobRoutingResponseDto.StandCandidateDto> simOnlyEligible = routingEngine.rankStands(
                job,
                List.of(offline, simulator),
                Map.of(),
                now
        );
        assertEquals(8L, simOnlyEligible.get(0).standId());
        assertTrue(simOnlyEligible.get(0).eligible());
        assertEquals("Симулятор (резерв)", simOnlyEligible.get(0).reason());

        // Pre-flight ruling check: Jackson serializes "isSimulator", NOT "simulator"
        JsonNode json = objectMapper.readTree(objectMapper.writeValueAsString(routing));
        JsonNode simNode = null;
        for (JsonNode item : json.get("stands")) {
            if (item.get("standId").asLong() == 8L) {
                simNode = item;
                break;
            }
        }
        assertNotNull(simNode);
        assertTrue(simNode.has("isSimulator"));
        assertTrue(simNode.get("isSimulator").asBoolean());
        assertFalse(simNode.has("simulator"));
    }

    @Test
    void createJobWithoutCalculationIdAndWithTargetStandSucceeds() {
        Gpu h100 = gpu(1L, "NVIDIA H100 SXM");
        AiModel llama = model(10L, "Llama 3.3 70B", "meta-llama/Llama-3.3-70B-Instruct");
        Stand targetStand = realStand(42L, "H100-Target", h100, 8, true, Set.of());

        StandJobCreateRequestDto dto = new StandJobCreateRequestDto();
        dto.setCalculationId(null);
        dto.setTargetStandId(42L);

        var variant = new StandJobCreateRequestDto.VariantDto();
        var modelDto = new StandJobCreateRequestDto.ModelDto();
        modelDto.setId(10L);
        var gpuDto = new StandJobCreateRequestDto.GpuDto();
        gpuDto.setId(1L);
        variant.setModel(modelDto);
        variant.setGpu(gpuDto);
        variant.setGpuCount(4);
        variant.setTp(4);
        variant.setWeightsPrecision("FP16");
        variant.setKvPrecision("FP16");
        dto.setVariant(variant);

        var load = new StandJobCreateRequestDto.LoadDto();
        load.setInputTokens(1024);
        load.setOutputTokens(256);
        load.setConcurrency(8);
        load.setRequestRate(4.0);
        dto.setLoad(load);

        when(standRepository.findById(42L)).thenReturn(Optional.of(targetStand));
        when(modelRepository.findById(10L)).thenReturn(Optional.of(llama));
        when(gpuRepository.findById(1L)).thenReturn(Optional.of(h100));
        when(jobRepository.save(any(StandJob.class))).thenAnswer(inv -> {
            StandJob saved = inv.getArgument(0);
            saved.setId(777L);
            return saved;
        });

        StandJobResponseDto response = jobService.create(dto);

        assertEquals(777L, response.id());
        assertNull(response.calculationId());
        assertEquals(StandJobStatus.QUEUED, response.status());
        assertNull(response.stand());
        assertNotNull(response.targetStand());
        assertEquals(42L, response.targetStand().id());
        assertEquals("H100-Target", response.targetStand().name());

        ArgumentCaptor<StandJob> savedJob = ArgumentCaptor.forClass(StandJob.class);
        org.mockito.Mockito.verify(jobRepository).save(savedJob.capture());
        when(jobRepository.findActiveSameVariant(any(), any(), any(), any(), any(), any()))
                .thenReturn(List.of(savedJob.getValue()));
        ResponseStatusException duplicate = assertThrows(ResponseStatusException.class, () -> jobService.create(dto));
        assertEquals(409, duplicate.getStatusCode().value());
        load.setInputTokens(2048);
        assertEquals(StandJobStatus.QUEUED, jobService.create(dto).status());
        assertNull(response.sourceType());
        verifyNoInteractions(calculationRepository);
    }

    @Test
    void createJobRejectsModelNotRunningOnEngineOnlyStand() {
        Gpu rtx = gpu(1L, "GeForce RTX 4090");
        AiModel qwen3 = model(10L, "Qwen3-8B", "Qwen/Qwen3-8B");
        Stand engineOnly = new Stand();
        engineOnly.setId(42L);
        engineOnly.setName("Vast 4090");
        engineOnly.setGpu(rtx);
        engineOnly.setGpuCount(1);
        engineOnly.setSupportsAllModels(true);
        engineOnly.setAgentEnabled(false);
        engineOnly.setApiEnabled(true);
        engineOnly.setApiDiscoveredModels("[\"Qwen/Qwen3.5-9B\"]");

        StandJobCreateRequestDto dto = new StandJobCreateRequestDto();
        dto.setTargetStandId(42L);
        var variant = new StandJobCreateRequestDto.VariantDto();
        var modelDto = new StandJobCreateRequestDto.ModelDto();
        modelDto.setId(10L);
        var gpuDto = new StandJobCreateRequestDto.GpuDto();
        gpuDto.setId(1L);
        variant.setModel(modelDto);
        variant.setGpu(gpuDto);
        variant.setGpuCount(1);
        variant.setTp(1);
        variant.setWeightsPrecision("BF16");
        variant.setKvPrecision("BF16");
        dto.setVariant(variant);
        var load = new StandJobCreateRequestDto.LoadDto();
        load.setInputTokens(1024);
        load.setOutputTokens(256);
        load.setConcurrency(8);
        dto.setLoad(load);

        when(standRepository.findById(42L)).thenReturn(Optional.of(engineOnly));
        when(modelRepository.findById(10L)).thenReturn(Optional.of(qwen3));

        ResponseStatusException error = assertThrows(ResponseStatusException.class, () -> jobService.create(dto));
        assertEquals(HttpStatus.CONFLICT, error.getStatusCode());
        assertTrue(error.getReason().contains("Qwen/Qwen3.5-9B"));
        verify(jobRepository, never()).save(any());

        // Запущенную модель – можно
        assertNull(routingEngine.engineOnlyModelProblem(engineOnly, model(11L, "Qwen3.5-9B", "qwen/qwen3.5-9b")));
        // С SSH сервис скачает сам – не ограничиваем
        engineOnly.setSshEnabled(true);
        assertNull(routingEngine.engineOnlyModelProblem(engineOnly, qwen3));
    }

    @Test
    void controllerEndpointsExposeRoutingStandFilterAndJsonContract() throws Exception {
        StandJobService mockJobService = mock(StandJobService.class);
        StandAgentAuthService mockAuthService = mock(StandAgentAuthService.class);

        StandJobController controller = new StandJobController(mockJobService);
        StandAgentAuthInterceptor interceptor = new StandAgentAuthInterceptor(mockAuthService);

        MockMvc mockMvc = MockMvcBuilders.standaloneSetup(controller)
                .setControllerAdvice(new GlobalExceptionHandler())
                .addInterceptors(interceptor)
                .build();

        StandJobResponseDto jobDto = new StandJobResponseDto(
                10L,
                null,
                StandJobStatus.QUEUED,
                OffsetDateTime.now(),
                null,
                null,
                null,
                null,
                null,
                new StandJobResponseDto.StandRefDto(42L, "H100-Target"),
                null,
                new StandJobResponseDto.VariantDto(
                        new StandJobResponseDto.ModelDto(1L, "Llama 3", "meta-llama/Llama-3"),
                        new StandJobResponseDto.GpuDto(2L, "H100"),
                        4,
                        null,
                        4,
                        "FP16",
                        "FP16",
                        null
                ),
                new StandJobResponseDto.LoadDto(1024, 256, 8, null, null, null, null, null, null, null, null, null)
        );

        when(mockJobService.create(any(StandJobCreateRequestDto.class))).thenReturn(jobDto);
        when(mockJobService.getAll(42L, StandJobService.DEFAULT_JOBS_LIMIT)).thenReturn(List.of(jobDto));
        when(mockJobService.getRouting(10L)).thenReturn(new StandJobRoutingResponseDto(
                10L,
                StandJobStatus.QUEUED,
                List.of(new StandJobRoutingResponseDto.StandCandidateDto(
                        42L, "H100-Target", StandStatus.ONLINE, false, true, 0L, 1, true, "4× H100"
                ))
        ));

        mockMvc.perform(post("/stand/jobs")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "targetStandId": 42,
                                  "variant": {
                                    "model": {"id": 1},
                                    "gpu": {"id": 2},
                                    "gpuCount": 4,
                                    "tp": 4,
                                    "weightsPrecision": "FP16",
                                    "kvPrecision": "FP16"
                                  },
                                  "load": {
                                    "inputTokens": 1024,
                                    "outputTokens": 256,
                                    "concurrency": 8
                                  }
                                }
                                """))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.id").value(10))
                .andExpect(jsonPath("$.targetStand.id").value(42));

        mockMvc.perform(get("/stand/jobs").param("standId", "42"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].id").value(10));

        mockMvc.perform(get("/stand/jobs/10/routing"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.jobId").value(10))
                .andExpect(jsonPath("$.stands[0].isSimulator").value(false))
                .andExpect(jsonPath("$.stands[0].eligible").value(true));

        when(mockJobService.getNext("Bearer stnd_empty", null)).thenReturn(null);
        when(mockAuthService.authenticate("Bearer stnd_empty"))
                .thenReturn(StandAgentAuthService.AgentPrincipal.legacyPrincipal());
        mockMvc.perform(get("/stand/jobs/next")
                        .header("Authorization", "Bearer stnd_empty"))
                .andExpect(status().isNoContent());

        when(mockAuthService.authenticate("Bearer stnd_foreign"))
                .thenReturn(StandAgentAuthService.AgentPrincipal.legacyPrincipal());
        when(mockJobService.complete(any(), any(), any()))
                .thenThrow(new ResponseStatusException(HttpStatus.FORBIDDEN, "Заявка выполняется другим стендом"));
        mockMvc.perform(post("/stand/jobs/10/result")
                        .header("Authorization", "Bearer stnd_foreign")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(validResultRequest())))
                .andExpect(status().isForbidden());
    }

    @Test
    void getNextSkipsJobLockedByPeerAndGetAllFiltersByStand() {
        Gpu h100 = gpu(1L, "NVIDIA H100 SXM");
        AiModel llama = model(10L, "Llama 3.3 70B", "meta-llama/Llama-3.3-70B-Instruct");
        Stand realStand = realStand(101L, "H100-Node", h100, 4, true, Set.of());

        StandJob racedJob = queuedJob(1L, llama, h100, 4, null);
        StandJob secondJob = queuedJob(2L, llama, h100, 4, null);
        Calculation calc = new Calculation();
        calc.setId(55L);
        secondJob.setCalculation(calc);

        when(authService.authenticate("Bearer stnd_real"))
                .thenReturn(StandAgentAuthService.AgentPrincipal.ofStand(realStand));
        when(standRepository.saveAndFlush(realStand)).thenReturn(realStand);
        when(jobRepository.countGroupedByStandAndStatus(StandJobStatus.RUNNING)).thenReturn(List.of());
        when(jobRepository.findQueuedBatch()).thenReturn(List.of(racedJob, secondJob));
        when(standRepository.findAllByOrderByCreatedAtDescIdDesc()).thenReturn(List.of(realStand));
        when(jobRepository.lockQueuedById(1L)).thenReturn(Optional.empty());
        when(jobRepository.lockQueuedById(2L)).thenReturn(Optional.of(secondJob));
        when(jobRepository.save(any(StandJob.class))).thenAnswer(inv -> inv.getArgument(0));

        StandAgentJobResponseDto claimed = jobService.getNext("Bearer stnd_real");
        assertNotNull(claimed);
        assertEquals(2L, claimed.id());

        when(jobRepository.findRecentForStand(org.mockito.ArgumentMatchers.eq(101L), org.mockito.ArgumentMatchers.any())).thenReturn(List.of(secondJob));
        List<StandJobResponseDto> filtered = jobService.getAll(101L);
        assertEquals(1, filtered.size());
        assertEquals(55L, filtered.get(0).calculationId());
        assertEquals(TestSourceType.OUR_SERVICE, filtered.get(0).sourceType());
    }

    @Test
    void benchmarkTestServiceCreateFromStandJobPreservesOurServiceAndDefaultsSimulator() {
        BenchmarkTestRepository testRepo = mock(BenchmarkTestRepository.class);
        BenchmarkTestService realTestService = new BenchmarkTestService(
                testRepo, modelRepository, gpuRepository, platformRepository, objectMapper,
                mock(jakarta.validation.Validator.class)
        );
        Gpu h100 = gpu(1L, "NVIDIA H100 SXM");
        AiModel llama = model(10L, "Llama 3.3 70B", "meta-llama/Llama-3.3-70B-Instruct");
        when(modelRepository.findById(10L)).thenReturn(Optional.of(llama));
        when(gpuRepository.findById(1L)).thenReturn(Optional.of(h100));
        when(testRepo.save(any(BenchmarkTest.class))).thenAnswer(inv -> {
            BenchmarkTest saved = inv.getArgument(0);
            saved.setId(999L);
            return saved;
        });

        BenchmarkTestRequestDto ourReq = new BenchmarkTestRequestDto();
        ourReq.setModelId(10L);
        ourReq.setGpuId(1L);
        ourReq.setGpuCount(4);
        ourReq.setTp(4);
        ourReq.setRuntime("vLLM");
        ourReq.setRuntimeVersion("0.11.0");
        ourReq.setWeightsPrecision("FP16");
        ourReq.setKvPrecision("FP16");
        ourReq.setInputTokens(1024);
        ourReq.setOutputTokens(256);
        ourReq.setConcurrency(8);
        ourReq.setNumRequests(100);
        ourReq.setTtftP50Ms(50.0);
        ourReq.setTtftP90Ms(60.0);
        ourReq.setTtftP99Ms(70.0);
        ourReq.setTpotP50Ms(4.0);
        ourReq.setTpotP90Ms(5.0);
        ourReq.setTpotP99Ms(6.0);
        ourReq.setOutputThroughput(2500.0);
        ourReq.setRequestThroughput(5.5);
        ourReq.setSourceType(TestSourceType.OUR_SERVICE);
        ourReq.setSourceUrl("stand://jobs/1");
        ourReq.setMeasuredAt(OffsetDateTime.now());

        var ourSaved = realTestService.createFromStandJob(ourReq);
        assertEquals(TestSourceType.OUR_SERVICE, ourSaved.sourceType());

        ourReq.setSourceType(null);
        ourReq.setSourceUrl(null);
        var defaultSaved = realTestService.createFromStandJob(ourReq);
        assertEquals(TestSourceType.SIMULATOR, defaultSaved.sourceType());
        assertEquals("stand://jobs/unknown", defaultSaved.sourceUrl());
    }

    private Gpu gpu(Long id, String name) {
        Gpu gpu = new Gpu();
        gpu.setId(id);
        gpu.setName(name);
        return gpu;
    }

    private AiModel model(Long id, String name, String hfId) {
        AiModel model = new AiModel();
        model.setId(id);
        model.setName(name);
        model.setHfId(hfId);
        return model;
    }

    private Stand realStand(
            Long id,
            String name,
            Gpu gpu,
            int gpuCount,
            boolean supportsAllModels,
            Set<AiModel> models
    ) {
        Stand stand = new Stand();
        stand.setId(id);
        stand.setName(name);
        stand.setHost("10.0.0." + id);
        stand.setSimulator(false);
        stand.setAcceptingJobs(true);
        stand.setMaxConcurrentJobs(1);
        stand.setGpu(gpu);
        stand.setGpuCount(gpuCount);
        stand.setSupportsAllModels(supportsAllModels);
        stand.setModels(new LinkedHashSet<>(models));
        stand.setLastSeenAt(OffsetDateTime.now());
        stand.setCreatedAt(OffsetDateTime.now().minusDays(1));
        return stand;
    }

    private Stand simulatorStand(Long id, String name, boolean supportsAllModels, Set<AiModel> models) {
        Stand stand = new Stand();
        stand.setId(id);
        stand.setName(name);
        stand.setHost("sim-" + id);
        stand.setSimulator(true);
        stand.setAcceptingJobs(true);
        stand.setMaxConcurrentJobs(1);
        stand.setGpu(null);
        stand.setGpuCount(0);
        stand.setSupportsAllModels(supportsAllModels);
        stand.setModels(new LinkedHashSet<>(models));
        stand.setLastSeenAt(OffsetDateTime.now());
        stand.setCreatedAt(OffsetDateTime.now().minusDays(1));
        return stand;
    }

    private StandJob queuedJob(Long id, AiModel model, Gpu gpu, int gpuCount, Stand targetStand) {
        StandJob job = new StandJob();
        job.setId(id);
        job.setModel(model);
        job.setGpu(gpu);
        job.setGpuCount(gpuCount);
        job.setTp(gpuCount);
        job.setWeightsPrecision("FP16");
        job.setKvPrecision("FP16");
        job.setInputTokens(1024);
        job.setOutputTokens(256);
        job.setConcurrency(8);
        job.setStatus(StandJobStatus.QUEUED);
        job.setTargetStand(targetStand);
        job.setCreatedAt(OffsetDateTime.now().minusMinutes(5));
        return job;
    }

    private StandJobResultRequestDto validResultRequest() {
        StandJobResultRequestDto dto = new StandJobResultRequestDto();

        var metrics = new StandJobResultRequestDto.MetricsDto();
        var ttft = new StandJobResultRequestDto.PercentilesDto();
        ttft.setP50(50.0);
        ttft.setP90(60.0);
        ttft.setP99(70.0);
        var tpot = new StandJobResultRequestDto.PercentilesDto();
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

        var run = new StandJobResultRequestDto.RunDto();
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
        return dto;
    }
}
