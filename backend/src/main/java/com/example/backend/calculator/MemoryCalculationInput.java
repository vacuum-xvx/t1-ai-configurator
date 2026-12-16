package com.example.backend.calculator;

import java.math.BigDecimal;

public record MemoryCalculationInput(
        BigDecimal parametersCount,
        int layersCount,
        int attentionHeads,
        int kvHeads,
        int headSize,
        int maxContextTokens,
        int sessions,
        int inputTokens,
        int outputTokens,
        int contextTokens,
        String weightsPrecision,
        String kvPrecision,
        int maxCardsInServer,
        int vramGbPerCard,
        String gpuSupportedPrecisions,
        BigDecimal weightsReserve,
        BigDecimal gpuMemoryUtilization,
        /** Все слои модели. У гибридной в layersCount – только слои с KV-кэшем, а по серверам делятся все. */
        int totalLayersCount
) {
    public MemoryCalculationInput(BigDecimal parametersCount, int layersCount, int attentionHeads, int kvHeads,
            int headSize, int maxContextTokens, int sessions, int inputTokens, int outputTokens, int contextTokens,
            String weightsPrecision, String kvPrecision, int maxCardsInServer, int vramGbPerCard,
            String gpuSupportedPrecisions, BigDecimal weightsReserve, BigDecimal gpuMemoryUtilization) {
        this(parametersCount, layersCount, attentionHeads, kvHeads, headSize, maxContextTokens, sessions, inputTokens,
                outputTokens, contextTokens, weightsPrecision, kvPrecision, maxCardsInServer, vramGbPerCard,
                gpuSupportedPrecisions, weightsReserve, gpuMemoryUtilization, layersCount);
    }

    public MemoryCalculationInput {
        if (parametersCount == null || parametersCount.signum() <= 0) throw new IllegalArgumentException("Количество параметров должно быть больше 0");
        if (totalLayersCount < layersCount) totalLayersCount = layersCount;
        if (layersCount <= 0 || attentionHeads <= 0 || kvHeads <= 0 || headSize <= 0) throw new IllegalArgumentException("Архитектурные параметры модели должны быть больше 0");
        if (maxContextTokens <= 0 || sessions <= 0 || inputTokens <= 0 || outputTokens <= 0 || contextTokens <= 0) throw new IllegalArgumentException("Параметры нагрузки и контекста должны быть больше 0");
        if ((long) inputTokens + outputTokens > contextTokens) throw new IllegalArgumentException("Запрос и ответ вместе превышают длину контекста");
        if (contextTokens > maxContextTokens) throw new IllegalArgumentException("Длина контекста превышает максимум модели");
        if (maxCardsInServer <= 0 || vramGbPerCard <= 0) throw new IllegalArgumentException("Количество карт и объём памяти GPU должны быть больше 0");
        if (weightsReserve == null || weightsReserve.signum() <= 0) throw new IllegalArgumentException("Коэффициент запаса должен быть больше 0");
        if (gpuMemoryUtilization == null || gpuMemoryUtilization.signum() <= 0 || gpuMemoryUtilization.compareTo(BigDecimal.ONE) > 0) throw new IllegalArgumentException("Доля используемой памяти должна быть больше 0 и не больше 1");
        if (weightsPrecision == null || kvPrecision == null) throw new IllegalArgumentException("Необходимо указать точность весов и KV-кэша");
    }
}
