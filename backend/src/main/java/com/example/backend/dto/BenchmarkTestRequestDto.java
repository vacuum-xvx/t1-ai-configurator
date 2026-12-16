package com.example.backend.dto;

import java.time.OffsetDateTime;

import com.example.backend.entity.TestSourceType;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.PastOrPresent;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.PositiveOrZero;
import jakarta.validation.constraints.Size;
import lombok.Getter;
import lombok.Setter;
import tools.jackson.databind.JsonNode;

@Getter
@Setter
public class BenchmarkTestRequestDto {

    @NotNull(message = "ID модели обязателен")
    @Positive(message = "ID модели должен быть больше 0")
    private Long modelId;

    @NotNull(message = "ID GPU обязателен")
    @Positive(message = "ID GPU должен быть больше 0")
    private Long gpuId;

    @Positive(message = "ID платформы должен быть больше 0")
    private Long platformId;

    @NotNull(message = "Количество GPU обязательно")
    @Positive(message = "Количество GPU должно быть больше 0")
    private Integer gpuCount;

    @NotNull(message = "Tensor Parallel обязателен")
    @Positive(message = "Tensor Parallel должен быть больше 0")
    private Integer tp;

    @com.fasterxml.jackson.annotation.JsonIgnore
    private Integer pipelineStages;

    /** Часть весов в ОЗУ, ГБ на карту – ставит только заявка на стенд, не API. */
    @com.fasterxml.jackson.annotation.JsonIgnore
    private Double cpuOffloadGb;

    @NotBlank(message = "Runtime обязателен")
    @Size(max = 100, message = "Runtime не должен превышать 100 символов")
    private String runtime;

    @NotBlank(message = "Версия Runtime обязательна")
    @Size(max = 100, message = "Версия Runtime не должна превышать 100 символов")
    private String runtimeVersion;

    @NotBlank(message = "Точность весов обязательна")
    private String weightsPrecision;

    @NotBlank(message = "Точность KV-кэша обязательна")
    private String kvPrecision;

    @NotNull(message = "Количество входных токенов обязательно")
    @Positive(message = "Количество входных токенов должно быть больше 0")
    private Integer inputTokens;

    @NotNull(message = "Количество выходных токенов обязательно")
    @Positive(message = "Количество выходных токенов должно быть больше 0")
    private Integer outputTokens;

    @NotNull(message = "Concurrency обязателен")
    @Positive(message = "Concurrency должен быть больше 0")
    private Integer concurrency;

    @DecimalMin(value = "0.0", inclusive = false,
            message = "Request rate должен быть больше 0")
    private Double requestRate;

    @NotNull(message = "Количество запросов обязательно")
    @Positive(message = "Количество запросов должно быть больше 0")
    private Integer numRequests;

    @NotNull(message = "Количество прогревочных запросов обязательно")
    @PositiveOrZero(message = "Количество прогревочных запросов не может быть отрицательным")
    private Integer numWarmups;

    @DecimalMin(value = "0.0", inclusive = false)
    private Double ttftP50Ms;

    @DecimalMin(value = "0.0", inclusive = false)
    private Double ttftP90Ms;

    @DecimalMin(value = "0.0", inclusive = false)
    private Double ttftP99Ms;

    @DecimalMin(value = "0.0", inclusive = false)
    private Double tpotP50Ms;

    @DecimalMin(value = "0.0", inclusive = false)
    private Double tpotP90Ms;

    @DecimalMin(value = "0.0", inclusive = false)
    private Double tpotP99Ms;

    @DecimalMin(value = "0.0", inclusive = false)
    private Double itlP50Ms;

    @DecimalMin(value = "0.0", inclusive = false)
    private Double itlP90Ms;

    @DecimalMin(value = "0.0", inclusive = false)
    private Double itlP99Ms;

    @DecimalMin(value = "0.0", inclusive = false)
    private Double e2eP50Ms;

    @DecimalMin(value = "0.0", inclusive = false)
    private Double e2eP90Ms;

    @DecimalMin(value = "0.0", inclusive = false)
    private Double e2eP99Ms;

    @NotNull(message = "Output throughput обязателен")
    @DecimalMin(value = "0.0", inclusive = false)
    private Double outputThroughput;

    @DecimalMin(value = "0.0", inclusive = false)
    private Double requestThroughput;

    @DecimalMin(value = "0.0", inclusive = false)
    private Double peakVramGb;

    @DecimalMin(value = "0.0", inclusive = true)
    private Double successRate;

    @DecimalMin(value = "0.0", inclusive = true)
    private Double networkRttMs;

    @DecimalMin(value = "0.0", inclusive = true)
    private Double gpuUtilizationPct;

    @DecimalMin(value = "0.0", inclusive = false)
    private Double gpuPowerWatts;

    @Size(max = 20)
    private String executionMode;

    @NotNull(message = "Тип источника обязателен")
    private TestSourceType sourceType;

    @NotBlank(message = "Ссылка на источник обязательна")
    @Size(max = 2000, message = "Ссылка не должна превышать 2000 символов")
    private String sourceUrl;

    @NotNull(message = "Дата замера обязательна")
    @PastOrPresent(message = "Дата замера не может быть в будущем")
    private OffsetDateTime measuredAt;

    private JsonNode rawJson;

    @Size(max = 5000, message = "Комментарий не должен превышать 5000 символов")
    private String comment;
}