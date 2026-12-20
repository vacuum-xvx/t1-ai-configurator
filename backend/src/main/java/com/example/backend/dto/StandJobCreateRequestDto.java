package com.example.backend.dto;

import java.math.BigDecimal;

import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import lombok.Getter;
import lombok.Setter;

@Getter
@Setter
public class StandJobCreateRequestDto {

    @Positive
    private Long calculationId;

    @Positive
    private Long targetStandId;

    @Valid
    private ClusterPlan clusterPlan;

    @NotNull
    @Valid
    private VariantDto variant;

    @NotNull
    @Valid
    private LoadDto load;

    /** Чем мерить: GuideLLM (по умолчанию) или vllm bench serve. */
    private com.example.backend.entity.StandBenchTool benchTool;

    @Getter
    @Setter
    public static class VariantDto {

        @NotNull
        @Valid
        private ModelDto model;

        @NotNull
        @Valid
        private GpuDto gpu;

        @Valid
        private PlatformDto platform;

        @NotNull
        @Positive
        private Integer gpuCount;

        @NotNull
        @Positive
        private Integer tp;

        @NotBlank
        private String weightsPrecision;

        @NotBlank
        private String kvPrecision;
        /** Выгрузка весов в ОЗУ, ГБ на карту (vLLM --cpu-offload-gb). Только ручной тест на SSH-стенде. */
        @jakarta.validation.constraints.PositiveOrZero
        @jakarta.validation.constraints.Max(512)
        private Double cpuOffloadGb;
    }

    @Getter
    @Setter
    public static class ModelDto {
        @NotNull
        @Positive
        private Long id;
    }

    @Getter
    @Setter
    public static class GpuDto {
        @NotNull
        @Positive
        private Long id;
    }

    @Getter
    @Setter
    public static class PlatformDto {
        @NotNull
        @Positive
        private Long id;
    }

    @Getter
    @Setter
    public static class LoadDto {

        @Positive
        private Integer inputTokens;

        @Positive
        private Integer outputTokens;

        @Positive
        private Integer concurrency;

        @Positive
        private Double requestRate;

        private CalculationRequestDto.LoadProfile profile;

        @Positive
        private Integer contextTokens;

        @Positive
        private Integer sessionsPerCopy;

        @Positive
        private Integer totalSessions;

        @DecimalMin("0.05")
        private BigDecimal targetTtftSeconds;

        @DecimalMin("5")
        private BigDecimal targetTpotMs;

        @DecimalMin("0")
        private BigDecimal targetRps;

        @DecimalMin("0")
        @jakarta.validation.constraints.DecimalMax("100")
        private BigDecimal rpsReservePercent;
    }
}