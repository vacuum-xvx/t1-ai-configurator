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
                            description = "Расчёт сохранён",
                            content = @Content(
                                    schema = @Schema(
                                            implementation =
                                                    CalculationResponseDto.class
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