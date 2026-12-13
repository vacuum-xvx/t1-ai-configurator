package com.example.backend.controller;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import com.example.backend.dto.CalculationComparisonResponseDto;
import com.example.backend.service.ComparisonRefreshService;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;

@Tag(name = "Сравнения")
@RestController
@RequestMapping("/comparisons")
@RequiredArgsConstructor
public class ComparisonRefreshController {

    private final ComparisonRefreshService refreshService;

    @Operation(summary = "Обновить сравнение под новые тесты",
            description = "Пересчитывает оба варианта с текущими тестами и сохраняет новое сравнение. Старое не меняется.")
    @PostMapping("/{id}/refresh")
    public ResponseEntity<CalculationComparisonResponseDto> refresh(@PathVariable Long id, Authentication auth) {
        return ResponseEntity.status(HttpStatus.CREATED).body(refreshService.refresh(id, auth.getName()));
    }
}
