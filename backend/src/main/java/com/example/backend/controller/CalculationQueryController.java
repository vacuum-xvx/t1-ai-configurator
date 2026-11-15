package com.example.backend.controller;

import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.example.backend.dto.CalculationResponseDto;
import com.example.backend.service.CalculationQueryService;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;

@RestController
@RequestMapping("/calculations")
@RequiredArgsConstructor
@Tag(name = "Расчёты")
public class CalculationQueryController {

    private final CalculationQueryService calculationQueryService;

    @GetMapping("/{id}")
    @Operation(
            summary = "Получить сохранённый расчёт",
            description = """
                    Возвращает сохранённый результат расчёта,
                    включая выбранную конфигурацию, показатели,
                    затраты и использованную версию настроек.
                    """
    )
    @ApiResponses({
                @ApiResponse(
                        responseCode = "200",
                        description = "Расчёт найден"
                ),
                @ApiResponse(
                        responseCode = "404",
                        description = "Расчёт не найден"
                )
        })
        
        
        public ResponseEntity<CalculationResponseDto> getById(@PathVariable Long id) {
                return ResponseEntity.ok(
                        calculationQueryService.getById(id)
                );
    }
}