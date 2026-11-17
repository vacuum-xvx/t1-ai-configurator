package com.example.backend.dto;

import java.time.OffsetDateTime;

import com.example.backend.entity.TestSourceType;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.PositiveOrZero;
import lombok.Getter;
import lombok.Setter;

@Getter
@Setter
@Schema(description = "Параметры фильтрации результатов тестирования")
public class BenchmarkTestFilterDto {

    @PositiveOrZero(message = "ID модели не может быть отрицательным")
    @Schema(description = "ID модели", example = "10")
    private Long modelId;

    @PositiveOrZero(message = "ID GPU не может быть отрицательным")
    @Schema(description = "ID видеокарты", example = "13")
    private Long gpuId;

    @Schema(description = "Тип источника", example = "OPEN_SOURCE")
    private TestSourceType sourceType;

    @Schema(description = "Название runtime", example = "vLLM")
    private String runtime;

    @Schema(description = "Начало периода измерений")
    private OffsetDateTime dateFrom;

    @Schema(description = "Конец периода измерений")
    private OffsetDateTime dateTo;
}
