package com.example.backend.controller;

import java.util.List;

import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import com.example.backend.dto.GpuConfigurationRequestDto;
import com.example.backend.dto.GpuConfigurationResponseDto;
import com.example.backend.entity.ConfigurationType;
import com.example.backend.entity.GpuConfiguration;
import com.example.backend.service.GpuConfigurationService;
import com.example.backend.util.PaginationSlice;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;

@RestController
@RequestMapping("/configurations")
@SecurityRequirement(name = "sessionCookie")
@RequiredArgsConstructor
@Tag(name = "Конфигурации", description = "Управление GPU-конфигурациями и сборками")
public class GpuConfigurationController {

    private final GpuConfigurationService configurationService;

    @GetMapping
    @Operation(
            summary = "Получить список конфигураций",
            description = "Поддерживает фильтрацию по типу PRESET или BUILD."
    )
    public ResponseEntity<List<GpuConfigurationResponseDto>> getAll(
            @RequestParam(required = false) String search,
            @RequestParam(required = false) String loadType,
            @RequestParam(required = false) String gpuName,
            @RequestParam(required = false) String type,
            @RequestParam(required = false) Integer offset,
            @RequestParam(required = false) Integer limit
    ) {
        ConfigurationType configurationType = parseType(type);

        List<GpuConfigurationResponseDto> result = PaginationSlice.slice(
                        configurationService.getAll(search, loadType, gpuName, configurationType),
                        offset,
                        limit)
                .stream()
                .map(this::toDto)
                .toList();

        return ResponseEntity.ok(result);
    }

    @GetMapping("/{id}")
    @Operation(summary = "Получить конфигурацию по ID")
    public ResponseEntity<GpuConfigurationResponseDto> getById(
            @PathVariable Long id
    ) {
        GpuConfiguration configuration = configurationService.getById(id);
        return ResponseEntity.ok(toDto(configuration));
    }

    @PostMapping(consumes = MediaType.APPLICATION_JSON_VALUE)
    @Operation(
            summary = "Создать конфигурацию или сборку",
            description = """
                    PRESET – готовая конфигурация GPU.
                    BUILD – сборка с моделью, параметрами параллелизма
                    и хотя бы одним тестом с TTFT p99 и TPOT p99.
                    """
    )
    public ResponseEntity<GpuConfigurationResponseDto> create(
            @Valid @RequestBody GpuConfigurationRequestDto dto
    ) {
        GpuConfiguration configuration = configurationService.create(dto);

        return ResponseEntity
                .status(HttpStatus.CREATED)
                .body(toDto(configuration));
    }

    @PutMapping(value = "/{id}", consumes = MediaType.APPLICATION_JSON_VALUE)
    @Operation(
            summary = "Изменить конфигурацию или сборку",
            description = "Полностью обновляет конфигурацию по ID."
    )
    public ResponseEntity<GpuConfigurationResponseDto> update(
            @PathVariable Long id,
            @Valid @RequestBody GpuConfigurationRequestDto dto
    ) {
        GpuConfiguration configuration =
                configurationService.update(id, dto);

        return ResponseEntity.ok(toDto(configuration));
    }

    @DeleteMapping("/{id}")
    @Operation(summary = "Удалить конфигурацию")
    public ResponseEntity<Void> delete(
            @PathVariable Long id
    ) {
        configurationService.delete(id);
        return ResponseEntity.noContent().build();
    }

    private ConfigurationType parseType(String type) {
        if (type == null || type.isBlank()) {
            return null;
        }

        try {
            return ConfigurationType.valueOf(type.trim().toUpperCase());
        } catch (IllegalArgumentException exception) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Недопустимый тип конфигурации. Допустимые значения: PRESET, BUILD"
            );
        }
    }

    private GpuConfigurationResponseDto toDto(
            GpuConfiguration configuration
    ) {
        return new GpuConfigurationResponseDto(
                configuration.getId(),
                configuration.getName(),
                configuration.getConfigurationType(),
                configuration.getLoadType(),
                configuration.getGpu().getName(),
                configuration.getCardsPerServer(),
                configuration.getServers(),
                configuration.getRackLimitKw(),
                configuration.getSource(),
                configuration.getSourceDate(),
                configuration.getPlatform() == null
                        ? null
                        : configuration.getPlatform().getId(),
                configuration.getPlatform() == null
                        ? null
                        : configuration.getPlatform().getName(),
                configuration.getModel() == null
                        ? null
                        : configuration.getModel().getId(),
                configuration.getModel() == null
                        ? null
                        : configuration.getModel().getName(),
                configuration.getTp(),
                configuration.getWeightsPrecision(),
                configuration.getKvPrecision(),
                configuration.getQuantizationMethod(),
                configuration.getTests() == null
                        ? List.of()
                        : configuration.getTests().stream()
                                .map(test -> test.getId())
                                .sorted()
                                .toList(),
                configuration.getFromPlatformId()
        );
    }
}