package com.example.backend.service;

import java.util.List;

import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import com.example.backend.dto.ServerPlatformRequestDto;
import com.example.backend.entity.ConfigurationType;
import com.example.backend.entity.Gpu;
import com.example.backend.entity.GpuConfiguration;
import com.example.backend.entity.ServerPlatform;
import com.example.backend.repository.GpuConfigurationRepository;
import com.example.backend.repository.GpuRepository;
import com.example.backend.repository.ServerPlatformRepository;

import lombok.RequiredArgsConstructor;

@Service
@RequiredArgsConstructor
@Transactional
public class ServerPlatformService {

    private final ServerPlatformRepository repository;
    private final GpuRepository gpuRepository;
    private final GpuConfigurationRepository configurationRepository;

    /** Тип нагрузки у сборки, заведённой из сервера заказчика. */
    static final String CUSTOMER_LOAD_TYPE = "сервер заказчика";

    @Transactional(readOnly = true)
    public List<ServerPlatform> getAll(String search) {
        if (search == null || search.isBlank()) {
            return repository.findAllByOrderByNameAsc();
        }

        String query = search.trim();

        return repository
                .findByNameContainingIgnoreCaseOrManufacturerContainingIgnoreCaseOrderByNameAsc(
                        query,
                        query
                );
    }

