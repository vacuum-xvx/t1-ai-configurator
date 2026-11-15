package com.example.backend.controller;

import java.util.List;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.example.backend.dto.SettingsVersionListDto;
import com.example.backend.dto.SettingsVersionRequestDto;
import com.example.backend.dto.SettingsVersionResponseDto;
import com.example.backend.service.SettingsVersionService;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;

@RestController
@RequestMapping("/settings")
@RequiredArgsConstructor
@Tag(
    name = "Настройки",
    description = "Версионирование коэффициентов и статей затрат"
)
public class SettingController {

    private final SettingsVersionService settingsVersionService;

    @GetMapping
    @Operation(
        summary = "Получить текущую версию настроек"
    )
    public ResponseEntity<SettingsVersionResponseDto> getCurrent() {

        return ResponseEntity.ok(
            settingsVersionService.getCurrent()
        );
    }

    @PutMapping
    @Operation(
        summary = "Создать новую версию настроек",
        description = """
            Создаёт новую неизменяемую версию настроек.
            Все коэффициенты и статьи затрат передаются полностью.
            Предыдущие версии сохраняются без изменений.
            """
    )
    public ResponseEntity<SettingsVersionResponseDto> createVersion(
            @Valid @RequestBody SettingsVersionRequestDto request) {

        return ResponseEntity
                .status(HttpStatus.CREATED)
                .body(settingsVersionService.createVersion(request));
    }

    @GetMapping("/versions")
    @Operation(
        summary = "Получить список версий настроек"
    )
    public ResponseEntity<List<SettingsVersionListDto>> getVersions() {

        return ResponseEntity.ok(
            settingsVersionService.getVersions()
        );
    }

    @GetMapping("/versions/{id}")
    @Operation(
        summary = "Получить конкретную версию настроек"
    )
    public ResponseEntity<SettingsVersionResponseDto> getById(
            @PathVariable Long id) {

        return ResponseEntity.ok(
            settingsVersionService.getById(id)
        );
    }
}