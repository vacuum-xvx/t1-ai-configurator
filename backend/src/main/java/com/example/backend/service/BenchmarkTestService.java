package com.example.backend.service;

import java.util.List;
import java.util.Set;

import org.springframework.data.jpa.domain.Specification;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import com.example.backend.dto.BenchmarkTestFilterDto;
import com.example.backend.dto.BenchmarkTestRequestDto;
import com.example.backend.dto.BenchmarkTestResponseDto;
import com.example.backend.dto.ConfigurationBenchmarkTestDto;
import com.example.backend.entity.AiModel;
import com.example.backend.entity.BenchmarkTest;
import com.example.backend.entity.Gpu;
import com.example.backend.entity.ServerPlatform;
import com.example.backend.entity.TestSourceType;
import com.example.backend.repository.AiModelRepository;
import com.example.backend.repository.BenchmarkTestRepository;
import com.example.backend.repository.GpuRepository;
import com.example.backend.repository.ServerPlatformRepository;

import jakarta.validation.ConstraintViolation;
import jakarta.validation.Validator;
import lombok.RequiredArgsConstructor;
import tools.jackson.databind.ObjectMapper;

@Service
@RequiredArgsConstructor
@Transactional
public class BenchmarkTestService {

    private final BenchmarkTestRepository testRepository;
    private final AiModelRepository modelRepository;
    private final GpuRepository gpuRepository;
    private final ServerPlatformRepository platformRepository;
    private final ObjectMapper objectMapper;
    private final Validator validator;

    public BenchmarkTestResponseDto create(BenchmarkTestRequestDto dto) {
        validatePercentiles(dto);
        BenchmarkTest test = new BenchmarkTest();
        mapRequestToEntity(dto, test);
        return toResponse(testRepository.save(test));
    }

    public BenchmarkTestResponseDto createFromStandJob(BenchmarkTestRequestDto dto) {
        if (dto == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Результат прогона стенда не передан");
        }

        if (dto.getSourceType() == null) {
            dto.setSourceType(TestSourceType.SIMULATOR);
        }

        if (dto.getSourceUrl() == null || dto.getSourceUrl().isBlank()) {
            dto.setSourceUrl("stand://jobs/unknown");
        }
        return create(dto);
    }

    @Transactional(readOnly = true)
    public List<BenchmarkTestResponseDto> getAll(BenchmarkTestFilterDto filter) {

        Specification<BenchmarkTest> specification = (root, query, cb) -> cb.conjunction();

        if (filter.getDateFrom() != null && filter.getDateTo() != null && filter.getDateFrom().isAfter(filter.getDateTo())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Начальная дата не может быть позже конечной"
            );
        }

        if (filter.getModelId() != null && filter.getModelId() > 0) {
            specification = specification.and(
                    (root, query, cb) ->
                            cb.equal(
                                    root.get("model").get("id"),
                                    filter.getModelId()
                            )
            );
        }

        if (filter.getGpuId() != null && filter.getGpuId() > 0) {
            specification = specification.and(
                    (root, query, cb) ->
                            cb.equal(
                                    root.get("gpu").get("id"),
                                    filter.getGpuId()
                            )
            );
        }

        if (filter.getSourceType() != null) {
            specification = specification.and(
                    (root, query, cb) ->
                            cb.equal(
                                    root.get("sourceType"),
                                    filter.getSourceType()
                            )
            );
        }

        if (filter.getRuntime() != null
                && !filter.getRuntime().isBlank()) {

            specification = specification.and(
                    (root, query, cb) ->
                            cb.like(
                                    cb.lower(root.get("runtime")),
                                    "%" + filter.getRuntime()
                                            .trim().toLowerCase() + "%"
                            )
            );
        }

        if (filter.getDateFrom() != null) {
            specification = specification.and(
                    (root, query, cb) ->
                            cb.greaterThanOrEqualTo(
                                    root.get("measuredAt"),
                                    filter.getDateFrom()
                            )
            );
        }

        if (filter.getDateTo() != null) {
            specification = specification.and(
                    (root, query, cb) ->
                            cb.lessThanOrEqualTo(
                                    root.get("measuredAt"),
                                    filter.getDateTo()
                            )
            );
        }