    @Transactional(readOnly = true)
    public ServerPlatform getById(Long id) {
        return repository.findById(id)
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.NOT_FOUND,
                        "Серверная платформа с ID " + id + " не найдена"
                ));
    }

    @Transactional(readOnly = true)
    public ServerPlatform getByName(String name) {
        if (name == null || name.isBlank()) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Название серверной платформы не указано"
            );
        }

        return repository.findByNameIgnoreCase(name.trim())
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.BAD_REQUEST,
                        "Серверная платформа '" + name.trim()
                                + "' отсутствует в справочнике"
                ));
    }

    public ServerPlatform create(ServerPlatformRequestDto dto) {
        String name = dto.getName().trim();

        if (repository.existsByNameIgnoreCase(name)) {
            throw new ResponseStatusException(
                    HttpStatus.CONFLICT,
                    "Серверная платформа '" + name + "' уже существует"
            );
        }

        ServerPlatform platform = new ServerPlatform();
        fill(platform, dto);
        return syncCustomerBuild(repository.save(platform));
    }

    public ServerPlatform update(
            Long id,
            ServerPlatformRequestDto dto
    ) {
        ServerPlatform platform = getById(id);
        String name = dto.getName().trim();

        if (repository.existsByNameIgnoreCaseAndIdNot(name, id)) {
            throw new ResponseStatusException(
                    HttpStatus.CONFLICT,
                    "Серверная платформа '" + name + "' уже существует"
            );
        }

        fill(platform, dto);
        return syncCustomerBuild(repository.save(platform));
    }

    public void delete(Long id) {
        ServerPlatform platform = getById(id);
        // Сборка из сервера заказчика живёт вместе с платформой
        configurationRepository.findByFromPlatformId(id).ifPresent(configurationRepository::delete);

        try {
            repository.delete(platform);
            repository.flush();
        } catch (DataIntegrityViolationException exception) {
            throw new ResponseStatusException(
                    HttpStatus.CONFLICT,
                    "Нельзя удалить платформу: она используется"
            );
        }
    }

    private void fill(
            ServerPlatform platform,
            ServerPlatformRequestDto dto
    ) {
        platform.setName(dto.getName().trim());
        platform.setManufacturer(dto.getManufacturer().trim());
        platform.setGpuSlots(dto.getGpuSlots());
        platform.setGpuFormFactor(dto.getGpuFormFactor());
        platform.setNvlink(dto.getNvlink());
        platform.setHeightU(dto.getHeightU());
        platform.setCpuModel(blankToNull(dto.getCpuModel()));
        platform.setRamGb(dto.getRamGb());
        platform.setStorage(blankToNull(dto.getStorage()));
        platform.setStorageTb(dto.getStorageTb());
        platform.setNetwork(blankToNull(dto.getNetwork()));
        platform.setInterconnect(blankToNull(dto.getInterconnect()));
        platform.setCustomer(blankToNull(dto.getCustomer()));
        if (dto.getGpuId() == null) {
            platform.setGpu(null);
            platform.setGpuCount(null);
        } else {
            Gpu gpu = gpuRepository.findById(dto.getGpuId())
                    .orElseThrow(() -> new ResponseStatusException(HttpStatus.BAD_REQUEST, "GPU с ID " + dto.getGpuId() + " не найден"));
            int count = dto.getGpuCount() != null ? dto.getGpuCount() : dto.getGpuSlots();
            if (count > dto.getGpuSlots()) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST,
                        "Карт в сервере (" + count + ") больше, чем слотов GPU (" + dto.getGpuSlots() + ")");
            }
            platform.setGpu(gpu);
            platform.setGpuCount(count);
        }
        platform.setServerCount(dto.getServerCount());
        platform.setCpuCount(dto.getCpuCount());
        platform.setCpuTdpW(dto.getCpuTdpW());
        platform.setOtherPowerW(dto.getOtherPowerW());
        platform.setPriceWithoutGpuRub(dto.getPriceWithoutGpuRub());
        platform.setSource(dto.getSource().trim());
        platform.setSourceDate(dto.getSourceDate());
        platform.setComment(
                dto.getComment() == null || dto.getComment().isBlank()
                        ? null
                        : dto.getComment().trim()
        );
    }

    public boolean existsByName(String name) {
        return repository.existsByNameIgnoreCase(name.trim());
    }

    public ServerPlatform saveOrUpdate(ServerPlatformRequestDto dto) {
        ServerPlatform platform = repository
                .findByNameIgnoreCase(dto.getName().trim())
                .orElseGet(ServerPlatform::new);

        fill(platform, dto);
        return syncCustomerBuild(repository.save(platform));
    }

    /**
     * Сервер заказчика с картами – сразу и сборка в «Сборках»: её выбирают в «Своём оборудовании».
     * Ведётся вместе с платформой: правка платформы меняет сборку, карты убрали – сборка удаляется.
     */
    private ServerPlatform syncCustomerBuild(ServerPlatform platform) {
        var existing = configurationRepository.findByFromPlatformId(platform.getId());
        if (platform.getGpu() == null) {
            existing.ifPresent(configurationRepository::delete);
            return platform;
        }
        GpuConfiguration build = existing.orElseGet(GpuConfiguration::new);
        build.setFromPlatformId(platform.getId());
        build.setConfigurationType(ConfigurationType.PRESET);
        build.setName(customerBuildName(platform));
        if (build.getLoadType() == null) {
            build.setLoadType(CUSTOMER_LOAD_TYPE);
        }
        build.setGpu(platform.getGpu());
        build.setPlatform(platform);
        build.setCardsPerServer(platform.getGpuCount());
        build.setServers(platform.getServerCount() != null ? platform.getServerCount() : 1);
        if (build.getRackLimitKw() == null) {
            build.setRackLimitKw(8.0);
        }
        build.setSource(platform.getSource());
        build.setSourceDate(platform.getSourceDate());
        configurationRepository.save(build);
        return platform;
    }

    /** «Сервер ООО «Ромашка»: 4 × NVIDIA A100 · ASUS ESC4000» – видно, чей и что внутри. */
    static String customerBuildName(ServerPlatform platform) {
        String hardware = platform.getGpuCount() + " × " + platform.getGpu().getName() + " · " + platform.getName();
        String customer = platform.getCustomer();
        return customer == null || customer.isBlank()
                ? "Сервер заказчика: " + hardware
                : customer.trim() + ": " + hardware;
    }

    private static String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }

}
