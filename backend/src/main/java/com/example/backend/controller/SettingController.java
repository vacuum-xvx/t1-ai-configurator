package com.example.backend.controller;

import com.example.backend.dto.SettingDto;
import com.example.backend.dto.SettingUpdateRequestDto;
import com.example.backend.service.SettingService;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;

import jakarta.validation.Valid;

import lombok.RequiredArgsConstructor;

import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/settings")
@RequiredArgsConstructor
@Tag(name = "Настройки", description = "Чтение и изменение коэффициентов приложения")
public class SettingController {

    private final SettingService settingService;

    @GetMapping
    @Operation(summary = "Получить все настройки")
    public ResponseEntity<List<SettingDto>> getAll() {

        return ResponseEntity.ok(settingService.getAll());
    }

    @PutMapping
    @Operation(
    summary = "Изменить настройки",
    description = "Изменяет значения одного или нескольких коэффициентов.",
    requestBody = @io.swagger.v3.oas.annotations.parameters.RequestBody(
        required = true,
        content = @io.swagger.v3.oas.annotations.media.Content(
            mediaType = "application/json",
            examples = @io.swagger.v3.oas.annotations.media.ExampleObject(
                name = "Изменение коэффициентов",
                value = """
                {
                  "settings": {
                    "activation_runtime_reserve": 1.3,
                    "card_memory_share": 0.85,
                    "rack_power_limit_kw": 10.0
                  }
                }
                """
            )
        )
    )
)
    public ResponseEntity<List<SettingDto>> update(
            @Valid @RequestBody SettingUpdateRequestDto dto
    ) {

        return ResponseEntity.ok(settingService.update(dto));
    }
}