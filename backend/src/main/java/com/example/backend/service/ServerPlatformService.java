package com.example.backend.service;

import java.util.List;

import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import com.example.backend.dto.ServerPlatformRequestDto;
import com.example.backend.entity.ServerPlatform;
import com.example.backend.repository.ServerPlatformRepository;

import lombok.RequiredArgsConstructor;

@Service
@RequiredArgsConstructor
@Transactional
public class ServerPlatformService {

    private final ServerPlatformRepository repository;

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
        return repository.save(platform);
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
        return repository.save(platform);
    }

    public void delete(Long id) {
        ServerPlatform platform = getById(id);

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
        return repository.save(platform);
    }

    private static String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value.trim();
    }

}
