package com.example.backend.controller;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import com.example.backend.dto.CalculationRequestDto;
import com.example.backend.dto.CalculationRerunResponseDto;
import com.example.backend.dto.CalculationResponseDto;
import com.example.backend.service.CalculationExecutionService;
import com.example.backend.service.CalculationQueryService;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.ExampleObject;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;

@RestController
@RequestMapping("/calculations")
@SecurityRequirement(name = "sessionCookie")
@RequiredArgsConstructor
@Tag(name = "Расчёты", description = "Создание и повторный запуск расчётов конфигураций AI")
public class CalculationController {

    private final CalculationExecutionService calculationExecutionService;
    private final CalculationQueryService calculationQueryService;

    @PostMapping
    @Operation(
            summary = "Создать расчёт конфигурации",
            description = """
                    Создаёт новый расчёт. Backend автоматически перебирает
                    видеокарты из каталога и подбирает допустимое количество GPU.
                    """,
            security = @SecurityRequirement(name = "csrfToken"),
            requestBody = @io.swagger.v3.oas.annotations.parameters.RequestBody(
                    required = true,
                    content = @Content(
                            schema = @Schema(
                                    implementation = CalculationRequestDto.class
                            ),
                            examples = {
                                    @ExampleObject(
                                            name = "CHAT – диалоговая нагрузка",
                                            value = """
                                                    {
                                                    "scenario": "NEW_SELECTION",
                                                    "model": {
                                                        "modelId": 11,
                                                        "maxContextTokens": 131072
                                                    },
                                                    "weightsPrecision": "FP16",
                                                    "kvPrecision": "FP16",
                                                    "load": {
                                                        "profile": "CHAT",
                                                        "inputTokens": 2000,
                                                        "outputTokens": 500,
                                                        "contextTokens": 4096,
                                                        "sessionsPerCopy": 16,
                                                        "totalSessions": 16,
                                                        "targetTtftSeconds": 0.45,
                                                        "targetTpotMs": 40,
                                                        "targetRps": 5,
                                                        "rpsReservePercent": 20
                                                    },
                                                    "equipment": null,
                                                    "author": "user",
                                                    "comment": "Расчёт с профилем CHAT"
                                                    }
                                                    """
                                    ),
                                    @ExampleObject(
                                            name = "RAG – нагрузка с поиском",
                                            value = """
                                                    {
                                                    "scenario": "NEW_SELECTION",
                                                    "model": {
                                                        "modelId": 11,
                                                        "maxContextTokens": 131072
                                                    },
                                                    "weightsPrecision": "FP16",
                                                    "kvPrecision": "FP16",
                                                    "load": {
                                                        "profile": "RAG",
                                                        "inputTokens": 4000,
                                                        "outputTokens": 500,
                                                        "contextTokens": 8192,
                                                        "sessionsPerCopy": 16,
                                                        "totalSessions": 32,
                                                        "targetTtftSeconds": 0.8,
                                                        "targetTpotMs": 50,
                                                        "targetRps": 5,
                                                        "rpsReservePercent": 20
                                                    },
                                                    "equipment": null,
                                                    "author": "user",
                                                    "comment": "Расчёт с профилем RAG"
                                                    }
                                                    """
                                    ),
                                    @ExampleObject(
                                            name = "BATCH – пакетная нагрузка",
                                            value = """
                                                    {
                                                    "scenario": "NEW_SELECTION",
                                                    "model": {
                                                        "modelId": 11,
                                                        "maxContextTokens": 131072
                                                    },
                                                    "weightsPrecision": "FP16",
                                                    "kvPrecision": "FP16",
                                                    "load": {
                                                        "profile": "BATCH",
                                                        "inputTokens": 4000,
                                                        "outputTokens": 2000,
                                                        "contextTokens": 8192,
                                                        "sessionsPerCopy": 32,
                                                        "totalSessions": 128,
                                                        "targetTtftSeconds": 2.0,
                                                        "targetTpotMs": 100,
                                                        "targetRps": 0,
                                                        "rpsReservePercent": 20
                                                    },
                                                    "equipment": null,
                                                    "author": "user",
                                                    "comment": "Расчёт с профилем BATCH"
                                                    }
                                                    """
                                    ),
                                    @ExampleObject(
                                            name = "MANUAL – ручной ввод нагрузки",
                                            value = """
                                                    {
                                                    "scenario": "NEW_SELECTION",
                                                    "model": {
                                                        "modelId": 11,
                                                        "maxContextTokens": 131072
                                                    },
                                                    "weightsPrecision": "FP16",
                                                    "kvPrecision": "FP16",
                                                    "load": {
                                                        "profile": "MANUAL",
                                                        "inputTokens": 2000,
                                                        "outputTokens": 500,
                                                        "contextTokens": 4096,
                                                        "sessionsPerCopy": 16,
                                                        "totalSessions": 16,
                                                        "targetTtftSeconds": 0.45,
                                                        "targetTpotMs": 40,
                                                        "targetRps": 5,
                                                        "rpsReservePercent": 20
                                                    },
                                                    "equipment": null,
                                                    "author": "user",
                                                    "comment": "Расчёт с ручными параметрами нагрузки"
                                                    }
                                                    """
                                    )
                            }
                    )
            ),
            responses = {
                    @ApiResponse(
                        responseCode = "201",
                        description = "Расчёт выполнен",
                        content = @Content(
                                schema = @Schema(
                                        implementation = CalculationResponseDto.class
                                ),
                                examples = @ExampleObject(
                                        name = "Пример результата расчёта",
                                        value = """
                                        {
                                        "id": 42,
                                        "createdAt": "2026-11-19T18:00:00",
                                        "author": "user",
                                        "scenario": "NEW_SELECTION",
                                        "settingsVersionId": 1,
                                        "applicationVersion": "2.1.0",
                                        "selected": {
                                            "modelId": 1,
                                            "modelName": "Llama 3.1 8B",
                                            "gpuId": 1,
                                            "gpuName": "NVIDIA H100",
                                            "platformId": 2,
                                            "platformName": "HGX H100 8-GPU",
                                            "tp": 1,
                                            "gpuCount": 1,
                                            "tests": []
                                        },
                                        "rejectedCandidates": [
                                            {
                                            "gpuId": 3,
                                            "gpuName": "NVIDIA L40S",
                                            "platformId": null,
                                            "platformName": null,
                                            "gpuCount": 1,
                                            "code": "MEMORY_NOT_FIT",
                                            "message": "Недостаточно видеопамяти: не хватает 12 ГБ"
                                            }
                                        ],
                                        "result": {
                                            "memory": {
                                            "weightsGb": 16.0,
                                            "kvGb": 2.5,
                                            "totalGb": 18.5,
                                            "availableGb": 72.0
                                            },
                                            "performance": {
                                            "ttftMs": 120.0,
                                            "tpotMs": 25.0,
                                            "speedLevel": "Оценка",
                                            "speedStatus": "Укладывается в целевые показатели",
                                            "rps": 5.0,
                                            "throughput": 40.0,
                                            "targetRps": 5.0,
                                            "achievedRps": 5.0,
                                            "usedTests": [],
                                            "ttftK": 1.0,
                                            "tpotK": 1.0
                                            },
                                            "placement": {
                                            "rpsCopies": 1,
                                            "sessionCopies": 1,
                                            "reserveCopies": 1,
                                            "totalCopies": 2,
                                            "cardsPerCopy": 1,
                                            "totalCards": 2,
                                            "copiesPerServer": 8,
                                            "servers": 1,
                                            "serverPowerKw": 7.2,
                                            "serversPerRack": 1,
                                            "racks": 1,
                                            "totalPowerKw": 7.2
                                            },
                                            "cost": {
                                            "capexRub": 5000000.0,
                                            "electricityPerYearRub": null,
                                            "warrantyPerYearRub": null,
                                            "otherCostsPerYearRub": null,
                                            "horizonYears": null,
                                            "totalTcoRub": null
                                            },
                                            "yearlyCosts": []
                                        }
                                        }
                                        """
                                )
                        )
                    ),
                    @ApiResponse(
                            responseCode = "400",
                            description = "Некорректные входные данные"
                    ),
                    @ApiResponse(
                            responseCode = "404",
                            description = "Модель или каталог GPU не найдены"
                    )
            }
    )
    public ResponseEntity<CalculationResponseDto> create(
            @Valid @RequestBody CalculationRequestDto request,
            @Parameter(description = "Сколько вариантов каждого вида вернуть сразу; "
                    + "без параметра – все. Остальные – через /calculations/{id}/candidates")
            @RequestParam(required = false) Integer candidateLimit,
            Authentication authentication) {
        if (authentication == null || !authentication.isAuthenticated() || authentication.getName() == null || authentication.getName().isBlank()) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Не удалось определить авторизованного пользователя");
        }
        CalculationResponseDto response = calculationExecutionService.create(request, authentication.getName(), candidateLimit);
        return ResponseEntity.status(HttpStatus.CREATED).body(response.sliceCandidates(candidateLimit));
    }

    @PostMapping("/preview")
    @Operation(summary = "Расчёт без сохранения",
            description = """
                    Те же формулы и текущая версия настроек, но результат не попадает в историю.
                    Нужен для графиков чувствительности: как меняются память, скорость и стоимость
                    при изменении одного параметра нагрузки.
                    """,
            security = @SecurityRequirement(name = "csrfToken"))
    public ResponseEntity<CalculationResponseDto> preview(
            @Valid @RequestBody CalculationRequestDto request,
            @RequestParam(required = false) Integer candidateLimit
    ) {
        return ResponseEntity.ok(calculationExecutionService.preview(request, candidateLimit).sliceCandidates(candidateLimit));
    }

    @PostMapping("/preview-batch")
    @Operation(summary = "Пакетный расчёт без сохранения",
            description = "Рассчитывает несколько точек чувствительности за один HTTP-запрос без записи в историю.",
            security = @SecurityRequirement(name = "csrfToken"))
    public ResponseEntity<java.util.List<CalculationResponseDto>> previewBatch(
            @RequestBody java.util.List<@Valid CalculationRequestDto> requests
    ) {
        return ResponseEntity.ok(calculationExecutionService.previewBatch(requests));
    }

    @PostMapping("/{id}/rerun")
    @Operation(summary = "Повторный запуск расчёта",
            description = """
                    Повторяет расчёт по сохранённым входным данным,
                    снимку каталога и версии настроек.
                    """
    )
    public ResponseEntity<CalculationRerunResponseDto> rerun(@PathVariable Long id) {
        return ResponseEntity.ok(calculationQueryService.rerun(id));
    }
}