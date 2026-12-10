package com.example.backend.dto;


import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.List;

public record CalculationComparisonResponseDto(

        Long id,
        String name,
        String author,
        LocalDateTime createdAt,

        VariantDto variantA,
        VariantDto variantB,

        List<MetricDifferenceDto> differences,

        /** Токен публичной ссылки; null – доступа по ссылке нет. */
        String shareToken

) {
    public record VariantDto(
            Long calculationId,
            Integer candidateIndex,
            String scenario,
            Long settingsVersionId,

            String modelName,
            String gpuName,
            String platformName,

            Integer tp,
            Integer gpuCount,
            Integer totalCards,
            Integer servers,
            Integer racks,

            BigDecimal totalPowerKw,

            BigDecimal ttftP99Ms,
            BigDecimal tpotP99Ms,
            BigDecimal achievedRps,

            BigDecimal capexRub,
            BigDecimal totalTcoRub
    ) {}

    public record MetricDifferenceDto(
            String code,
            String name,
            String unit,

            BigDecimal valueA,
            BigDecimal valueB,

            BigDecimal absoluteDifference,
            BigDecimal percentageDifference
    ) {}
}
