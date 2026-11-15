package com.example.backend.controller;

import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

import com.example.backend.dto.GpuComparisonResult;
import com.example.backend.dto.MemoryCalculationRequest;
import com.example.backend.service.MemoryCalculationService;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;

@RestController
@RequiredArgsConstructor
@Tag(name = "Расчёты", description = "Расчёт памяти, скорости и энергопотребления GPU")
public class MemoryCalculationController {

    private final MemoryCalculationService memoryCalculationService;

    @PostMapping("/calculate")
    @Operation(summary = "Подобрать видеокарты для модели", description = "Перебирает все видеокарты из каталога и рассчитывает подходящие конфигурации")
    public ResponseEntity<GpuComparisonResult> calculate(@Valid @RequestBody MemoryCalculationRequest request) {
        return ResponseEntity.ok(memoryCalculationService.calculateAll(request));
        }
}