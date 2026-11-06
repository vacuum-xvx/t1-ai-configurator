package com.example.backend.controller;

import com.example.backend.dto.AiModelRequestDto;
import com.example.backend.dto.AiModelResponseDto;
import com.example.backend.entity.AiModel;
import com.example.backend.service.AiModelService;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;

import jakarta.validation.Valid;

import lombok.RequiredArgsConstructor;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/models")
@RequiredArgsConstructor
@Tag(name = "Модели", description = "Управление справочником моделей ИИ")
public class AiModelController {

    private final AiModelService aiModelService;

    @GetMapping
    @Operation(summary = "Получить список моделей")
    public ResponseEntity<List<AiModelResponseDto>> getAll(
            @RequestParam(required = false) String search
    ) {
        List<AiModelResponseDto> result = aiModelService.getAll(search)
                .stream()
                .map(this::toDto)
                .toList();

        return ResponseEntity.ok(result);
    }

    @GetMapping("/{id}")
    @Operation(summary = "Получить модель по ID")
    public ResponseEntity<AiModelResponseDto> getById(
            @PathVariable Long id
    ) {
        AiModel model = aiModelService.getById(id);

        return ResponseEntity.ok(toDto(model));
    }

    @PostMapping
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
                  "sourceDate": "2026-11-03"
                }
                """
            )
        )
    )
)
    public ResponseEntity<AiModelResponseDto> create(
            @Valid @RequestBody AiModelRequestDto dto
    ) {
        AiModel model = aiModelService.create(dto);

        return ResponseEntity
                .status(HttpStatus.CREATED)
                .body(toDto(model));
    }

    @PutMapping("/{id}")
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
                  "layersCount": 80,
                  "attentionHeads": 64,
                  "kvHeads": 8,
                  "headSize": 128,
                  "source": "https://example.com/model",
                  "sourceDate": "2026-11-03"
                }
                """
            )
        )
    )
)
    public ResponseEntity<AiModelResponseDto> update(
            @PathVariable Long id,
            @Valid @RequestBody AiModelRequestDto dto
    ) {
        AiModel model = aiModelService.update(id, dto);

        return ResponseEntity.ok(toDto(model));
    }

    @DeleteMapping("/{id}")
    @Operation(summary = "Удалить модель")
    public ResponseEntity<Void> delete(
            @PathVariable Long id
    ) {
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
                model.getLayersCount(),
                model.getAttentionHeads(),
                model.getKvHeads(),
                model.getHeadSize(),
                model.getSource(),
                model.getSourceDate()
        );
    }
}
