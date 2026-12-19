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

        Double ttftP50Ms,
        Double ttftP90Ms,
        Double ttftP99Ms,

        Double tpotP50Ms,
        Double tpotP90Ms,
        Double tpotP99Ms,

        Double requestRate,
        Double outputThroughput,

        String sourceType,
        String runtime,
        String runtimeVersion,
        OffsetDateTime measuredAt,

        Double modelParamsMrd,
        Double modelActiveParamsMrd,
        Integer modelLayersCount,
        Integer modelKvHeads,
        Integer modelHeadSize,
        Integer modelFullAttentionLayersCount,
        Integer pipelineStages
) {
    public BenchmarkTestSnapshot(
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
            Double ttftP50Ms,
            Double ttftP90Ms,
            Double ttftP99Ms,
            Double tpotP50Ms,
            Double tpotP90Ms,
            Double tpotP99Ms,
            Double requestRate,
            Double outputThroughput,
            String sourceType,
            String runtime,
            String runtimeVersion,
            OffsetDateTime measuredAt,
            Double modelParamsMrd,
            Double modelActiveParamsMrd,
            Integer modelLayersCount,
            Integer modelKvHeads,
            Integer modelHeadSize,
            Integer modelFullAttentionLayersCount
    ) {
        this(
                id, modelId, gpuId, gpuCount, tp, weightsPrecision, kvPrecision,
                inputTokens, outputTokens, concurrency,
                ttftP50Ms, ttftP90Ms, ttftP99Ms, tpotP50Ms, tpotP90Ms, tpotP99Ms,
                requestRate, outputThroughput, sourceType, runtime, runtimeVersion, measuredAt,
                modelParamsMrd, modelActiveParamsMrd, modelLayersCount, modelKvHeads, modelHeadSize,
                modelFullAttentionLayersCount, null
        );
    }

    public BenchmarkTestSnapshot(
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
            Double ttftP50Ms,
            Double ttftP90Ms,
            Double ttftP99Ms,
            Double tpotP50Ms,
            Double tpotP90Ms,
            Double tpotP99Ms,
            Double requestRate,
            Double outputThroughput,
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
        this(
                id, modelId, gpuId, gpuCount, tp, weightsPrecision, kvPrecision,
                inputTokens, outputTokens, concurrency,
                ttftP50Ms, ttftP90Ms, ttftP99Ms, tpotP50Ms, tpotP90Ms, tpotP99Ms,
                requestRate, outputThroughput, sourceType, runtime, runtimeVersion, measuredAt,
                modelParamsMrd, modelActiveParamsMrd, modelLayersCount, modelKvHeads, modelHeadSize,
                null, null
        );
    }
}