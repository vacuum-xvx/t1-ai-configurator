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

import com.example.backend.dto.GpuConfigurationRequestDto;
import com.example.backend.dto.GpuConfigurationResponseDto;
import com.example.backend.entity.GpuConfiguration;
import com.example.backend.service.GpuConfigurationService;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;

@RestController
@RequestMapping("/configurations")
@RequiredArgsConstructor
@Tag(name = "Конфигурации", description = "Управление готовыми GPU-конфигурациями")
public class GpuConfigurationController {

    private final GpuConfigurationService configurationService;

    @GetMapping
    @Operation(summary = "Получить список конфигураций")
    public ResponseEntity<List<GpuConfigurationResponseDto>> getAll(
            @RequestParam(required = false) String search,
            @RequestParam(required = false) String loadType,
            @RequestParam(required = false) String gpuName
    ) {

        List<GpuConfigurationResponseDto> result = configurationService
                .getAll(search, loadType, gpuName)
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

        GpuConfiguration configuration =
                configurationService.getById(id);

        return ResponseEntity.ok(toDto(configuration));
    }

    @PostMapping(consumes = MediaType.APPLICATION_JSON_VALUE)
    @Operation(
    summary = "Создать конфигурацию",
    description = "Создаёт готовую конфигурацию GPU.",
    requestBody = @io.swagger.v3.oas.annotations.parameters.RequestBody(
        required = true,
        content = @io.swagger.v3.oas.annotations.media.Content(
            mediaType = "application/json",
            examples = @io.swagger.v3.oas.annotations.media.ExampleObject(
                name = "Инференс 70B",
                value = """
                {
                  "name": "Инференс 70B - 16 бит",
                  "loadType": "чат-бот",
                  "gpuName": "NVIDIA H100 PCIe 80GB",
                  "cardsPerServer": 8,
                  "servers": 1,
                  "rackLimitKw": 8,
                  "source": "https://example.com/configuration",
                  "sourceDate": "2026-11-04",
                  "platformId": 1
                }
                """
            )
        )
    )
)
    public ResponseEntity<GpuConfigurationResponseDto> create(
            @Valid @RequestBody GpuConfigurationRequestDto dto
    ) {

        GpuConfiguration configuration =
                configurationService.create(dto);

        return ResponseEntity
                .status(HttpStatus.CREATED)
                .body(toDto(configuration));
    }

    @PutMapping(value = "/{id}", consumes = MediaType.APPLICATION_JSON_VALUE)
    @Operation(
    summary = "Изменить конфигурацию",
    description = "Полностью обновляет конфигурацию по ID.",
    requestBody = @io.swagger.v3.oas.annotations.parameters.RequestBody(
        required = true,
        content = @io.swagger.v3.oas.annotations.media.Content(
            mediaType = "application/json",
            examples = @io.swagger.v3.oas.annotations.media.ExampleObject(
                name = "Обновление конфигурации",
                value = """
                {
                  "name": "Инференс 70B - 16 бит",
                  "loadType": "чат-бот",
                  "gpuName": "NVIDIA H100 PCIe 80GB",
                  "cardsPerServer": 8,
                  "servers": 1,
                  "rackLimitKw": 8,
                  "source": "https://example.com/configuration",
                  "sourceDate": "2026-11-04",
                  "platformId": 1
                }
                """
            )
        )
    )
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

    private GpuConfigurationResponseDto toDto(
            GpuConfiguration configuration
    ) {

        return new GpuConfigurationResponseDto(
                configuration.getId(),
                configuration.getName(),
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
                        : configuration.getPlatform().getName()
        );
    }
}
