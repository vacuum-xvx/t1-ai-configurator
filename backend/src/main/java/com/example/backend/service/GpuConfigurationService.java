package com.example.backend.service;

import java.util.HashSet;
import java.util.List;
import java.util.Set;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import com.example.backend.dto.ConfigurationBenchmarkTestDto;
import com.example.backend.dto.GpuConfigurationRequestDto;
import com.example.backend.entity.AiModel;
import com.example.backend.entity.BenchmarkTest;
import com.example.backend.entity.ConfigurationType;
import com.example.backend.entity.Gpu;
import com.example.backend.entity.GpuConfiguration;
import com.example.backend.entity.ServerPlatform;
import com.example.backend.repository.AiModelRepository;
import com.example.backend.repository.BenchmarkTestRepository;
import com.example.backend.repository.GpuConfigurationRepository;
import com.example.backend.repository.GpuRepository;
import com.example.backend.repository.ServerPlatformRepository;

import lombok.RequiredArgsConstructor;

@Service
@RequiredArgsConstructor
@Transactional
public class GpuConfigurationService {

    private final GpuConfigurationRepository configurationRepository;
    private final GpuRepository gpuRepository;
    private final ServerPlatformRepository platformRepository;
    private final AiModelRepository modelRepository;
    private final BenchmarkTestRepository testRepository;
    private final BenchmarkTestService benchmarkTestService;

    @Transactional(readOnly = true)
    public List<GpuConfiguration> getAll(
            String search,
            String loadType,
            String gpuName,
            ConfigurationType type
    ) {
        return configurationRepository.search(
                search,
                loadType,
                gpuName,
                type
        );
    }

