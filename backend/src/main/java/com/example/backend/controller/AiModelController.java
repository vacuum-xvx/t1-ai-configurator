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

import com.example.backend.dto.AiModelRequestDto;
import com.example.backend.dto.AiModelResponseDto;
import com.example.backend.entity.AiModel;
import com.example.backend.service.AiModelService;
import com.example.backend.util.PaginationSlice;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;

@RestController
@RequestMapping("/models")
@SecurityRequirement(name = "sessionCookie")
@RequiredArgsConstructor
@Tag(name = "Модели", description = "Управление справочником моделей ИИ")
public class AiModelController {

    private final AiModelService aiModelService;

    @GetMapping
    @Operation(summary = "Получить список моделей")
    public ResponseEntity<List<AiModelResponseDto>> getAll(
            @RequestParam(required = false) String search,
            @RequestParam(required = false) Integer offset,
            @RequestParam(required = false) Integer limit
    ) {
        List<AiModelResponseDto> result = PaginationSlice.slice(aiModelService.getAll(search), offset, limit)
                .stream()
                .map(this::toDto)
                .toList();
        return ResponseEntity.ok(result);
    }

    @GetMapping("/{id}")
    @Operation(summary = "Получить модель по ID")
    public ResponseEntity<AiModelResponseDto> getById(@PathVariable Long id) {
        AiModel model = aiModelService.getById(id);
        return ResponseEntity.ok(toDto(model));
    }

    @PostMapping(consumes = MediaType.APPLICATION_JSON_VALUE)
    @Operation(
    summary = "Создать модель",
    description = "Добавляет новую модель ИИ в справочник.",
    requestBody = @io.swagger.v3.oas.annotations.parameters.RequestBody(
        description = "Данные новой модели",
        required = true,
        content = @io.swagger.v3.oas.annotations.media.Content(
            mediaType = "application/json",
            examples = @io.swagger.v3.oas.annotations.media.ExampleObject(
                name = "Llama 3.3 70B",
                value = """
                {
                  "name": "Llama 3.3 70B",
                  "developer": "Meta",
                  "paramsMrd": 70,
                  "maxContextTokens": 131072,
                  "modality": "text",
                  "precisions": "BF16;FP8",
                  "layersCount": 80,
                  "attentionHeads": 64,
                  "kvHeads": 8,
                  "headSize": 128,
                  "source": "https://example.com/model",
                  "sourceDate": "2026-11-03",
                  "activeParamsMrd": null,
                  "hfId": "meta-llama/Llama-3.1-8B-Instruct"
                }
                """
                )
            )
        )
    )
    public ResponseEntity<AiModelResponseDto> create(@Valid @RequestBody AiModelRequestDto dto) {
        AiModel model = aiModelService.create(dto);
        return ResponseEntity.status(HttpStatus.CREATED).body(toDto(model));
    }

    @PutMapping(value = "/{id}", consumes = MediaType.APPLICATION_JSON_VALUE)
    @Operation(
    summary = "Изменить модель",
    description = "Полностью обновляет данные модели по ID.",
    requestBody = @io.swagger.v3.oas.annotations.parameters.RequestBody(
        required = true,
        content = @io.swagger.v3.oas.annotations.media.Content(
            mediaType = "application/json",
            examples = @io.swagger.v3.oas.annotations.media.ExampleObject(
                name = "Обновление модели",
                value = """
                {
                  "name": "Llama 3.3 70B",
                  "developer": "Meta",
                  "paramsMrd": 70,
                  "maxContextTokens": 131072,
                  "modality": "text",
                  "precisions": "BF16;FP8",
                  "quantizationMethod": "AWQ",
                  "layersCount": 80,
                  "attentionHeads": 64,
                  "kvHeads": 8,
                  "headSize": 128,
                  "source": "https://example.com/model",
                  "sourceDate": "2026-11-03",
                  "activeParamsMrd": null,
                  "hfId": "meta-llama/Llama-3.1-8B-Instruct"
                }
                """
            )
        )
    )
)
    public ResponseEntity<AiModelResponseDto> update(@PathVariable Long id, @Valid @RequestBody AiModelRequestDto dto) {
        AiModel model = aiModelService.update(id, dto);
        return ResponseEntity.ok(toDto(model));
    }

    @DeleteMapping("/{id}")
    @Operation(summary = "Удалить модель")
    public ResponseEntity<Void> delete(@PathVariable Long id) {
        aiModelService.delete(id);
        return ResponseEntity.noContent().build();
    }

    private AiModelResponseDto toDto(AiModel model) {

        return new AiModelResponseDto(
                model.getId(),
                model.getName(),
                model.getDeveloper(),
                model.getParamsMrd(),
                model.getMaxContextTokens(),
                model.getModality(),
                model.getPrecisions(),
                model.getQuantizationMethod(),
                model.getLayersCount(),
                model.getFullAttentionLayersCount(),
                model.getLinearAttentionLayersCount(),
                model.getAttentionHeads(),
                model.getKvHeads(),
                model.getHeadSize(),
                model.getSource(),
                model.getSourceDate(),
                model.getActiveParamsMrd(),
                model.getHfId()
        );
    }
}
