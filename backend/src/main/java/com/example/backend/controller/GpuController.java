package com.example.backend.controller;

import java.util.List;

import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.example.backend.dto.GpuModelCompatibilityDto;
import com.example.backend.dto.GpuRequestDto;
import com.example.backend.dto.GpuResponseDto;
import com.example.backend.entity.Gpu;
import com.example.backend.service.GpuModelCompatibilityService;
import com.example.backend.service.GpuService;
import com.example.backend.util.PaginationSlice;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;

@RestController
@RequestMapping("/gpus")
@SecurityRequirement(name = "sessionCookie")
@RequiredArgsConstructor
@Tag(name = "GPU", description = "Управление справочником видеокарт")
public class GpuController {

    private final GpuService gpuService;
    private final GpuModelCompatibilityService compatibilityService;

    @GetMapping
    @Operation(summary = "Получить список видеокарт")
    public ResponseEntity<List<GpuResponseDto>> getAll(
            @RequestParam(required = false) String search,
            @RequestParam(required = false) Integer minVramGb,
            @RequestParam(required = false) Integer maxVramGb,
            @RequestParam(required = false) Integer offset,
            @RequestParam(required = false) Integer limit
    ) {
        List<GpuResponseDto> result = PaginationSlice.slice(gpuService.getAll(search, minVramGb, maxVramGb), offset, limit)
                .stream()
                .map(this::toDto)
                .toList();
        return ResponseEntity.ok(result);
    }

    @GetMapping("/{id}")
    @Operation(summary = "Получить видеокарту по ID")
    public ResponseEntity<GpuResponseDto> getById(@PathVariable Long id) {
        Gpu gpu = gpuService.getById(id);
        return ResponseEntity.ok(toDto(gpu));
    }

    @PostMapping(consumes = MediaType.APPLICATION_JSON_VALUE)
    @Operation(
            summary = "Добавить видеокарту",
            description = "Добавляет новую видеокарту в справочник GPU.",
            requestBody = @io.swagger.v3.oas.annotations.parameters.RequestBody(
                    required = true,
                    content = @io.swagger.v3.oas.annotations.media.Content(
                            mediaType = "application/json",
                            examples = @io.swagger.v3.oas.annotations.media.ExampleObject(
                                    name = "NVIDIA H100 PCIe 80GB",
                                    value = """
                                    {
                                    "name": "NVIDIA H100 PCIe 80GB",
                                    "vramGb": 80,
                                    "memoryBandwidthTbS": 2,
                                    "tflopsFp16": 756,
                                    "tflopsFp8": 1513,
                                    "tflopsFp4": null,
                                    "topsInt8": 1513,
                                    "powerW": 350,
                                    "formFactor": "PCIe",
                                    "priceRub": 3339700,
                                    "supportedPrecisions": "FP16;BF16;FP8;INT8",
                                    "source": "https://example.com/gpu",
                                    "sourceDate": "2026-11-03",
                                    "priceSource": "https://example.com/price",
                                    "priceDate": "2026-11-04"
                                    }
                                    """
                            )
                    )
            )
    )
    public ResponseEntity<GpuResponseDto> create(@Valid @RequestBody GpuRequestDto dto) {
        Gpu gpu = gpuService.create(dto);
        return ResponseEntity.status(HttpStatus.CREATED).body(toDto(gpu));
    }

    @PutMapping(value = "/{id}", consumes = MediaType.APPLICATION_JSON_VALUE)
    @Operation(
            summary = "Изменить видеокарту",
            description = "Полностью обновляет характеристики видеокарты по ID.",
            requestBody = @io.swagger.v3.oas.annotations.parameters.RequestBody(
                    required = true,
                    content = @io.swagger.v3.oas.annotations.media.Content(
                            mediaType = "application/json",
                            examples = @io.swagger.v3.oas.annotations.media.ExampleObject(
                                    name = "Обновление GPU",
                                    value = """
                                    {
                                    "name": "NVIDIA H100 PCIe 80GB",
                                    "vramGb": 80,
                                    "memoryBandwidthTbS": 2,
                                    "tflopsFp16": 756,
                                    "tflopsFp8": 1513,
                                    "tflopsFp4": null,
                                    "topsInt8": 1513,
                                    "powerW": 350,
                                    "formFactor": "PCIe",
                                    "priceRub": 3339700,
                                    "supportedPrecisions": "FP16;BF16;FP8;INT8",
                                    "source": "https://example.com/gpu",
                                    "sourceDate": "2026-11-03",
                                    "priceSource": "https://example.com/price",
                                    "priceDate": "2026-11-04"
                                    }
                                    """
                            )
                    )
            )
    )
    public ResponseEntity<GpuResponseDto> update(@PathVariable Long id, @Valid @RequestBody GpuRequestDto dto) {
        Gpu gpu = gpuService.update(id, dto);
        return ResponseEntity.ok(toDto(gpu));
    }

    @DeleteMapping("/{id}")
    @Operation(summary = "Удалить видеокарту")
    public ResponseEntity<Void> delete(@PathVariable Long id) {
        gpuService.delete(id);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/{id}/models")
    @Operation(
            summary = "Обратный подбор моделей по GPU",
            description = """
                    Проверяет все модели каталога на возможность размещения
                    на выбранной GPU с заданным количеством карт, контекстом,
                    числом сессий и точностями.
                    Проверяется совместимость по памяти, а не достижение
                    целевой производительности.
                    """
    )
    public ResponseEntity<List<GpuModelCompatibilityDto>> findCompatibleModels(
            @PathVariable Long id,
            @RequestParam(defaultValue = "1") Integer cardsPerServer,
            @RequestParam(defaultValue = "2048") Integer inputTokens,
            @RequestParam(defaultValue = "512") Integer outputTokens,
            @RequestParam(defaultValue = "4096") Integer contextTokens,
            @RequestParam(defaultValue = "1") Integer sessions,
            @RequestParam(defaultValue = "FP16") String weightsPrecision,
            @RequestParam(defaultValue = "FP16") String kvPrecision,
            @RequestParam(required = false) Integer offset,
            @RequestParam(required = false) Integer limit
    ) {
        return ResponseEntity.ok(
                compatibilityService.findModelsForGpu(
                        id,
                        cardsPerServer,
                        inputTokens,
                        outputTokens,
                        contextTokens,
                        sessions,
                        weightsPrecision,
                        kvPrecision,
                        offset,
                        limit
                )
        );
    }

    private static boolean isDemoRole() {
        var auth = SecurityContextHolder.getContext().getAuthentication();
        return auth != null && auth.getAuthorities().stream()
                .anyMatch(a -> "ROLE_DEMO".equals(a.getAuthority()));
    }

    private GpuResponseDto toDto(Gpu gpu) {
        boolean hidePrices = isDemoRole();
        return new GpuResponseDto(
                gpu.getId(),
                gpu.getName(),
                gpu.getVramGb(),
                gpu.getMemoryBandwidthTbS(),
                gpu.getTflopsFp16(),
                gpu.getTflopsFp8(),
                gpu.getTflopsFp4(),
                gpu.getTopsInt8(),
                gpu.getPowerW(),
                gpu.getFormFactor(),
                hidePrices ? null : gpu.getPriceRub(),
                gpu.getSupportedPrecisions(),
                gpu.getSource(),
                gpu.getSourceDate(),
                hidePrices ? null : gpu.getPriceSource(),
                hidePrices ? null : gpu.getPriceDate()
        );
    }
}
