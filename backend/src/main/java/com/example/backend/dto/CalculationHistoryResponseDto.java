package com.example.backend.dto;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;

import io.swagger.v3.oas.annotations.media.Schema;

@Schema(description = "Страница истории расчётов")
public record CalculationHistoryResponseDto(
        List<Item> content,
        int page,
        int size,
        long totalElements,
        int totalPages,
        boolean first,
        boolean last
) {

    @Schema(description = "Краткая информация о сохранённом расчёте")
    public record Item(
            Long id,
            LocalDateTime createdAt,
            String author,
            String scenario,
            Long settingsVersionId,
            String applicationVersion,
            String modelName,
            String gpuName,
            BigDecimal totalTcoRub
    ) {}
}
