package com.example.backend.dto;

import io.swagger.v3.oas.annotations.media.Schema;
import tools.jackson.databind.JsonNode;

@Schema(description = "Результат повторного выполнения расчёта")
public record CalculationRerunResponseDto(

        Long calculationId,

        Long settingsVersionId,

        boolean identical,

        @Schema(description = "Первоначально сохранённый результат")
        JsonNode originalResult,

        @Schema(description = "Результат повторного вычисления")
        GpuComparisonResult rerunResult

) {
}