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
public class ConfigurationBenchmarkTestDto {

    @NotNull(message = "Количество GPU в тесте обязательно")
    @Positive(message = "Количество GPU должно быть больше 0")
    private Integer gpuCount;

    @NotBlank(message = "Runtime обязателен")
    @Size(max = 100)
    private String runtime;

    @NotBlank(message = "Версия Runtime обязательна")
    @Size(max = 100)
    private String runtimeVersion;

    @NotNull(message = "Количество входных токенов обязательно")
    @Positive
    private Integer inputTokens;

    @NotNull(message = "Количество выходных токенов обязательно")
    @Positive
    private Integer outputTokens;

    @NotNull(message = "Concurrency обязателен")
    @Positive
    private Integer concurrency;

    @DecimalMin(value = "0.0", inclusive = false)
    private Double requestRate;

    @NotNull(message = "Количество запросов обязательно")
    @Positive
    private Integer numRequests;

    @NotNull(message = "Количество прогревочных запросов обязательно")
    @PositiveOrZero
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
    private Double itlP99Ms;

    @DecimalMin(value = "0.0", inclusive = false)
    private Double e2eP99Ms;

    @NotNull(message = "Output throughput обязателен")
    @DecimalMin(value = "0.0", inclusive = false)
    private Double outputThroughput;

    @DecimalMin(value = "0.0", inclusive = false)
    private Double requestThroughput;

    @DecimalMin(value = "0.0", inclusive = false)
    private Double peakVramGb;

    @NotNull(message = "Тип источника обязателен")
    private TestSourceType sourceType;

    @NotBlank(message = "Ссылка на источник обязательна")
    @Size(max = 2000)
    private String sourceUrl;

    @NotNull(message = "Дата замера обязательна")
    @PastOrPresent(message = "Дата замера не может быть в будущем")
    private OffsetDateTime measuredAt;

    private JsonNode rawJson;

    @Size(max = 5000)
    private String comment;
}
