package com.example.backend;

import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import static org.mockito.ArgumentMatchers.any;
import org.mockito.Mock;
import static org.mockito.Mockito.when;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.server.ResponseStatusException;

import com.example.backend.dto.CalculationRequestDto;
import com.example.backend.dto.StandRequestDto;
import com.example.backend.entity.AiModel;
import com.example.backend.entity.BenchmarkTest;
import com.example.backend.entity.Gpu;
import com.example.backend.entity.Stand;
import com.example.backend.entity.StandChannelStatus;
import com.example.backend.entity.StandExecutorType;
import com.example.backend.entity.StandJob;
import com.example.backend.entity.StandJobStatus;
import com.example.backend.entity.StandOnboardingMode;
import com.example.backend.entity.StandVerificationLevel;
import com.example.backend.entity.TestSourceType;
import com.example.backend.repository.AiModelRepository;
import com.example.backend.repository.BenchmarkTestRepository;
import com.example.backend.repository.CalculationRepository;
import com.example.backend.repository.GpuRepository;
import com.example.backend.repository.ServerPlatformRepository;
import com.example.backend.repository.StandEngineImageRepository;
import com.example.backend.repository.StandJobRepository;
import com.example.backend.repository.StandRegistryRepository;
import com.example.backend.repository.StandRepository;
import com.example.backend.service.BenchmarkCalibrationService;
import com.example.backend.service.BenchmarkTestService;
import com.example.backend.service.SecretCryptoService;
import com.example.backend.service.SsrfGuard;
import com.example.backend.service.StandAgentAuthService;
import com.example.backend.service.StandJobService;
import com.example.backend.service.StandRoutingEngine;
import com.example.backend.service.StandService;

import tools.jackson.databind.json.JsonMapper;

@ExtendWith(MockitoExtension.class)
class StandSchedulerAndSecurityTest {

    @Mock
    private StandRepository standRepository;
    @Mock
    private StandRegistryRepository registryRepository;
    @Mock
    private StandEngineImageRepository imageRepository;
    @Mock
    private StandJobRepository jobRepository;
    @Mock
    private GpuRepository gpuRepository;
    @Mock
    private ServerPlatformRepository platformRepository;
    @Mock
    private AiModelRepository modelRepository;
    @Mock
    private StandAgentAuthService authService;
    @Mock
    private CalculationRepository calculationRepository;
    @Mock
    private BenchmarkTestRepository benchmarkTestRepository;
    @Mock
    private BenchmarkTestService benchmarkTestService;

    @Test
    void secretCryptoEncryptsAndDecryptsWithRandomIv() {
        SecretCryptoService crypto = new SecretCryptoService("super-strong-test-key-123456");
        String secret = "-----BEGIN OPENSSH PRIVATE KEY-----\nabc123\n-----END OPENSSH PRIVATE KEY-----";

        String enc1 = crypto.encrypt(secret);
        String enc2 = crypto.encrypt(secret);

        assertNotNull(enc1);
        assertTrue(enc1.startsWith("enc:v1:"));
        assertNotEquals(enc1, enc2);
        assertEquals(secret, crypto.decrypt(enc1));
        assertEquals(secret, crypto.decrypt(enc2));
    }

    @Test
    void ssrfGuardBlocksMetadataLoopbackInternalAndOptionInjection() {
        SsrfGuard guard = new SsrfGuard("sim-llama-8b.stand,llm-sim");

        assertThrows(ResponseStatusException.class, () -> guard.validateApiUrl("http://169.254.169.254/latest/meta-data"));
        assertThrows(ResponseStatusException.class, () -> guard.validateApiUrl("http://127.0.0.1:8080/api"));
        assertThrows(ResponseStatusException.class, () -> guard.validateApiUrl("http://backend:8080/api"));
        assertThrows(ResponseStatusException.class, () -> guard.validateApiUrl("http://10.43.0.1:443"));
        assertThrows(ResponseStatusException.class, () -> guard.validateApiUrl("file:///etc/passwd"));
        assertThrows(ResponseStatusException.class, () -> guard.validateSshHost("-oProxyCommand=id"));
        assertThrows(ResponseStatusException.class, () -> guard.validateSshUser("-root"));

        assertEquals("http://sim-llama-8b.stand:8000", guard.validateApiUrl("http://sim-llama-8b.stand:8000/"));
        assertEquals("http://llm-sim:8000", guard.validateApiUrl("http://llm-sim:8000"));
        assertEquals("10.10.20.30", guard.validateSshHost("10.10.20.30"));
    }

