package com.example.backend.controller;

import java.util.List;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.example.backend.dto.CostItemCreateRequest;
import com.example.backend.dto.SettingsVersionListDto;
import com.example.backend.dto.SettingsVersionRequestDto;
import com.example.backend.dto.SettingsVersionResponseDto;
import com.example.backend.service.SettingsVersionService;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.ExampleObject;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;

@RestController
@RequestMapping("/settings")
@SecurityRequirement(name = "sessionCookie")
@RequiredArgsConstructor
@Tag(name = "Настройки", description = "Версионирование коэффициентов и статей затрат")
public class SettingController {

    private final SettingsVersionService settingsVersionService;

    @GetMapping
    @Operation(summary = "Получить текущую версию настроек")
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
                    """,
            requestBody = @io.swagger.v3.oas.annotations.parameters.RequestBody(
                    required = true,
                    description = "Полный набор коэффициентов и статей затрат",
                    content = @Content(
                            mediaType = "application/json",
                            schema = @Schema(
                                    implementation = SettingsVersionRequestDto.class
                            ),
                            examples = @ExampleObject(
                                    name = "Новая версия настроек",
                                    summary = "Пример заполненных настроек",
                                    value = """
                                    {
                                    "author": "Администратор",
                                    "comment": "Обновление коэффициентов и расходов",
                                    "settings": [
                                        {
                                        "settingKey": "memory_share",
                                        "value": 0.9,
                                        "unit": "доля",
                                        "source": "https://example.com/memory",
                                        "sourceDate": "2026-11-18",
                                        "comment": "Доля доступной памяти GPU"
                                        },
                                        {
                                        "settingKey": "activation_reserve",
                                        "value": 1.2,
                                        "unit": "коэффициент",
                                        "source": "https://example.com/reserve",
                                        "sourceDate": "2026-11-18",
                                        "comment": "Резерв на активации"
                                        },
                                        {
                                        "settingKey": "rps_reserve",
                                        "value": 20,
                                        "unit": "%",
                                        "source": "https://example.com/rps",
                                        "sourceDate": "2026-11-18",
                                        "comment": "Резерв по RPS"
                                        }
                                    ],
                                    "costItems": [
                                        {
                                        "name": "Электроэнергия",
                                        "calculationType": "PER_SERVER_PER_YEAR",
                                        "value": 120000,
                                        "enabled": true
                                        },
                                        {
                                        "name": "Техническое обслуживание",
                                        "calculationType": "FIXED_PER_YEAR",
                                        "value": 50000,
                                        "enabled": true
                                        },
                                        {
                                        "name": "Гарантийное обслуживание",
                                        "calculationType": "CAPEX_PERCENT_PER_YEAR",
                                        "value": 5,
                                        "enabled": true
                                        }
                                    ]
                                    }
                                    """
                            )
                    )
            )
    )
    @ApiResponses({
            @ApiResponse(
                    responseCode = "201",
                    description = "Новая версия настроек успешно создана"
            ),
            @ApiResponse(
                    responseCode = "400",
                    description = "Некорректные данные настроек"
            )
    })
    public ResponseEntity<SettingsVersionResponseDto> createVersion(@Valid @RequestBody SettingsVersionRequestDto request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(settingsVersionService.createVersion(request));
    }

    @GetMapping("/versions")
    @Operation(summary = "Получить список версий настроек")
    public ResponseEntity<List<SettingsVersionListDto>> getVersions() {
        return ResponseEntity.ok(settingsVersionService.getVersions());
    }

    @GetMapping("/versions/{id}")
    @Operation(summary = "Получить конкретную версию настроек")
    public ResponseEntity<SettingsVersionResponseDto> getById(@PathVariable Long id) {
        return ResponseEntity.ok(settingsVersionService.getById(id));
    }

    @PostMapping("/cost-items")
    @Operation(summary = "Добавить статью затрат TCO",
                description = """
                        Создаёт новую версию настроек, копирует прежние
                        коэффициенты и статьи затрат и добавляет новую статью.
                        Доступно пользователям USER и ADMIN.
                        """,
                security = @SecurityRequirement(name = "csrfToken")
    )
    public ResponseEntity<SettingsVersionResponseDto> addCostItem(@Valid @RequestBody CostItemCreateRequest request, org.springframework.security.core.Authentication authentication) {
        return ResponseEntity.status(HttpStatus.CREATED).body(settingsVersionService.addCostItem(request, authentication.getName()));
    }
}