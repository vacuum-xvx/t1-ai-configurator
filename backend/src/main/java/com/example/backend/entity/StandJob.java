package com.example.backend.entity;

import java.math.BigDecimal;
import java.time.OffsetDateTime;

import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import com.example.backend.dto.CalculationRequestDto;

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
@Table(name = "stand_jobs")
public class StandJob {

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "cluster_plan", columnDefinition = "jsonb")
    private com.example.backend.dto.ClusterPlan clusterPlan;

    @jakarta.persistence.ManyToMany
    @jakarta.persistence.JoinTable(name = "stand_job_slots",
            joinColumns = @JoinColumn(name = "job_id"),
            inverseJoinColumns = @JoinColumn(name = "stand_id"))
    @org.hibernate.annotations.Immutable
    private java.util.Set<Stand> reservedStands;


    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "calculation_id")
    private Calculation calculation;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "stand_id")
    private Stand stand;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "target_stand_id")
    private Stand targetStand;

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

    @Column(name = "weights_precision", nullable = false)
    private String weightsPrecision;

    @Column(name = "kv_precision", nullable = false)
    private String kvPrecision;

    @Column(name = "input_tokens")
    private Integer inputTokens;

    @Column(name = "output_tokens")
    private Integer outputTokens;

    @Column
    private Integer concurrency;

    @Column(name = "request_rate")
    private Double requestRate;

    /** Сколько весов на каждой карте вынести в ОЗУ (ГБ); null – вся модель в видеопамяти. */
    @Column(name = "cpu_offload_gb")
    private Double cpuOffloadGb;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private StandJobStatus status = StandJobStatus.QUEUED;

    @Enumerated(EnumType.STRING)
    @Column(name = "bench_tool", nullable = false, length = 20)
    private StandBenchTool benchTool = StandBenchTool.VLLM_BENCH;

    @Enumerated(EnumType.STRING)
    @Column(name = "assigned_executor", length = 20)
    private StandExecutorType assignedExecutor;

    @Column(name = "assigned_at")
    private OffsetDateTime assignedAt;

    @Column(name = "worker_id", length = 128)
    private String workerId;

    @Column(name = "worker_heartbeat_at")
    private OffsetDateTime workerHeartbeatAt;

    @Column(name = "cancel_requested_at")
    private OffsetDateTime cancelRequestedAt;

    @Column(name = "progress_stage", length = 120)
    private String progressStage;

    @Column(name = "progress_pct")
    private Integer progressPct;

    @Column(name = "routing_reason", columnDefinition = "TEXT")
    private String routingReason;

    /** Сколько раз заявка терялась вместе со стендом и возвращалась в очередь. */
    @Column(nullable = false)
    private int attempts = 0;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "snapshot_json", columnDefinition = "jsonb")
    private String snapshotJson;

    @Column(name = "network_rtt_ms")
    private Double networkRttMs;

    /** Кто поставил заявку; null – старые и автоматические заявки. */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "author_id")
    private AppUser author;

    @Column(name = "created_at", nullable = false)
    private OffsetDateTime createdAt;

    @Column(name = "started_at")
    private OffsetDateTime startedAt;

    @Column(name = "finished_at")
    private OffsetDateTime finishedAt;

    @Column(columnDefinition = "TEXT")
    private String error;

    @Column(columnDefinition = "TEXT")
    private String log;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "result_json", columnDefinition = "jsonb")
    private String resultJson;

    @Column(name = "test_id")
    private Long testId;

    @Enumerated(EnumType.STRING)
    @Column(name = "load_profile", length = 20)
    private CalculationRequestDto.LoadProfile profile;

    @Column(name = "context_tokens")
    private Integer contextTokens;

    @Column(name = "sessions_per_copy")
    private Integer sessionsPerCopy;

    @Column(name = "total_sessions")
    private Integer totalSessions;

    @Column(name = "target_ttft_seconds", precision = 12, scale = 4)
    private BigDecimal targetTtftSeconds;

    @Column(name = "target_tpot_ms", precision = 12, scale = 4)
    private BigDecimal targetTpotMs;

    @Column(name = "target_rps", precision = 14, scale = 4)
    private BigDecimal targetRps;

    @Column(name = "rps_reserve_percent", precision = 7, scale = 3)
    private BigDecimal rpsReservePercent;
}
