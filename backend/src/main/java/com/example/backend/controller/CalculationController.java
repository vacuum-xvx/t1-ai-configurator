package com.example.backend.controller;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.example.backend.dto.CalculationRequestDto;
import com.example.backend.dto.CalculationRerunResponseDto;
import com.example.backend.dto.CalculationResponseDto;
import com.example.backend.service.CalculationExecutionService;
import com.example.backend.service.CalculationQueryService;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.ExampleObject;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;

@RestController
@RequestMapping("/calculations")
@RequiredArgsConstructor
@Tag(
        name = "Расчёты",
        description = "Создание и повторный запуск расчётов конфигураций AI"
)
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
            requestBody = @io.swagger.v3.oas.annotations.parameters.RequestBody(
                    required = true,
                    content = @Content(
                            schema = @Schema(
                                    implementation = CalculationRequestDto.class
                            ),
                            examples = @ExampleObject(
                                    name = "Новый подбор",
                                    value = """
                                    {
                                      "scenario": "NEW_SELECTION",
                                      "model": {
                                        "modelId": 1,
                                        "maxContextTokens": 131072
                                      },
                                      "weightsPrecision": "FP16",
                                      "kvPrecision": "FP16",
                                      "load": {
                                        "inputTokens": 2000,
                                        "outputTokens": 500,
                                        "contextTokens": 4096,
                                        "sessions": 16,
                                        "targetTtftSeconds": 0.45,
                                        "targetTpotMs": 40,
                                        "targetRps": 5
                                      },
                                      "equipment": null,
                                      "author": "user",
                                      "comment": "Первичный подбор"
                                    }
                                    """
                            )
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
                                        "createdAt": "2026-11-15T18:00:00",
                                        "author": "user",
                                        "scenario": "NEW_SELECTION",
                                        "settingsVersionId": 1,
                                        "applicationVersion": "2.1.0",
                                        "selected": {
                                            "modelId": 1,
                                            "modelName": "Llama 3.1 8B",
                                            "gpuId": 1,
                                            "gpuName": "NVIDIA H100",
                                            "platformId": null,
                                            "platformName": null,
                                            "tp": 1,
                                            "gpuCount": 1,
                                            "tests": []
                                        },
                                        "rejectedCandidates": [],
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
                                            "speedLevel": "Высокая",
                                            "speedStatus": "Укладывается",
                                            "rps": 5.0,
                                            "throughput": 80.0,
                                            "targetRps": 5.0,
                                            "achievedRps": 5.0,
                                            "usedTests": [],
                                            "ttftK": 1.0,
                                            "tpotK": 1.0
                                            },
                                            "placement": {
                                            "rpsCopies": 1,
                                            "sessionCopies": 1,
                                            "reserveCopies": 0,
                                            "totalCopies": 1,
                                            "cardsPerCopy": 1,
                                            "copiesPerServer": 1,
                                            "servers": 1,
                                            "serverPowerKw": 1.2,
                                            "serversPerRack": 5,
                                            "racks": 1,
                                            "totalPowerKw": 1.2
                                            },
                                            "cost": {
                                            "capexRub": 5000000.0,
                                            "electricityPerYearRub": 120000.0,
                                            "warrantyPerYearRub": 500000.0,
                                            "otherCostsPerYearRub": 0.0,
                                            "horizonYears": 5,
                                            "totalTcoRub": 8100000.0
                                            },
                                            "yearlyCosts": [
                                            {
                                                "year": 1,
                                                "capexRub": 5000000.0,
                                                "electricityRub": 120000.0,
                                                "warrantyRub": 500000.0,
                                                "otherCostsRub": 0.0,
                                                "totalRub": 5620000.0
                                            }
                                            ]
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
            @Valid @RequestBody CalculationRequestDto request) {

        CalculationResponseDto response =
                calculationExecutionService.create(request);

        return ResponseEntity
                .status(HttpStatus.CREATED)
                .body(response);
    }

    @PostMapping("/{id}/rerun")
    @Operation(
            summary = "Повторный запуск расчёта",
            description = """
                    Повторяет расчёт по сохранённым входным данным,
                    снимку каталога и версии настроек.
                    """
    )
        public ResponseEntity<CalculationRerunResponseDto> rerun(
                @PathVariable Long id) {

        return ResponseEntity.ok(
                calculationQueryService.rerun(id)
        );
        }
}