    @Test
    void calibrationExcludesUnverifiedApiAndSimulatorTests() {
        BenchmarkCalibrationService calibration = new BenchmarkCalibrationService();

        AiModel model = new AiModel();
        model.setId(1L);
        model.setName("Llama 8B");
        model.setParamsMrd(8.0);
        model.setActiveParamsMrd(8.0);

        Gpu gpu = new Gpu();
        gpu.setId(1L);
        gpu.setName("H100");
        gpu.setTflopsFp16(989.0);
        gpu.setMemoryBandwidthTbS(3.35);

        BenchmarkTest unverified = new BenchmarkTest();
        unverified.setId(10L);
        unverified.setModel(model);
        unverified.setGpu(gpu);
        unverified.setTp(1);
        unverified.setWeightsPrecision("BF16");
        unverified.setKvPrecision("BF16");
        unverified.setInputTokens(1024);
        unverified.setOutputTokens(256);
        unverified.setConcurrency(8);
        unverified.setTtftP99Ms(42.0);
        unverified.setTpotP99Ms(5.0);
        unverified.setSourceType(TestSourceType.UNVERIFIED_API);
        unverified.setMeasuredAt(OffsetDateTime.now());

        CalculationRequestDto req = new CalculationRequestDto(
                CalculationRequestDto.Scenario.NEW_SELECTION,
                new CalculationRequestDto.ModelInput(1L, "Llama 8B", new BigDecimal("8.0"), 32, 32, 8, 128, 8192),
                "BF16",
                "BF16",
                new CalculationRequestDto.LoadInput(
                        1024, 256, 1280, 8, 8,
                        new BigDecimal("1.0"), new BigDecimal("50.0"), new BigDecimal("5.0")
                ),
                null,
                1L,
                null,
                null,
                "tester",
                null
        );

        var result = calibration.calibrate(
                model, gpu, req, 1, List.of(unverified), new BigDecimal("50"), new BigDecimal("10")
        );
        assertEquals("Оценка", result.ttftLevel());
        assertTrue(result.usedTests().isEmpty());
    }

