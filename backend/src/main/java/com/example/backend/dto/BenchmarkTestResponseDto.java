package com.example.backend.dto;

import java.time.OffsetDateTime;

import com.example.backend.entity.TestSourceType;

import tools.jackson.databind.JsonNode;

public record BenchmarkTestResponseDto(
        Long id,

        Long modelId,
        String modelName,

        Long gpuId,
        String gpuName,

        Long platformId,
        String platformName,

        Integer gpuCount,
        Integer tp,

        String runtime,
        String runtimeVersion,

        String weightsPrecision,
        String kvPrecision,

        Integer inputTokens,
        Integer outputTokens,
        Integer concurrency,
        Double requestRate,

        Integer numRequests,
        Integer numWarmups,

        Double ttftP50Ms,
        Double ttftP90Ms,
        Double ttftP99Ms,

        Double tpotP50Ms,
        Double tpotP90Ms,
        Double tpotP99Ms,

        Double itlP50Ms,
        Double itlP90Ms,
        Double itlP99Ms,
        Double e2eP50Ms,
        Double e2eP90Ms,
        Double e2eP99Ms,

        Double outputThroughput,
        Double requestThroughput,
        Double peakVramGb,
        Double successRate,
        Double networkRttMs,
        Double gpuUtilizationPct,
        Double gpuPowerWatts,
        String executionMode,
        /** Часть весов была в ОЗУ, ГБ на карту; null – модель целиком в видеопамяти. */
        Double cpuOffloadGb,

        TestSourceType sourceType,
        String sourceUrl,
        OffsetDateTime measuredAt,

        JsonNode rawJson,
        String comment
) {
}
