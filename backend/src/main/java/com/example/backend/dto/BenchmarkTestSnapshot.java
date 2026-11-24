package com.example.backend.dto;

import java.time.OffsetDateTime;

public record BenchmarkTestSnapshot(
        Long id,
        Long modelId,
        Long gpuId,
        Integer gpuCount,
        Integer tp,
        String weightsPrecision,
        String kvPrecision,
        Integer inputTokens,
        Integer outputTokens,
        Integer concurrency,
        Double ttftP99Ms,
        Double tpotP99Ms,
        String sourceType,
        String runtime,
        String runtimeVersion,
        OffsetDateTime measuredAt,

        Double modelParamsMrd,
        Double modelActiveParamsMrd,
        Integer modelLayersCount,
        Integer modelKvHeads,
        Integer modelHeadSize
) {
}