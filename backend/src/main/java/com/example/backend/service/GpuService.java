package com.example.backend.service;

import java.util.List;

import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import com.example.backend.dto.GpuRequestDto;
import com.example.backend.entity.Gpu;
import com.example.backend.repository.GpuRepository;

import lombok.RequiredArgsConstructor;

@Service
@RequiredArgsConstructor
@Transactional
public class GpuService {

    private final GpuRepository gpuRepository;

    @Transactional(readOnly = true)
    public List<Gpu> getAll(
            String search,
            Integer minVramGb,
            Integer maxVramGb
    ) {
        if (minVramGb != null && minVramGb <= 0) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Минимальный объём видеопамяти должен быть больше 0"
            );
        }

        if (maxVramGb != null && maxVramGb <= 0) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Максимальный объём видеопамяти должен быть больше 0"
            );
        }

        if (minVramGb != null && maxVramGb != null
                && minVramGb > maxVramGb) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Минимальный объём памяти не может превышать максимальный"
            );
        }

        return gpuRepository.search(search, minVramGb, maxVramGb);
    }

    @Transactional(readOnly = true)
    public Gpu getById(Long id) {
        return gpuRepository.findById(id)
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.NOT_FOUND,
                        "Видеокарта с ID " + id + " не найдена"
                ));
    }

    public Gpu create(GpuRequestDto dto) {

        String name = dto.getName().trim();

        if (gpuRepository.findByNameIgnoreCase(name).isPresent()) { 
            throw new ResponseStatusException(
                    HttpStatus.CONFLICT,
                    "Видеокарта с названием '" + dto.getName() + "' уже существует"
            );
        }

        dto.setName(name);

        Gpu gpu = new Gpu();

        fillGpu(gpu, dto);

        return gpuRepository.save(gpu);
    }

    public Gpu update(Long id, GpuRequestDto dto) {

        Gpu gpu = getById(id);

        String name = dto.getName().trim();

        gpuRepository.findByNameIgnoreCase(name)
                .filter(existing -> !existing.getId().equals(id))
                .ifPresent(existing -> {
                    throw new ResponseStatusException(
                            HttpStatus.CONFLICT,
                            "Видеокарта с названием '" + name + "' уже существует"
                    );
                });

        dto.setName(name);

        fillGpu(gpu, dto);

        return gpuRepository.save(gpu);
    }

    private void fillGpu(Gpu gpu, GpuRequestDto dto) {

        gpu.setName(dto.getName());
        gpu.setVramGb(dto.getVramGb());
        gpu.setMemoryBandwidthTbS(dto.getMemoryBandwidthTbS());
        gpu.setTflopsFp16(dto.getTflopsFp16());
        gpu.setTflopsFp8(dto.getTflopsFp8());
        gpu.setTflopsFp4(dto.getTflopsFp4());
        gpu.setTopsInt8(dto.getTopsInt8());
        gpu.setPowerW(dto.getPowerW());
        gpu.setFormFactor(dto.getFormFactor());
        gpu.setPriceRub(dto.getPriceRub());
        gpu.setSupportedPrecisions(dto.getSupportedPrecisions());
        gpu.setSource(dto.getSource());
        gpu.setSourceDate(dto.getSourceDate());
        gpu.setPriceSource(dto.getPriceSource());
        gpu.setPriceDate(dto.getPriceDate());
    }

    public void delete(Long id) {

        Gpu gpu = getById(id);

        try {
            gpuRepository.delete(gpu);
            gpuRepository.flush();
        } catch (DataIntegrityViolationException e) {
            throw new ResponseStatusException(
                    HttpStatus.CONFLICT,
                    "Нельзя удалить видеокарту: она используется в конфигурациях"
            );
        }
    }

    public boolean existsByName(String name) {
        return gpuRepository.findByName(name).isPresent();
    }

    public Gpu saveOrUpdate(GpuRequestDto dto) {

        Gpu gpu = gpuRepository.findByName(dto.getName())
                .orElseGet(Gpu::new);

        fillGpu(gpu, dto);

        return gpuRepository.save(gpu);
    }

    public Gpu getByName(String name) {
        return gpuRepository.findByName(name.trim())
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.NOT_FOUND,
                        "GPU '" + name + "' не найден"
                ));
    }
}