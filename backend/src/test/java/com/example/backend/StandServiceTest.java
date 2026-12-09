package com.example.backend;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.Optional;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import static org.mockito.ArgumentMatchers.any;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.test.web.servlet.MockMvc;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.server.ResponseStatusException;

import com.example.backend.config.StandAgentAuthInterceptor;
import com.example.backend.controller.StandController;
import com.example.backend.dto.StandCreatedResponseDto;
import com.example.backend.dto.StandEngineImageRequestDto;
import com.example.backend.dto.StandEngineImageResponseDto;
import com.example.backend.dto.StandHeartbeatRequestDto;
import com.example.backend.dto.StandHeartbeatResponseDto;
import com.example.backend.dto.StandRegistryRequestDto;
import com.example.backend.dto.StandRegistryResponseDto;
import com.example.backend.dto.StandRequestDto;
import com.example.backend.dto.StandResponseDto;
import com.example.backend.dto.StandTokenResponseDto;
import com.example.backend.entity.AiModel;
import com.example.backend.entity.Gpu;
import com.example.backend.entity.ServerPlatform;
import com.example.backend.entity.Stand;
import com.example.backend.entity.StandEngineImage;
import com.example.backend.entity.StandEngineImageKind;
import com.example.backend.entity.StandJobStatus;
import com.example.backend.entity.StandRegistry;
import com.example.backend.entity.StandStatus;
import com.example.backend.exception.GlobalExceptionHandler;
import com.example.backend.repository.AiModelRepository;
import com.example.backend.repository.GpuRepository;
import com.example.backend.repository.ServerPlatformRepository;
import com.example.backend.repository.StandEngineImageRepository;
import com.example.backend.repository.StandJobRepository;
import com.example.backend.repository.StandRegistryRepository;
import com.example.backend.repository.StandRepository;
import com.example.backend.service.StandAgentAuthService;
import com.example.backend.service.StandService;
import com.example.backend.service.StandTokenUtil;

import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;
import tools.jackson.databind.json.JsonMapper;

@ExtendWith(MockitoExtension.class)
class StandServiceTest {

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

    @InjectMocks
    private StandService standService;

    @Test
    void createGeneratesTokenHashesItAndReturnsPlaintextOnce() {
        Gpu gpu = new Gpu();
        gpu.setId(5L);
        gpu.setName("NVIDIA H100 SXM");

        ServerPlatform platform = new ServerPlatform();
        platform.setId(7L);
        platform.setName("HGX H100");

        StandRegistry registry = new StandRegistry();
        registry.setId(1L);
        registry.setName("Docker Hub");
        registry.setDomain("docker.io");

        StandEngineImage image = new StandEngineImage();
        image.setId(3L);
        image.setRegistry(registry);
        image.setName("vllm/vllm-openai");
        image.setTag("latest");
        image.setKind(StandEngineImageKind.GPU);
        image.setCreatedAt(OffsetDateTime.now());

        AiModel model = new AiModel();
        model.setId(10L);
        model.setName("Llama 3.3 70B");
        model.setHfId("meta-llama/Llama-3.3-70B-Instruct");

        StandRequestDto dto = new StandRequestDto();
        dto.setName("GPU Stand 01");
        dto.setHost("10.0.0.15");
        dto.setSimulator(false);
        dto.setGpuId(5L);
        dto.setGpuCount(4);
        dto.setPlatformId(7L);
        dto.setEngineImageId(3L);
        dto.setMaxConcurrentJobs(2);
        dto.setModelIds(List.of(10L));

        when(standRepository.existsByNameIgnoreCase("GPU Stand 01")).thenReturn(false);
        when(gpuRepository.findById(5L)).thenReturn(Optional.of(gpu));
        when(platformRepository.findById(7L)).thenReturn(Optional.of(platform));
        when(imageRepository.findById(3L)).thenReturn(Optional.of(image));
        when(modelRepository.findAllById(Set.of(10L))).thenReturn(List.of(model));
        when(standRepository.save(any(Stand.class))).thenAnswer(invocation -> {
            Stand s = invocation.getArgument(0);
            s.setId(42L);
            return s;
        });

        StandCreatedResponseDto result = standService.create(dto);

        assertEquals(42L, result.id());
        assertEquals(StandStatus.CONNECTING, result.status());
        assertFalse(result.isSimulator());
        assertNotNull(result.agentToken());
        assertTrue(result.agentToken().startsWith("stnd_"));
        assertTrue(result.tokenPrefix().startsWith("stnd_"));
        assertEquals(10, result.tokenPrefix().length());
        assertEquals(result.agentToken().substring(0, 10), result.tokenPrefix());
        assertEquals("docker.io/vllm/vllm-openai:latest", result.engineImage().fullImage());

        var captor = org.mockito.ArgumentCaptor.forClass(Stand.class);
        verify(standRepository).save(captor.capture());
        Stand saved = captor.getValue();

        assertNotNull(saved.getTokenHash());
        assertEquals(64, saved.getTokenHash().length());
        assertEquals(StandTokenUtil.sha256Hex(result.agentToken()), saved.getTokenHash());
        assertNotEquals(result.agentToken(), saved.getTokenHash());
    }

