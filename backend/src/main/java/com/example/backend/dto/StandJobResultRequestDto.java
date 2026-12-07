package com.example.backend.dto;

import java.time.OffsetDateTime;

import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.PositiveOrZero;
import lombok.Getter;
import lombok.Setter;
import tools.jackson.databind.JsonNode;

@Getter
@Setter
public class StandJobResultRequestDto {

    @NotNull
    @Valid
    private MetricsDto metrics;

    @NotNull
    @Valid
    private RunDto run;

    @Valid
    private TelemetryDto telemetry;

    private String executionMode;

    private JsonNode raw;

    @Getter
    @Setter
    public static class MetricsDto {

        @NotNull @Valid
        private PercentilesDto ttftMs;

        @NotNull @Valid
        private PercentilesDto tpotMs;

        @Valid
        private OptionalPercentilesDto itlMs;

        @Valid
        private OptionalPercentilesDto e2eMs;

        @Positive
        private Double itlP99Ms;

        @Positive
        private Double e2eP99Ms;

        @NotNull @Positive
        private Double outputThroughput;

        @NotNull @Positive
        private Double requestThroughput;

        @NotNull @PositiveOrZero
        private Integer completedRequests;

        @PositiveOrZero
        private Integer failedRequests;

        @DecimalMin("0.0")
        @DecimalMax("100.0")
        private Double successRate;

        @NotNull @Positive
        private Double durationS;
    }

    @Getter
    @Setter
    public static class PercentilesDto {

        @NotNull @Positive
        private Double p50;

        @NotNull @Positive
        private Double p90;

        @NotNull @Positive
        private Double p99;
    }

    @Getter
    @Setter
    public static class OptionalPercentilesDto {

        @Positive
        private Double p50;

        @Positive
        private Double p90;

        @Positive
        private Double p99;
    }

    @Getter
    @Setter
    public static class TelemetryDto {

        @Positive
        private Double peakVramGb;

        @DecimalMin("0.0")
        @DecimalMax("100.0")
        private Double gpuUtilizationPct;

        @Positive
        private Double gpuPowerWatts;

        @PositiveOrZero
        private Double networkRttMs;
    }

    @Getter
    @Setter
    public static class RunDto {

        private String runtime;
        private String runtimeVersion;
        private String tool;
        private String toolVersion;
        private String command;

        @NotNull
        @PositiveOrZero
        private Integer numPrompts;

        @NotNull
        @PositiveOrZero
        private Integer numWarmups;

        @NotNull
        private OffsetDateTime startedAt;

        @NotNull
        private OffsetDateTime finishedAt;
    }
}
