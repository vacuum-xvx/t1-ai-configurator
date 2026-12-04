package com.example.backend.controller;

import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

import com.example.backend.dto.CalculationRequestDto;
import com.example.backend.dto.CalculationResponseDto;
import com.example.backend.service.CalculationExecutionService;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;

@RestController
@SecurityRequirement(name = "sessionCookie")
@RequiredArgsConstructor
@Tag(name = "Расчёты", description = "Расчёт конфигурации GPU")
public class MemoryCalculationController {

    private final CalculationExecutionService calculationExecutionService;

    @PostMapping("/calculate")
    @Deprecated
    @Operation(
            summary = "Устаревший endpoint расчёта",
            description = "Использует новый движок расчёта. " +
                    "Для новых интеграций используйте /api/calculations.",
            deprecated = true
    )
    public ResponseEntity<CalculationResponseDto> calculate(@Valid @RequestBody CalculationRequestDto request) {
        return ResponseEntity.ok(calculationExecutionService.create(request));
    }
}