    @Test
    void createRealStandWithoutGpuThrowsBadRequest() {
        StandRequestDto dto = new StandRequestDto();
        dto.setName("Broken Stand");
        dto.setHost("10.0.0.16");
        dto.setSimulator(false);
        dto.setGpuId(null);
        dto.setGpuCount(1);

        when(standRepository.existsByNameIgnoreCase("Broken Stand")).thenReturn(false);

        ResponseStatusException exception = assertThrows(
                ResponseStatusException.class,
                () -> standService.create(dto)
        );

        assertEquals(HttpStatus.BAD_REQUEST, exception.getStatusCode());
        verify(standRepository, never()).save(any());
    }

    @Test
    void rotateTokenReplacesHashAndReturnsNewToken() {
        Stand stand = new Stand();
        stand.setId(11L);
        stand.setName("Stand 11");
        stand.setHost("10.0.0.11");
        stand.setTokenHash("0".repeat(64));
        stand.setTokenPrefix("stnd_00000");

        when(standRepository.findWithDetailsById(11L)).thenReturn(Optional.of(stand));
        when(standRepository.save(any(Stand.class))).thenAnswer(invocation -> invocation.getArgument(0));

        StandTokenResponseDto response = standService.rotateToken(11L);

        assertEquals(11L, response.standId());
        assertNotNull(response.agentToken());
        assertTrue(response.agentToken().startsWith("stnd_"));
        assertEquals(response.agentToken().substring(0, 10), response.tokenPrefix());
        assertNotEquals("0".repeat(64), stand.getTokenHash());
        assertEquals(StandTokenUtil.sha256Hex(response.agentToken()), stand.getTokenHash());
        assertEquals(response.tokenPrefix(), stand.getTokenPrefix());
        verify(standRepository).save(stand);
    }

    @Test
    void deleteStandWithRunningJobsThrowsConflict() {
        Stand stand = new Stand();
        stand.setId(9L);
        stand.setName("Busy Stand");

        when(standRepository.findById(9L)).thenReturn(Optional.of(stand));
        when(jobRepository.countByStandIdAndStatus(9L, StandJobStatus.RUNNING)).thenReturn(1L);

        ResponseStatusException exception = assertThrows(
                ResponseStatusException.class,
                () -> standService.delete(9L)
        );

        assertEquals(HttpStatus.CONFLICT, exception.getStatusCode());
        verify(standRepository, never()).delete(any());
    }

    @Test
    void heartbeatUpdatesLastSeenRuntimeAndSyncsModelsByHfId() {
        Stand stand = new Stand();
        stand.setId(15L);
        stand.setName("GPU Stand 15");
        stand.setAcceptingJobs(true);

        AiModel oldModel = new AiModel();
        oldModel.setId(1L);
        oldModel.setName("Old Model");
        oldModel.setHfId("org/old");
        stand.getModels().add(oldModel);

        AiModel matchedModel = new AiModel();
        matchedModel.setId(2L);
        matchedModel.setName("Llama 3.3 70B");
        matchedModel.setHfId("meta-llama/Llama-3.3-70B-Instruct");

        StandHeartbeatRequestDto dto = new StandHeartbeatRequestDto();
        dto.setRuntime("vLLM");
        dto.setRuntimeVersion("0.11.0");
        dto.setAgentVersion("1.1.0");
        dto.setSyncModels(true);
        dto.setModelHfIds(List.of("META-LLAMA/Llama-3.3-70B-Instruct", "unknown/model"));

        when(authService.authenticate("Bearer stnd_secret"))
                .thenReturn(new StandAgentAuthService.AgentPrincipal(stand, false));
        when(modelRepository.findAllByHfIdIgnoreCase("META-LLAMA/Llama-3.3-70B-Instruct"))
                .thenReturn(List.of(matchedModel));
        when(modelRepository.findAllByHfIdIgnoreCase("unknown/model"))
                .thenReturn(List.of());
        when(standRepository.save(any(Stand.class))).thenAnswer(invocation -> invocation.getArgument(0));

        StandHeartbeatResponseDto response = standService.heartbeat("Bearer stnd_secret", dto);

        assertEquals(15L, response.standId());
        assertEquals("ONLINE", response.status());
        assertTrue(response.acceptingJobs());
        assertEquals(1, response.syncedModelsCount());

        assertNotNull(stand.getLastSeenAt());
        assertEquals("vLLM", stand.getRuntime());
        assertEquals("0.11.0", stand.getRuntimeVersion());
        assertEquals("1.1.0", stand.getAgentVersion());
        assertEquals(Set.of(matchedModel), stand.getModels());
        verify(standRepository).save(stand);
    }

