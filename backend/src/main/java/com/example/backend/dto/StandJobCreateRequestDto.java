package com.example.backend.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import lombok.Getter;
import lombok.Setter;

@Getter
@Setter
public class StandJobCreateRequestDto {

    @NotNull
    @Positive
    private Long calculationId;

    @NotNull
    @Valid
    private VariantDto variant;

    @NotNull
    @Valid
    private LoadDto load;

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
    }
}