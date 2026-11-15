package com.example.backend.controller;

import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

import com.example.backend.dto.MemoryCalculationRequest;
import com.example.backend.dto.MemoryCalculationResult;
import com.example.backend.service.MemoryCalculationService;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;

@RestController
@RequiredArgsConstructor
@Tag(
        name = "Расчёты",
        description = "Расчёт памяти, скорости и энергопотребления GPU"
)
public class MemoryCalculationController {

    private final MemoryCalculationService memoryCalculationService;

    @PostMapping("/calculate")
    @Operation(
            summary = "Рассчитать память, производительность и энергопотребление"
    )
    public ResponseEntity<MemoryCalculationResult> calculate(
            @Valid @RequestBody MemoryCalculationRequest request) {

        return ResponseEntity.ok(
                memoryCalculationService.calculate(request)
        );
    }
}