    @Test
    void heartbeatSyncsAllModelsWhenMultipleModelsShareSameHfId() {
        Stand stand = new Stand();
        stand.setId(16L);
        stand.setName("GPU Stand 16");
        stand.setAcceptingJobs(true);

        AiModel firstVariant = new AiModel();
        firstVariant.setId(10L);
        firstVariant.setName("Qwen 3 32B (FP16)");
        firstVariant.setHfId("Qwen/Qwen3-32B");

        AiModel secondVariant = new AiModel();
        secondVariant.setId(11L);
        secondVariant.setName("Qwen 3 32B (AWQ)");
        secondVariant.setHfId("Qwen/Qwen3-32B");

        StandHeartbeatRequestDto dto = new StandHeartbeatRequestDto();
        dto.setSyncModels(true);
        dto.setModelHfIds(List.of("Qwen/Qwen3-32B"));

        when(authService.authenticate("Bearer stnd_dup"))
                .thenReturn(new StandAgentAuthService.AgentPrincipal(stand, false));
        when(modelRepository.findAllByHfIdIgnoreCase("Qwen/Qwen3-32B"))
                .thenReturn(List.of(firstVariant, secondVariant));
        when(standRepository.save(any(Stand.class))).thenAnswer(invocation -> invocation.getArgument(0));

        StandHeartbeatResponseDto response = standService.heartbeat("Bearer stnd_dup", dto);

        assertEquals(16L, response.standId());
        assertEquals("ONLINE", response.status());
        assertEquals(2, response.syncedModelsCount());
        assertEquals(Set.of(firstVariant, secondVariant), stand.getModels());
        verify(standRepository).save(stand);
    }

    @Test
    void registryForImageIsFoundByDomainEvenWithoutCatalogImage() {
        StandRegistry registry = new StandRegistry();
        registry.setId(9L);
        registry.setDomain("registry.t1gpu.eu.cc");
        when(registryRepository.findFirstByDomainIgnoreCase("registry.t1gpu.eu.cc"))
                .thenReturn(Optional.of(registry));

        assertEquals(registry, standService.findRegistryForImage(
                "registry.t1gpu.eu.cc/t1camp/vllm-metax:0.28.0-maca"));
        assertNull(standService.findRegistryForImage("bad ref with spaces"));
        assertNull(standService.findRegistryForImage(null));
    }

    @Test
    void deleteRegistryRemovesItsImagesAndKeepsRefOnStands() {
        StandRegistry registry = new StandRegistry();
        registry.setId(3L);
        registry.setName("Private Registry");
        registry.setDomain("registry.internal");

        StandEngineImage image = new StandEngineImage();
        image.setId(7L);
        image.setRegistry(registry);
        image.setName("team/vllm");
        image.setTag("1.0");

        Stand stand = new Stand();
        stand.setEngineImage(image);

        when(registryRepository.findById(3L)).thenReturn(Optional.of(registry));
        when(imageRepository.findAllByRegistryId(3L)).thenReturn(List.of(image));
        when(standRepository.findAllByEngineImageIdIn(any())).thenReturn(List.of(stand));

        standService.deleteRegistry(3L);

        assertNull(stand.getEngineImage());
        assertEquals("registry.internal/team/vllm:1.0", stand.getEngineImageRef());
        verify(imageRepository).deleteAll(List.of(image));
        verify(registryRepository).delete(registry);
    }

