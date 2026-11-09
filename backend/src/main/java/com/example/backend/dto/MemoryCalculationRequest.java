package com.example.backend.dto;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

@Getter
@Setter
@NoArgsConstructor
public class MemoryCalculationRequest {
    @NotNull(message = "ID модели обязателен")
    @Positive(message = "ID модели должен быть больше 0")
    private Long modelId;

    @NotNull(message = "ID видеокарты обязателен")
    @Positive(message = "ID видеокарты должен быть больше 0")
    private Long gpuId;

    @NotNull(message = "Количество карт в сервере обязательно")
    @Positive(message = "Количество карт в сервере должно быть больше 0")
    private Integer cardsPerServer;

    @NotNull(message = "Количество одновременных сессий обязательно")
    @Positive(message = "Количество сессий должно быть больше 0")
    private Integer sessions;

    @NotNull(message = "Длина запроса обязательна")
    @Positive(message = "Длина запроса должна быть больше 0")
    private Integer inputTokens;

    @NotNull(message = "Длина ответа обязательна")
    @Positive(message = "Длина ответа должна быть больше 0")
    private Integer outputTokens;

    @NotNull(message = "Длина контекста обязательна")
    @Positive(message = "Длина контекста должна быть больше 0")
    private Integer contextTokens;

    private String weightsPrecision = "FP16";
    private String kvPrecision = "FP16";
}