    @Transactional(readOnly = true)
    public GpuConfiguration getById(Long id) {
        return configurationRepository.findById(id)
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.NOT_FOUND,
                        "Конфигурация с ID " + id + " не найдена"
                ));
    }

    public GpuConfiguration create(GpuConfigurationRequestDto dto) {

        String name = dto.getName().trim();

        if (configurationRepository.existsByNameIgnoreCase(name)) {
            throw new ResponseStatusException(
                    HttpStatus.CONFLICT,
                    "Конфигурация с названием '" + name + "' уже существует"
            );
        }

        GpuConfiguration configuration = new GpuConfiguration();

        fillConfiguration(configuration, dto, true);

        return configurationRepository.save(configuration);
    }

    public GpuConfiguration update(Long id, GpuConfigurationRequestDto dto) {
        GpuConfiguration configuration = getById(id);
        String name = dto.getName().trim();
        if (configurationRepository.existsByNameIgnoreCaseAndIdNot(name, id)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Конфигурация с названием '" + name + "' уже существует");
        }
        fillConfiguration(configuration, dto, false);
        return configurationRepository.save(configuration);
    }

    private void fillConfiguration(GpuConfiguration configuration, GpuConfigurationRequestDto dto, boolean creating) {
        ConfigurationType type = dto.getConfigurationType() == null ? ConfigurationType.PRESET : dto.getConfigurationType();

        validatePresetFields(type, dto);

        Gpu gpu = findGpu(dto.getGpuName());
        ServerPlatform platform = findPlatform(dto.getPlatformId());
        validatePlatformCompatibility(gpu, platform, dto.getCardsPerServer());

        AiModel model = null;
        if (dto.getModelId() != null) {
            model = modelRepository.findById(dto.getModelId())
                    .orElseThrow(() -> new ResponseStatusException(HttpStatus.BAD_REQUEST, "Модель с ID " + dto.getModelId() + " не найдена"));
        }

        Set<BenchmarkTest> tests;
        if (dto.getTestIds() != null) {
                    tests = findTests(dto.getTestIds());
                } else if (creating) {
                    tests = new HashSet<>();
                } else {
                    tests = configuration.getTests() == null ? new HashSet<>() : new HashSet<>(configuration.getTests());
                }

                if (dto.getTests() != null && !dto.getTests().isEmpty()) {
            if (model == null) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Для создания теста необходимо указать модель");
            }

            Integer gpuCount = getTotalGpuCount(dto);

            for (ConfigurationBenchmarkTestDto testDto : dto.getTests()) {
                tests.add(benchmarkTestService.createForConfiguration(
                        model,
                        gpu,
                        platform,
                        dto.getTp(),
                        dto.getWeightsPrecision(),
                        dto.getKvPrecision(),
                        gpuCount,
                        testDto
                ));
            }
        }

        validateConfigurationType(type, model, dto, tests);

        configuration.setName(dto.getName().trim());
        configuration.setLoadType(dto.getLoadType());
        configuration.setConfigurationType(type);
        configuration.setGpu(gpu);
        configuration.setCardsPerServer(dto.getCardsPerServer());
        configuration.setServers(dto.getServers());
        configuration.setRackLimitKw(dto.getRackLimitKw());
        configuration.setSource(dto.getSource());
        configuration.setSourceDate(dto.getSourceDate());
        configuration.setPlatform(platform);
        configuration.setModel(model);
        configuration.setTp(dto.getTp());
        configuration.setWeightsPrecision(dto.getWeightsPrecision());
        configuration.setKvPrecision(dto.getKvPrecision());
        configuration.setQuantizationMethod(dto.getQuantizationMethod() == null || dto.getQuantizationMethod().isBlank() ? null : dto.getQuantizationMethod().trim());
        configuration.setTests(tests);
    }

    private Integer getTotalGpuCount(GpuConfigurationRequestDto dto) {
        if (dto.getCardsPerServer() == null || dto.getCardsPerServer() <= 0
                || dto.getServers() == null || dto.getServers() <= 0) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Для создания теста необходимо указать положительное количество GPU в сервере и количество серверов"
            );
        }

        try {
            return Math.multiplyExact(dto.getCardsPerServer(), dto.getServers());
        } catch (ArithmeticException exception) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Общее количество GPU слишком велико"
            );
        }
    }

    private void validatePresetFields(ConfigurationType type, GpuConfigurationRequestDto dto) {
        if (type != ConfigurationType.PRESET) {
            return;
        }
        if (dto.getModelId() != null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Для PRESET нельзя указывать modelId. Привязка модели доступна только для BUILD.");
        }

        if (dto.getTp() != null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Для PRESET нельзя указывать TP. Параметр доступен только для BUILD.");
        }

        if (dto.getWeightsPrecision() != null && !dto.getWeightsPrecision().isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Для PRESET нельзя указывать точность весов.");
        }

        if (dto.getKvPrecision() != null && !dto.getKvPrecision().isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Для PRESET нельзя указывать точность KV-кэша.");
        }

        if (dto.getQuantizationMethod() != null && !dto.getQuantizationMethod().isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Для PRESET нельзя указывать метод квантования.");
        }

        if (dto.getTestIds() != null && !dto.getTestIds().isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Для PRESET нельзя указывать testIds. Замеры относятся только к BUILD.");
        }

        if (dto.getTests() != null && !dto.getTests().isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Для конфигурации PRESET нельзя создавать тесты");
        }
    }

    private void validateConfigurationType(ConfigurationType type, AiModel model, GpuConfigurationRequestDto dto, Set<BenchmarkTest> tests) {
        if (type == ConfigurationType.PRESET) {
            return;
        }
        if (model == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Для BUILD необходимо указать modelId");
        }
        if (dto.getTp() == null || dto.getTp() <= 0) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Для BUILD необходимо указать положительное значение TP");
        }
        if (dto.getWeightsPrecision() == null || dto.getWeightsPrecision().isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Для BUILD необходимо указать точность весов");
        }
        if (dto.getKvPrecision() == null || dto.getKvPrecision().isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Для BUILD необходимо указать точность KV-кэша");
        }
        if (tests.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Для BUILD необходимо добавить хотя бы один тест с TTFT p99 и TPOT p99");
        }
        boolean hasRequiredMeasurement = tests.stream().anyMatch(test -> test.getTtftP99Ms() != null && test.getTpotP99Ms() != null
        );
        if (!hasRequiredMeasurement) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Для BUILD необходим хотя бы один тест с заполненными TTFT p99 и TPOT p99");
        }
    }

    private Set<BenchmarkTest> findTests(List<Long> testIds) {

        if (testIds == null || testIds.isEmpty()) {
            return new HashSet<>();
        }
        Set<Long> uniqueIds = new HashSet<>(testIds);

        if (uniqueIds.size() != testIds.size()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Список testIds содержит повторяющиеся ID");
        }
        List<BenchmarkTest> foundTests = testRepository.findAllById(uniqueIds);

        if (foundTests.size() != uniqueIds.size()) {
            Set<Long> foundIds = new HashSet<>();
            for (BenchmarkTest test : foundTests) {
                foundIds.add(test.getId());
            }
            uniqueIds.removeAll(foundIds);
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Тесты с ID " + uniqueIds + " не найдены");
        }

        return new HashSet<>(foundTests);
    }

    private Gpu findGpu(String gpuName) {
        return gpuRepository.findByName(gpuName)
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.BAD_REQUEST,
                        "Видеокарта '" + gpuName
                                + "' отсутствует в справочнике GPU"
                ));
    }

    private ServerPlatform findPlatform(Long platformId) {
        return platformRepository.findById(platformId).orElseThrow(() -> new ResponseStatusException(HttpStatus.BAD_REQUEST, "Серверная платформа не найдена"));
    }

    private void validatePlatformCompatibility(Gpu gpu, ServerPlatform platform, Integer cardsPerServer) {
        if (gpu.getFormFactor() == null || platform.getGpuFormFactor() == null || !gpu.getFormFactor().equalsIgnoreCase(platform.getGpuFormFactor())) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Форм-фактор GPU не соответствует форм-фактору серверной платформы");
        }

        if (cardsPerServer > platform.getGpuSlots()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Количество GPU превышает число слотов серверной платформы");
        }
    }

    public void delete(Long id) {
        GpuConfiguration configuration = getById(id);
        configurationRepository.delete(configuration);
    }

    public boolean existsByName(String name) {
        return configurationRepository.existsByNameIgnoreCase(name.trim());
    }

    public GpuConfiguration saveOrUpdate(GpuConfigurationRequestDto dto) {

        Gpu gpu = findGpu(dto.getGpuName());

        List<GpuConfiguration> matches = configurationRepository
                        .findAllByNameIgnoreCaseAndLoadTypeIgnoreCaseAndGpu_NameIgnoreCaseAndCardsPerServerAndServersAndRackLimitKw(
                                dto.getName(),
                                dto.getLoadType(),
                                dto.getGpuName(),
                                dto.getCardsPerServer(),
                                dto.getServers(),
                                dto.getRackLimitKw()
                        );

        GpuConfiguration configuration = matches.isEmpty() ? new GpuConfiguration() : matches.get(0);
        fillConfiguration(configuration, dto, matches.isEmpty());

        return configurationRepository.save(configuration);
    }
}