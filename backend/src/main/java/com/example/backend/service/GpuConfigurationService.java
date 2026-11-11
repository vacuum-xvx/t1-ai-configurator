package com.example.backend.service;

import java.util.List;

import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import com.example.backend.dto.GpuConfigurationRequestDto;
import com.example.backend.entity.Gpu;
import com.example.backend.entity.GpuConfiguration;
import com.example.backend.repository.GpuConfigurationRepository;
import com.example.backend.repository.GpuRepository;

import lombok.RequiredArgsConstructor;

@Service
@RequiredArgsConstructor
@Transactional
public class GpuConfigurationService {

    private final GpuConfigurationRepository configurationRepository;
    private final GpuRepository gpuRepository;

    @Transactional(readOnly = true)
    public List<GpuConfiguration> getAll(
            String search,
            String loadType,
            String gpuName
    ) {
        return configurationRepository.search(
                search,
                loadType,
                gpuName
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

        if (configurationRepository.existsByNameIgnoreCase(dto.getName().trim())) {
            throw new ResponseStatusException(
                    HttpStatus.CONFLICT,
                    "Конфигурация с названием '"
                            + dto.getName()
                            + "' уже существует"
            );
        }

        Gpu gpu = findGpu(dto.getGpuName());

        GpuConfiguration configuration = new GpuConfiguration();

        fillConfiguration(configuration, dto, gpu);

        return configurationRepository.save(configuration);
    }

    public GpuConfiguration update(
            Long id,
            GpuConfigurationRequestDto dto
    ) {

        GpuConfiguration configuration = getById(id);

        Gpu gpu = findGpu(dto.getGpuName());

        fillConfiguration(configuration, dto, gpu);

        return configurationRepository.save(configuration);
    }

    private Gpu findGpu(String gpuName) {

        return gpuRepository.findByName(gpuName)
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.BAD_REQUEST,
                        "Видеокарта '" + gpuName
                                + "' отсутствует в справочнике GPU"
                ));
    }

    private void fillConfiguration(
            GpuConfiguration configuration,
            GpuConfigurationRequestDto dto,
            Gpu gpu
    ) {

        configuration.setName(dto.getName());
        configuration.setLoadType(dto.getLoadType());
        configuration.setGpu(gpu);
        configuration.setCardsPerServer(dto.getCardsPerServer());
        configuration.setServers(dto.getServers());
        configuration.setRackLimitKw(dto.getRackLimitKw());
        configuration.setSource(dto.getSource());
        configuration.setSourceDate(dto.getSourceDate());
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

        List<GpuConfiguration> matches =
                configurationRepository
                        .findAllByNameIgnoreCaseAndLoadTypeIgnoreCaseAndGpu_NameIgnoreCaseAndCardsPerServerAndServersAndRackLimitKw(
                                dto.getName(),
                                dto.getLoadType(),
                                dto.getGpuName(),
                                dto.getCardsPerServer(),
                                dto.getServers(),
                                dto.getRackLimitKw()
                        );

        GpuConfiguration configuration;

        if (matches.isEmpty()) {
            configuration = new GpuConfiguration();
        } else {
            configuration = matches.get(0);
        }

        fillConfiguration(configuration, dto, gpu);

        return configurationRepository.save(configuration);
    }
}
