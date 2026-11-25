package com.example.backend.dto;

import java.math.BigDecimal;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;

@Schema(description = "Запрос на расчёт конфигурации AI")
public record CalculationRequestDto(

        @NotNull
        @Schema(description = "Сценарий расчёта", example = "NEW_SELECTION")
        Scenario scenario,

        @NotNull
        @Valid
        ModelInput model,

        @NotBlank
        @Schema(description = "Точность весов", example = "FP16")
        String weightsPrecision,

        @NotBlank
        @Schema(description = "Точность KV-кэша", example = "FP16")
        String kvPrecision,

        @NotNull
        @Valid
        LoadInput load,

        @Valid
        EquipmentInput equipment,

        @Schema(description = "ID видеокарты для ограничения подбора")
        Long gpuId,

        @Schema(description = "ID серверной платформы для ограничения подбора")
        Long platformId,

        @Schema(description = "ID сборки из каталога для сценария OWN_EQUIPMENT")
        Long configurationId,

        @Schema(description = "Автор расчёта", example = "user")
        String author,

        @Schema(description = "Комментарий к расчёту")
        String comment

) {
    public CalculationRequestDto(
            Scenario scenario,
            ModelInput model,
            String weightsPrecision,
            String kvPrecision,
            LoadInput load,
            EquipmentInput equipment,
            Long gpuId,
            Long platformId,
            String author,
            String comment
    ) {
        this(
                scenario,
                model,
                weightsPrecision,
                kvPrecision,
                load,
                equipment,
                gpuId,
                platformId,
                null,
                author,
                comment
        );
    }

    public enum Scenario {
        NEW_SELECTION,
        OWN_EQUIPMENT
    }

    public record ModelInput(

            Long modelId,

            String modelName,

            BigDecimal paramsMrd,

            Integer layersCount,

            Integer attentionHeads,

            Integer kvHeads,

            Integer headSize,

            @NotNull
            @Positive
            Integer maxContextTokens

    ) {}

    public record LoadInput(

            @NotNull
            @Positive
            Integer inputTokens,

            @NotNull
            @Positive
            Integer outputTokens,

            @NotNull
            @Positive
            Integer contextTokens,

            @NotNull 
            @Positive 
            Integer sessionsPerCopy,

            @NotNull 
            @Positive 
            Integer totalSessions,

            @NotNull
            @DecimalMin("0.05")
            BigDecimal targetTtftSeconds,

            @NotNull
            @DecimalMin("5")
            BigDecimal targetTpotMs,

            @DecimalMin("0")
            BigDecimal targetRps

    ) {}

    public record EquipmentInput(

            @Positive
            Integer cardsPerServer,

            @Positive
            Integer servers,

            @Positive
            Integer racks

    ) {}
}
