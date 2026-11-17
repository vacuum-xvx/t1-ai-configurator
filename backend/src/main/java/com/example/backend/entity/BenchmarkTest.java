package com.example.backend.entity;

import java.time.OffsetDateTime;

import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.Setter;

@Getter
@Setter
@Entity
@Table(name = "benchmark_tests")
public class BenchmarkTest {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "model_id", nullable = false)
    private AiModel model;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "gpu_id", nullable = false)
    private Gpu gpu;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "platform_id")
    private ServerPlatform platform;

    @Column(name = "gpu_count", nullable = false)
    private Integer gpuCount;

    @Column(nullable = false)
    private Integer tp;

    @Column(nullable = false)
    private String runtime;

    @Column(name = "runtime_version", nullable = false)
    private String runtimeVersion;

    @Column(name = "weights_precision", nullable = false)
    private String weightsPrecision;

    @Column(name = "kv_precision", nullable = false)
    private String kvPrecision;

    @Column(name = "input_tokens", nullable = false)
    private Integer inputTokens;

    @Column(name = "output_tokens", nullable = false)
    private Integer outputTokens;

    @Column(nullable = false)
    private Integer concurrency;

    @Column(name = "request_rate")
    private Double requestRate;

    @Column(name = "num_requests", nullable = false)
    private Integer numRequests;

    @Column(name = "num_warmups", nullable = false)
    private Integer numWarmups;

    @Column(name = "ttft_p50_ms", nullable = false)
    private Double ttftP50Ms;

    @Column(name = "ttft_p90_ms", nullable = false)
    private Double ttftP90Ms;

    @Column(name = "ttft_p99_ms", nullable = false)
    private Double ttftP99Ms;

    @Column(name = "tpot_p50_ms", nullable = false)
    private Double tpotP50Ms;

    @Column(name = "tpot_p90_ms", nullable = false)
    private Double tpotP90Ms;

    @Column(name = "tpot_p99_ms", nullable = false)
    private Double tpotP99Ms;

    @Column(name = "itl_p99_ms")
    private Double itlP99Ms;

    @Column(name = "e2e_p99_ms")
    private Double e2eP99Ms;

    @Column(name = "output_throughput", nullable = false)
    private Double outputThroughput;

    @Column(name = "request_throughput", nullable = false)
    private Double requestThroughput;

    @Column(name = "peak_vram_gb")
    private Double peakVramGb;

    @Enumerated(EnumType.STRING)
    @Column(name = "source_type", nullable = false, length = 30)
    private TestSourceType sourceType;

    @Column(name = "source_url", nullable = false, columnDefinition = "TEXT")
    private String sourceUrl;

    @Column(name = "measured_at", nullable = false)
    private OffsetDateTime measuredAt;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "raw_json", columnDefinition = "jsonb")
    private Object rawJson;

    @Column(columnDefinition = "TEXT")
    private String comment;
}