        return testRepository.findAll(
                        specification,
                        org.springframework.data.domain.Sort.by(
                                org.springframework.data.domain.Sort.Direction.DESC,
                                "measuredAt", "id"
                        )
                )
                .stream()
                .map(this::toResponse)
                .toList();
    }

    @Transactional(readOnly = true)
    public BenchmarkTestResponseDto getById(Long id) {
        return toResponse(findTest(id));
    }

    public BenchmarkTestResponseDto update(Long id, BenchmarkTestRequestDto dto) {
        validatePercentiles(dto);
        BenchmarkTest test = findTest(id);
        mapRequestToEntity(dto, test);
        return toResponse(testRepository.save(test));
    }

    public void delete(Long id) {
        BenchmarkTest test = findTest(id);
        testRepository.delete(test);
    }

    private BenchmarkTest findTest(Long id) {
        return testRepository.findById(id).orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Тест с ID " + id + " не найден"));
    }

    private void mapRequestToEntity(BenchmarkTestRequestDto dto, BenchmarkTest test) {

        AiModel model = modelRepository.findById(dto.getModelId()).orElseThrow(() -> new ResponseStatusException(HttpStatus.BAD_REQUEST, "Модель с ID " + dto.getModelId() + " не найдена"));
        Gpu gpu = gpuRepository.findById(dto.getGpuId()).orElseThrow(() -> new ResponseStatusException(HttpStatus.BAD_REQUEST, "GPU с ID " + dto.getGpuId() + " не найдена"));
        ServerPlatform platform = null;

        if (dto.getPlatformId() != null) {
            platform = platformRepository.findById(dto.getPlatformId()).orElseThrow(() -> new ResponseStatusException(HttpStatus.BAD_REQUEST, "Платформа с ID " + dto.getPlatformId() + " не найдена"));
        }

        test.setModel(model);
        test.setGpu(gpu);
        test.setPlatform(platform);

        test.setGpuCount(dto.getGpuCount());
        test.setTp(dto.getTp());
        if (dto.getPipelineStages() != null) test.setPipelineStages(dto.getPipelineStages());
        test.setCpuOffloadGb(dto.getCpuOffloadGb() != null && dto.getCpuOffloadGb() > 0 ? dto.getCpuOffloadGb() : null);

        test.setRuntime(dto.getRuntime().trim());
        test.setRuntimeVersion(dto.getRuntimeVersion().trim());

        test.setWeightsPrecision(dto.getWeightsPrecision().trim());
        test.setKvPrecision(dto.getKvPrecision().trim());

        test.setInputTokens(dto.getInputTokens());
        test.setOutputTokens(dto.getOutputTokens());
        test.setConcurrency(dto.getConcurrency());
        test.setRequestRate(dto.getRequestRate());

        test.setNumRequests(dto.getNumRequests());
        test.setNumWarmups(dto.getNumWarmups());

        test.setTtftP50Ms(dto.getTtftP50Ms());
        test.setTtftP90Ms(dto.getTtftP90Ms());
        test.setTtftP99Ms(dto.getTtftP99Ms());

        test.setTpotP50Ms(dto.getTpotP50Ms());
        test.setTpotP90Ms(dto.getTpotP90Ms());
        test.setTpotP99Ms(dto.getTpotP99Ms());

        test.setItlP50Ms(dto.getItlP50Ms());
        test.setItlP90Ms(dto.getItlP90Ms());
        test.setItlP99Ms(dto.getItlP99Ms());
        test.setE2eP50Ms(dto.getE2eP50Ms());
        test.setE2eP90Ms(dto.getE2eP90Ms());
        test.setE2eP99Ms(dto.getE2eP99Ms());

        test.setOutputThroughput(dto.getOutputThroughput());
        test.setRequestThroughput(dto.getRequestThroughput());
        test.setPeakVramGb(dto.getPeakVramGb());
        test.setSuccessRate(dto.getSuccessRate());
        test.setNetworkRttMs(dto.getNetworkRttMs());
        test.setGpuUtilizationPct(dto.getGpuUtilizationPct());
        test.setGpuPowerWatts(dto.getGpuPowerWatts());
        test.setExecutionMode(dto.getExecutionMode());

        test.setSourceType(dto.getSourceType());
        test.setSourceUrl(dto.getSourceUrl().trim());
        test.setMeasuredAt(dto.getMeasuredAt());

        test.setRawJson(
                dto.getRawJson() == null
                        ? null
                        : objectMapper.convertValue(dto.getRawJson(), Object.class)
        );
        test.setComment(dto.getComment());
    }

    private void validatePercentiles(BenchmarkTestRequestDto dto) {

        if (dto.getTtftP50Ms() != null && dto.getTtftP90Ms() != null && dto.getTtftP50Ms() > dto.getTtftP90Ms()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Значения TTFT должны удовлетворять условию: p50 <= p90 <= p99");
        }
        if (dto.getTtftP90Ms() != null && dto.getTtftP99Ms() != null && dto.getTtftP90Ms() > dto.getTtftP99Ms()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Значения TTFT должны удовлетворять условию: p50 <= p90 <= p99");
        }

        if (dto.getTpotP50Ms() != null && dto.getTpotP90Ms() != null && dto.getTpotP50Ms() > dto.getTpotP90Ms()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Значения TPOT должны удовлетворять условию: p50 <= p90 <= p99");
        }

        if (dto.getTpotP90Ms() != null && dto.getTpotP99Ms() != null && dto.getTpotP90Ms() > dto.getTpotP99Ms()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Значения TPOT должны удовлетворять условию: p50 <= p90 <= p99");
        }

        if (dto.getTp() != null && dto.getGpuCount() != null && dto.getTp() > dto.getGpuCount()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "TP не может быть больше количества GPU");
        }
    }

    private BenchmarkTestResponseDto toResponse(BenchmarkTest test) {

        return new BenchmarkTestResponseDto(
                test.getId(),

                test.getModel().getId(),
                test.getModel().getName(),

                test.getGpu().getId(),
                test.getGpu().getName(),

                test.getPlatform() != null
                        ? test.getPlatform().getId()
                        : null,

                test.getPlatform() != null
                        ? test.getPlatform().getName()
                        : null,

                test.getGpuCount(),
                test.getTp(),

                test.getRuntime(),
                test.getRuntimeVersion(),

                test.getWeightsPrecision(),
                test.getKvPrecision(),

                test.getInputTokens(),
                test.getOutputTokens(),
                test.getConcurrency(),
                test.getRequestRate(),

                test.getNumRequests(),
                test.getNumWarmups(),

                test.getTtftP50Ms(),
                test.getTtftP90Ms(),
                test.getTtftP99Ms(),

                test.getTpotP50Ms(),
                test.getTpotP90Ms(),
                test.getTpotP99Ms(),

                test.getItlP50Ms(),
                test.getItlP90Ms(),
                test.getItlP99Ms(),
                test.getE2eP50Ms(),
                test.getE2eP90Ms(),
                test.getE2eP99Ms(),

                test.getOutputThroughput(),
                test.getRequestThroughput(),
                test.getPeakVramGb(),
                test.getSuccessRate(),
                test.getNetworkRttMs(),
                test.getGpuUtilizationPct(),
                test.getGpuPowerWatts(),
                test.getExecutionMode(),
                test.getCpuOffloadGb(),

                test.getSourceType(),
                test.getSourceUrl(),
                test.getMeasuredAt(),

                test.getRawJson() == null ? null : objectMapper.valueToTree(test.getRawJson()),
                test.getComment()
        );
    }

    public BenchmarkTest createForConfiguration(AiModel model, Gpu gpu, ServerPlatform platform, Integer tp, String weightsPrecision, String kvPrecision, Integer gpuCount, ConfigurationBenchmarkTestDto input) {
        if (input == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Параметры теста не переданы");
        }

        BenchmarkTestRequestDto dto = new BenchmarkTestRequestDto();
        dto.setModelId(model.getId());
        dto.setGpuId(gpu.getId());
        dto.setPlatformId(platform == null ? null : platform.getId());
        dto.setGpuCount(gpuCount);
        dto.setTp(tp);
        dto.setWeightsPrecision(weightsPrecision);
        dto.setKvPrecision(kvPrecision);
        dto.setRuntime(input.getRuntime());
        dto.setRuntimeVersion(input.getRuntimeVersion());
        dto.setInputTokens(input.getInputTokens());
        dto.setOutputTokens(input.getOutputTokens());
        dto.setConcurrency(input.getConcurrency());
        dto.setRequestRate(input.getRequestRate());
        dto.setNumRequests(input.getNumRequests());
        dto.setNumWarmups(input.getNumWarmups());
        dto.setTtftP50Ms(input.getTtftP50Ms());
        dto.setTtftP90Ms(input.getTtftP90Ms());
        dto.setTtftP99Ms(input.getTtftP99Ms());
        dto.setTpotP50Ms(input.getTpotP50Ms());
        dto.setTpotP90Ms(input.getTpotP90Ms());
        dto.setTpotP99Ms(input.getTpotP99Ms());
        dto.setItlP99Ms(input.getItlP99Ms());
        dto.setE2eP99Ms(input.getE2eP99Ms());
        dto.setOutputThroughput(input.getOutputThroughput());
        dto.setRequestThroughput(input.getRequestThroughput());
        dto.setPeakVramGb(input.getPeakVramGb());
        dto.setSourceType(input.getSourceType());
        dto.setSourceUrl(input.getSourceUrl());
        dto.setMeasuredAt(input.getMeasuredAt());
        dto.setRawJson(input.getRawJson());
        dto.setComment(input.getComment());

        Set<ConstraintViolation<BenchmarkTestRequestDto>> violations = validator.validate(dto);
        if (!violations.isEmpty()) {
            String message = violations.stream()
                    .map(ConstraintViolation::getMessage)
                    .distinct()
                    .reduce((a, b) -> a + "; " + b)
                    .orElse("Некорректные параметры теста");
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, message);
        }

        validatePercentiles(dto);

        BenchmarkTest test = new BenchmarkTest();
        mapRequestToEntity(dto, test);
        return testRepository.save(test);
    }
}