    @Test
    void agentAuthResolvesPersonalTokenAndFallsBackToLegacyToken() {
        StandAgentAuthService realAuthService = new StandAgentAuthService(standRepository);
        ReflectionTestUtils.setField(realAuthService, "legacyAgentToken", "legacy-secret-token");

        String personalToken = StandTokenUtil.generateToken();
        String personalHash = StandTokenUtil.sha256Hex(personalToken);

        Stand stand = new Stand();
        stand.setId(77L);
        stand.setName("Personal Stand");
        stand.setTokenHash(personalHash);

        when(standRepository.findByTokenHash(personalHash)).thenReturn(Optional.of(stand));
        when(standRepository.findByTokenHash(StandTokenUtil.sha256Hex("legacy-secret-token")))
                .thenReturn(Optional.empty());
        when(standRepository.findByTokenHash(StandTokenUtil.sha256Hex("invalid-token")))
                .thenReturn(Optional.empty());

        StandAgentAuthService.AgentPrincipal personalPrincipal =
                realAuthService.authenticate("Bearer " + personalToken);
        assertFalse(personalPrincipal.legacy());
        assertEquals(stand, personalPrincipal.stand());

        StandAgentAuthService.AgentPrincipal legacyPrincipal =
                realAuthService.authenticate("Bearer legacy-secret-token");
        assertTrue(legacyPrincipal.legacy());
        assertNull(legacyPrincipal.stand());

        ResponseStatusException invalidEx = assertThrows(
                ResponseStatusException.class,
                () -> realAuthService.authenticate("Bearer invalid-token")
        );
        assertEquals(HttpStatus.UNAUTHORIZED, invalidEx.getStatusCode());

        ResponseStatusException missingEx = assertThrows(
                ResponseStatusException.class,
                () -> realAuthService.authenticate(null)
        );
        assertEquals(HttpStatus.UNAUTHORIZED, missingEx.getStatusCode());
    }

    @Test
    void computeStatusRespectsOnlineThreshold() {
        OffsetDateTime now = OffsetDateTime.parse("2026-12-06T12:00:00Z");
        Stand stand = new Stand();

        stand.setLastSeenAt(null);
        assertEquals(StandStatus.CONNECTING, standService.computeStatus(stand, now));

        stand.setLastSeenAt(now.minusSeconds(29));
        assertEquals(StandStatus.ONLINE, standService.computeStatus(stand, now));

        stand.setLastSeenAt(now.minusSeconds(30));
        assertEquals(StandStatus.OFFLINE, standService.computeStatus(stand, now));

        stand.setLastSeenAt(now.minusSeconds(45));
        assertEquals(StandStatus.OFFLINE, standService.computeStatus(stand, now));
    }

    @Test
    void getAllUsesGroupedJobCountsWithoutNPlusOne() {
        Stand stand1 = new Stand();
        stand1.setId(1L);
        stand1.setName("Stand 1");
        stand1.setHost("host1");
        stand1.setSimulator(true);
        stand1.setAcceptingJobs(true);
        stand1.setMaxConcurrentJobs(1);
        stand1.setGpuCount(0);
        stand1.setTokenPrefix("stnd_11111");
        stand1.setCreatedAt(OffsetDateTime.now());

        Stand stand2 = new Stand();
        stand2.setId(2L);
        stand2.setName("Stand 2");
        stand2.setHost("host2");
        stand2.setSimulator(false);
        stand2.setAcceptingJobs(true);
        stand2.setMaxConcurrentJobs(2);
        stand2.setGpuCount(4);
        stand2.setTokenPrefix("stnd_22222");
        stand2.setLastSeenAt(OffsetDateTime.now());
        stand2.setCreatedAt(OffsetDateTime.now());

        when(standRepository.findAllByOrderByCreatedAtDescIdDesc()).thenReturn(List.of(stand2, stand1));
        when(jobRepository.countGroupedByStandAndStatus(StandJobStatus.RUNNING))
                .thenReturn(List.<Object[]>of(new Object[]{2L, 3L}));
        when(jobRepository.countGroupedByStandAndStatus(StandJobStatus.DONE))
                .thenReturn(List.<Object[]>of(new Object[]{1L, 5L}, new Object[]{2L, 7L}));

        List<StandResponseDto> result = standService.getAll();

        assertEquals(2, result.size());
        assertEquals(3L, result.get(0).runningJobsCount());
        assertEquals(7L, result.get(0).completedJobsCount());
        assertEquals(0L, result.get(1).runningJobsCount());
        assertEquals(5L, result.get(1).completedJobsCount());

        verify(jobRepository, never()).countByStandIdAndStatus(any(), any());
    }