    @Test
    void routingPrioritizesHotVerifiedGpuAndBlocksOccupiedOrCleaningStand() {
        StandService standService = new StandService(
                standRepository, registryRepository, imageRepository, jobRepository,
                gpuRepository, platformRepository, modelRepository, authService
        );
        StandRoutingEngine engine = new StandRoutingEngine(standService);

        AiModel model = new AiModel();
        model.setId(1L);
        model.setName("Llama 3.1 8B");
        model.setHfId("meta-llama/Llama-3.1-8B-Instruct");

        Gpu gpu = new Gpu();
        gpu.setId(1L);
        gpu.setName("H100 SXM");

        StandJob job = new StandJob();
        job.setId(100L);
        job.setModel(model);
        job.setGpu(gpu);
        job.setGpuCount(1);
        job.setTp(1);

        OffsetDateTime now = OffsetDateTime.now();

        Stand hotApiGpu = new Stand();
        hotApiGpu.setId(1L);
        hotApiGpu.setName("GPU-Hot-API");
        hotApiGpu.setGpu(gpu);
        hotApiGpu.setGpuCount(1);
        hotApiGpu.setVerificationLevel(StandVerificationLevel.VERIFIED_GPU);
        hotApiGpu.setAgentEnabled(false);
        hotApiGpu.setApiEnabled(true);
        hotApiGpu.setApiStatus(StandChannelStatus.READY);
        hotApiGpu.setApiDiscoveredModels("[\"meta-llama/Llama-3.1-8B-Instruct\"]");
        hotApiGpu.setModels(Set.of(model));

        Stand sshGpu = new Stand();
        sshGpu.setId(2L);
        sshGpu.setName("GPU-SSH-Container");
        sshGpu.setGpu(gpu);
        sshGpu.setGpuCount(1);
        sshGpu.setVerificationLevel(StandVerificationLevel.VERIFIED_GPU);
        sshGpu.setAgentEnabled(false);
        sshGpu.setSshEnabled(true);
        sshGpu.setSshIsContainer(true);
        sshGpu.setSshStatus(StandChannelStatus.READY);
        sshGpu.setSupportsAllModels(true);

        Stand unverifiedApi = new Stand();
        unverifiedApi.setId(3L);
        unverifiedApi.setName("External-API");
        unverifiedApi.setGpu(gpu);
        unverifiedApi.setGpuCount(1);
        unverifiedApi.setVerificationLevel(StandVerificationLevel.UNVERIFIED_API);
        unverifiedApi.setAgentEnabled(false);
        unverifiedApi.setApiEnabled(true);
        unverifiedApi.setApiStatus(StandChannelStatus.READY);
        unverifiedApi.setApiDiscoveredModels("[\"meta-llama/Llama-3.1-8B-Instruct\"]");

        var choice1 = engine.selectBestAssignment(job, List.of(unverifiedApi, sshGpu, hotApiGpu), Map.of(), now);
        assertTrue(choice1.isPresent());
        assertEquals(1L, choice1.get().stand().getId());
        assertEquals(StandExecutorType.HTTP_API, choice1.get().executor());

        // Если горячий стенд занят, планировщик выбирает свободный SSH GPU-контейнер (не unverified API)
        var choice2 = engine.selectBestAssignment(job, List.of(unverifiedApi, sshGpu, hotApiGpu), Map.of(1L, 1L), now);
        assertTrue(choice2.isPresent());
        assertEquals(2L, choice2.get().stand().getId());
        assertEquals(StandExecutorType.SSH, choice2.get().executor());

        // Если SSH-стенд на очистке (cleanupRequired = true), он не получает новые заявки
        sshGpu.setCleanupRequired(true);
        var decisionCleanup = engine.evaluate(sshGpu, job, List.of(sshGpu), Map.of(), now);
        assertFalse(decisionCleanup.eligible());
        assertTrue(decisionCleanup.reason().contains("очистк"));
    }

    @Test
    void cancelTransitionsRunningToCancellingAndAssignedToCancelled() {
        StandService standService = new StandService(
                standRepository, registryRepository, imageRepository, jobRepository,
                gpuRepository, platformRepository, modelRepository, authService
        );
        StandRoutingEngine routingEngine = new StandRoutingEngine(standService);
        StandJobService jobService = new StandJobService(
                jobRepository, calculationRepository, modelRepository, gpuRepository,
                platformRepository, standRepository, benchmarkTestRepository,
                benchmarkTestService, authService, routingEngine, JsonMapper.builder().build()
        );

        StandJob runningJob = new StandJob();
        runningJob.setId(50L);
        runningJob.setStatus(StandJobStatus.RUNNING);
        when(jobRepository.findById(50L)).thenReturn(Optional.of(runningJob));
        when(jobRepository.save(any(StandJob.class))).thenAnswer(inv -> inv.getArgument(0));

        jobService.cancel(50L);
        assertEquals(StandJobStatus.CANCELLING, runningJob.getStatus());
        assertNotNull(runningJob.getCancelRequestedAt());

        StandJob assignedJob = new StandJob();
        assignedJob.setId(51L);
        assignedJob.setStatus(StandJobStatus.ASSIGNED);
        when(jobRepository.findById(51L)).thenReturn(Optional.of(assignedJob));

        jobService.cancel(51L);
        assertEquals(StandJobStatus.CANCELLED, assignedJob.getStatus());
        assertNotNull(assignedJob.getFinishedAt());
    }

