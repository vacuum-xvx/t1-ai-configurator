package com.example.backend.controller;

import com.example.backend.dto.MemoryCalculationRequest;
import com.example.backend.dto.MemoryCalculationResult;
import com.example.backend.service.MemoryCalculationService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/calculations")
@RequiredArgsConstructor
@Tag(name = "Расчёты", description = "Расчёт видеопамяти и размещения моделей на GPU")
public class MemoryCalculationController {
    private final MemoryCalculationService memoryCalculationService;

    @PostMapping("/memory")
    @Operation(summary = "Рассчитать видеопамять и подобрать количество GPU")
    public ResponseEntity<MemoryCalculationResult> calculate(
            @Valid @RequestBody MemoryCalculationRequest request) {
        return ResponseEntity.ok(memoryCalculationService.calculate(request));
    }
}