    @Test
    void registryResponseNeverExposesPasswordAndJsonUsesIsSimulatorKey() throws Exception {
        StandRegistryRequestDto regReq = new StandRegistryRequestDto();
        regReq.setName("Corp Harbor");
        regReq.setDomain("harbor.corp.local");
        regReq.setUsername("robot$ci");
        regReq.setPassword("super-secret-password");

        when(registryRepository.existsByDomainIgnoreCase("harbor.corp.local")).thenReturn(false);
        when(registryRepository.save(any(StandRegistry.class))).thenAnswer(invocation -> {
            StandRegistry r = invocation.getArgument(0);
            r.setId(5L);
            return r;
        });

        StandRegistryResponseDto regRes = standService.createRegistry(regReq);
        assertTrue(regRes.hasPassword());

        ObjectMapper mapper = JsonMapper.builder().build();
        JsonNode regJson = mapper.readTree(mapper.writeValueAsString(regRes));
        assertTrue(regJson.get("hasPassword").asBoolean());
        assertNull(regJson.get("password"));

        StandResponseDto standDto = new StandResponseDto(
                1L,
                "Sim Stand",
                "localhost",
                StandStatus.ONLINE,
                true,
                true,
                1,
                true,
                null,
                0,
                null,
                null,
                (StandEngineImageResponseDto) null,
                null,
                "vLLM",
                "0.11.0",
                "1.1.0",
                List.of(),
                "stnd_abcde",
                OffsetDateTime.now(),
                0L,
                0L,
                null,
                OffsetDateTime.now()
        );
        JsonNode standJson = mapper.readTree(mapper.writeValueAsString(standDto));
        assertTrue(standJson.has("isSimulator"));
        assertTrue(standJson.get("isSimulator").asBoolean());
        assertFalse(standJson.has("simulator"));

        StandCreatedResponseDto createdDto = StandCreatedResponseDto.from(standDto, "stnd_secret");
        JsonNode createdJson = mapper.readTree(mapper.writeValueAsString(createdDto));
        assertTrue(createdJson.has("isSimulator"));
        assertTrue(createdJson.get("isSimulator").asBoolean());
        assertFalse(createdJson.has("simulator"));

        StandRequestDto parsedReq = mapper.readValue(
                "{\"name\":\"Sim\",\"host\":\"localhost\",\"isSimulator\":true}",
                StandRequestDto.class
        );
        assertTrue(parsedReq.isSimulator());
    }

    @Test
    void heartbeatWithLegacyTokenReturnsNullStandIdAndOnline() {
        when(authService.authenticate("Bearer legacy-token"))
                .thenReturn(new StandAgentAuthService.AgentPrincipal(null, true));

        StandHeartbeatResponseDto response = standService.heartbeat("Bearer legacy-token", null);

        assertNull(response.standId());
        assertEquals("ONLINE", response.status());
        assertTrue(response.acceptingJobs());
        assertEquals(0, response.syncedModelsCount());
        verify(standRepository, never()).save(any());
    }

    @Test
    void updateValidatesUniqueNameAndSetAcceptingUpdatesFlag() {
        Stand stand = new Stand();
        stand.setId(21L);
        stand.setName("Stand 21");
        stand.setHost("10.0.0.21");
        stand.setSimulator(true);
        stand.setAcceptingJobs(true);
        stand.setMaxConcurrentJobs(1);
        stand.setGpuCount(0);
        stand.setTokenPrefix("stnd_21212");
        stand.setCreatedAt(OffsetDateTime.now());

        StandRequestDto duplicateDto = new StandRequestDto();
        duplicateDto.setName("Taken Name");
        duplicateDto.setHost("10.0.0.22");
        duplicateDto.setSimulator(true);

        when(standRepository.findWithDetailsById(21L)).thenReturn(Optional.of(stand));
        when(standRepository.existsByNameIgnoreCaseAndIdNot("Taken Name", 21L)).thenReturn(true);

        ResponseStatusException conflict = assertThrows(
                ResponseStatusException.class,
                () -> standService.update(21L, duplicateDto)
        );
        assertEquals(HttpStatus.CONFLICT, conflict.getStatusCode());

        when(standRepository.save(any(Stand.class))).thenAnswer(invocation -> invocation.getArgument(0));
        when(jobRepository.countByStandIdAndStatus(21L, StandJobStatus.RUNNING)).thenReturn(1L);
        when(jobRepository.countByStandIdAndStatus(21L, StandJobStatus.DONE)).thenReturn(4L);

        StandResponseDto paused = standService.setAccepting(21L, false);
        assertFalse(paused.acceptingJobs());
        assertEquals(1L, paused.runningJobsCount());
        assertEquals(4L, paused.completedJobsCount());
    }

