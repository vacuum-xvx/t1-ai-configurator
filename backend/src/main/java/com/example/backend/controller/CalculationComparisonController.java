package com.example.backend.controller;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import com.example.backend.dto.CalculationComparisonRequestDto;
import com.example.backend.dto.CalculationComparisonResponseDto;
import com.example.backend.service.CalculationComparisonService;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.responses.ApiResponses;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;

@RestController
@RequestMapping("/comparisons")
@RequiredArgsConstructor
@Validated
@Tag(name = "Сравнения расчётов")
@SecurityRequirement(name = "sessionCookie")
public class CalculationComparisonController {

    private final CalculationComparisonService comparisonService;

    @PostMapping
    @Operation(summary = "Создать сравнение двух вариантов расчёта", security = {@SecurityRequirement(name = "csrfToken")})
    @ApiResponses({
            @ApiResponse(
                    responseCode = "201",
                    description = "Сравнение создано и сохранено"
            ),
            @ApiResponse(
                    responseCode = "400",
                    description = "Некорректный запрос или отсутствует кандидат"
            ),
            @ApiResponse(
                    responseCode = "404",
                    description = "Один из расчётов не найден"
            )
    })
    public ResponseEntity<CalculationComparisonResponseDto> create(@Valid @RequestBody CalculationComparisonRequestDto request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(comparisonService.create(request));
    }

    @GetMapping
    @Operation(summary = "Получить историю сравнений", security = {@SecurityRequirement(name = "csrfToken")})
    public ResponseEntity<CalculationComparisonService.HistoryDto> getHistory(@Parameter(description = "Номер страницы, начиная с 0") @RequestParam(defaultValue = "0") int page, @Parameter(description = "Размер страницы от 1 до 100") @RequestParam(defaultValue = "20") int size) {
        return ResponseEntity.ok(comparisonService.getHistory(page, size));
    }

    @GetMapping("/{id}")
    @Operation(summary = "Получить сохранённое сравнение по ID", security = {@SecurityRequirement(name = "csrfToken")})
    @ApiResponses({
            @ApiResponse(
                    responseCode = "200",
                    description = "Сравнение найдено"
            ),
            @ApiResponse(
                    responseCode = "404",
                    description = "Сравнение не найдено"
            )
    })
    public ResponseEntity<CalculationComparisonResponseDto> getById(@PathVariable Long id) {
        return ResponseEntity.ok(comparisonService.getById(id));
    }

    @PostMapping("/{id}/share")
    @Operation(summary = "Включить доступ к сравнению по ссылке",
            description = "Возвращает сравнение с токеном shareToken; ссылка – /shared/compare/{shareToken}. Повторный вызов вернёт тот же токен.",
            security = {@SecurityRequirement(name = "csrfToken")})
    public ResponseEntity<CalculationComparisonResponseDto> share(@PathVariable Long id) {
        return ResponseEntity.ok(comparisonService.share(id));
    }

    @DeleteMapping("/{id}/share")
    @Operation(summary = "Закрыть доступ к сравнению по ссылке", security = {@SecurityRequirement(name = "csrfToken")})
    public ResponseEntity<Void> unshare(@PathVariable Long id) {
        comparisonService.unshare(id);
        return ResponseEntity.noContent().build();
    }

}