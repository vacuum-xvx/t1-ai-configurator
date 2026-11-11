package com.example.backend.dto;

import java.math.BigDecimal;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

@Getter
@Setter
@NoArgsConstructor
public class MemoryCalculationRequest {

    // Если модель выбрана из каталога — передаём ID.
    // При ручном вводе поле остаётся null.
    @Positive(message = "ID модели должен быть больше 0")
    private Long modelId;

    // Поля для ручного ввода модели.
    private String modelName;

    @DecimalMin(value = "0.1", message = "Количество параметров должно быть не меньше 0,1 млрд")
    private BigDecimal paramsMrd;

    @Positive(message = "Количество слоёв должно быть больше 0")
    private Integer layersCount;

    @Positive(message = "Количество голов внимания должно быть больше 0")
    private Integer attentionHeads;

    @Positive(message = "Количество KV-голов должно быть больше 0")
    private Integer kvHeads;

    @Positive(message = "Размер головы должен быть больше 0")
    private Integer headSize;

    @Positive(message = "Максимальный контекст должен быть больше 0")
    private Integer maxContextTokens;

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

    @NotNull(message = "Целевое TTFT обязательно")
    @DecimalMin(value = "0.05", message = "Целевое TTFT должно быть не меньше 0,05 секунды")
    private BigDecimal targetTtftSeconds = new BigDecimal("0.45");

    @NotNull(message = "Целевой TPOT обязателен")
    @DecimalMin(value = "5", message = "Целевой TPOT должен быть не меньше 5 мс")
    private BigDecimal targetTpotMs = new BigDecimal("40");
}