    @Test
    void createImageDefaultsTagAndRejectsDuplicates() {
        StandRegistry registry = new StandRegistry();
        registry.setId(1L);
        registry.setName("Docker Hub");
        registry.setDomain("docker.io");

        StandEngineImageRequestDto dto = new StandEngineImageRequestDto();
        dto.setRegistryId(1L);
        dto.setName("vllm/vllm-openai");
        dto.setTag("   ");
        dto.setKind(StandEngineImageKind.GPU);
        dto.setArch("CUDA 12.x");

        when(registryRepository.findById(1L)).thenReturn(Optional.of(registry));
        when(imageRepository.existsByRegistryIdAndNameIgnoreCaseAndTagIgnoreCase(
                1L, "vllm/vllm-openai", "latest")).thenReturn(false);
        when(imageRepository.save(any(StandEngineImage.class))).thenAnswer(invocation -> {
            StandEngineImage img = invocation.getArgument(0);
            img.setId(9L);
            return img;
        });

        StandEngineImageResponseDto created = standService.createImage(dto);
        assertEquals("latest", created.tag());
        assertEquals("docker.io/vllm/vllm-openai:latest", created.fullImage());

        when(imageRepository.existsByRegistryIdAndNameIgnoreCaseAndTagIgnoreCase(
                1L, "vllm/vllm-openai", "latest")).thenReturn(true);
        ResponseStatusException conflict = assertThrows(
                ResponseStatusException.class,
                () -> standService.createImage(dto)
        );
        assertEquals(HttpStatus.CONFLICT, conflict.getStatusCode());
    }

    @Test
    void controllerAndAuthInterceptorEnforceEndpointsAndJsonContract() throws Exception {
        StandService mockStandService = mock(StandService.class);
        StandAgentAuthService mockAuthService = mock(StandAgentAuthService.class);

        StandController controller = new StandController(mockStandService, null);
        StandAgentAuthInterceptor interceptor = new StandAgentAuthInterceptor(mockAuthService);

        MockMvc mockMvc = MockMvcBuilders.standaloneSetup(controller)
                .setControllerAdvice(new GlobalExceptionHandler())
                .addInterceptors(interceptor)
                .build();

        StandResponseDto standResponse = new StandResponseDto(
                1L,
                "Demo Sim",
                "localhost",
                StandStatus.CONNECTING,
                true,
                true,
                1,
                true,
                null,
                0,
                null,
                null,
                null,
                null,
                null,
                null,
                null,
                List.of(),
                "stnd_12345",
                null,
                0L,
                0L,
                null,
                OffsetDateTime.now()
        );
        StandCreatedResponseDto createdResponse = StandCreatedResponseDto.from(standResponse, "stnd_1234567890");

        when(mockStandService.create(any(StandRequestDto.class))).thenReturn(createdResponse);
        when(mockStandService.getAll()).thenReturn(List.of(standResponse));
        when(mockStandService.setAccepting(1L, false)).thenReturn(standResponse);

        mockMvc.perform(post("/stands")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Demo Sim\",\"host\":\"localhost\",\"isSimulator\":true}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.isSimulator").value(true))
                .andExpect(jsonPath("$.agentToken").value("stnd_1234567890"));

        mockMvc.perform(get("/stands"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].isSimulator").value(true));

        mockMvc.perform(patch("/stands/1/accepting")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"acceptingJobs\":false}"))
                .andExpect(status().isOk());

        when(mockAuthService.authenticate(null))
                .thenThrow(new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Отсутствует Bearer-токен"));
        mockMvc.perform(post("/stands/agent/heartbeat")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{}"))
                .andExpect(status().isUnauthorized());

        when(mockAuthService.authenticate("Bearer valid-token"))
                .thenReturn(new StandAgentAuthService.AgentPrincipal(null, true));
        when(mockStandService.heartbeat(org.mockito.ArgumentMatchers.eq("Bearer valid-token"), any()))
                .thenReturn(new StandHeartbeatResponseDto(null, "ONLINE", true, 0));

        mockMvc.perform(post("/stands/agent/heartbeat")
                        .header("Authorization", "Bearer valid-token")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("ONLINE"));
    }
}