    @Test
    void standUpdateRejectsUnsafeDockerArgsAndBlocksNonAdminOnActiveStand() {
        StandService standService = new StandService(
                standRepository, registryRepository, imageRepository, jobRepository,
                gpuRepository, platformRepository, modelRepository, authService
        );

        Gpu gpu = new Gpu();
        gpu.setId(1L);
        gpu.setName("MetaX C550");

        Stand draftStand = new Stand();
        draftStand.setId(10L);
        draftStand.setName("Draft Stand");
        draftStand.setHost("10.10.20.30");
        draftStand.setDraft(true);
        draftStand.setGpu(gpu);
        draftStand.setGpuCount(1);

        when(standRepository.findWithDetailsById(10L)).thenReturn(Optional.of(draftStand));
        when(standRepository.existsByNameIgnoreCaseAndIdNot(any(), any())).thenReturn(false);
        when(gpuRepository.findById(1L)).thenReturn(Optional.of(gpu));
        when(standRepository.save(any(Stand.class))).thenAnswer(inv -> inv.getArgument(0));

        StandRequestDto badCacheDto = new StandRequestDto();
        badCacheDto.setName("Draft Stand");
        badCacheDto.setHost("10.10.20.30");
        badCacheDto.setGpuId(1L);
        badCacheDto.setGpuCount(1);
        badCacheDto.setOnboardingMode(StandOnboardingMode.SSH_HOST);
        badCacheDto.setSshEnabled(true);
        badCacheDto.setSshHfCacheDir("/tmp:/host:rw");

        ResponseStatusException badDirEx = assertThrows(
                ResponseStatusException.class,
                () -> standService.update(10L, badCacheDto)
        );
        assertEquals(HttpStatus.BAD_REQUEST, badDirEx.getStatusCode());

        StandRequestDto badContainerDto = new StandRequestDto();
        badContainerDto.setName("Draft Stand");
        badContainerDto.setHost("10.10.20.30");
        badContainerDto.setGpuId(1L);
        badContainerDto.setGpuCount(1);
        badContainerDto.setOnboardingMode(StandOnboardingMode.SSH_HOST);
        badContainerDto.setSshEnabled(true);
        badContainerDto.setSshEngineContainer("--privileged");

        ResponseStatusException badContainerEx = assertThrows(
                ResponseStatusException.class,
                () -> standService.update(10L, badContainerDto)
        );
        assertEquals(HttpStatus.BAD_REQUEST, badContainerEx.getStatusCode());

        Stand activeStand = new Stand();
        activeStand.setId(11L);
        activeStand.setName("Active Stand");
        activeStand.setHost("10.10.20.31");
        activeStand.setDraft(false);
        activeStand.setGpu(gpu);
        activeStand.setGpuCount(1);

        when(standRepository.findWithDetailsById(11L)).thenReturn(Optional.of(activeStand));
        when(standRepository.findById(11L)).thenReturn(Optional.of(activeStand));

        StandRequestDto validFinishDto = new StandRequestDto();
        validFinishDto.setName("User Stand");
        validFinishDto.setHost("10.10.20.30");
        validFinishDto.setGpuId(1L);
        validFinishDto.setGpuCount(1);
        validFinishDto.setDraft(false);
        validFinishDto.setOnboardingMode(StandOnboardingMode.SSH_HOST);
        validFinishDto.setSshEnabled(true);
        validFinishDto.setSshHfCacheDir("$HOME/.cache/huggingface");
        validFinishDto.setSshEngineContainer("ai-configurator-engine");

        try {
            SecurityContextHolder.getContext().setAuthentication(
                    new UsernamePasswordAuthenticationToken(
                            "regular-user",
                            "pw",
                            List.of(new SimpleGrantedAuthority("ROLE_USER"))
                    )
            );
            // USER может завершить настройку черновика...
            var finished = standService.update(10L, validFinishDto);
            assertFalse(finished.draft());

            // ...но не может изменять или удалять уже активный стенд
            ResponseStatusException forbiddenUpdate = assertThrows(
                    ResponseStatusException.class,
                    () -> standService.update(11L, validFinishDto)
            );
            assertEquals(HttpStatus.FORBIDDEN, forbiddenUpdate.getStatusCode());

            ResponseStatusException forbiddenDelete = assertThrows(
                    ResponseStatusException.class,
                    () -> standService.delete(11L)
            );
            assertEquals(HttpStatus.FORBIDDEN, forbiddenDelete.getStatusCode());
        } finally {
            SecurityContextHolder.clearContext();
        }
    }
}
