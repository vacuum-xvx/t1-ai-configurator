package com.example.backend.entity;

import java.math.BigDecimal;
import java.time.Instant;

import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

@Getter
@Setter
@NoArgsConstructor
@Entity
@Table(name = "calculations")
public class Calculation {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    @Column(nullable = false)
    private String author;

    /** Токен публичной ссылки; null – по ссылке не открывается. */
    @Column(name = "share_token", length = 64, unique = true)
    private String shareToken;

    @Column(nullable = false, length = 50)
    private String scenario;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "input_data", nullable = false, columnDefinition = "jsonb")
    private String inputData;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "catalog_snapshot", nullable = false, columnDefinition = "jsonb")
    private String catalogSnapshot;

    @Column(name = "settings_version_id", nullable = false)
    private Long settingsVersionId;

    @Column(name = "application_version", nullable = false, length = 50)
    private String applicationVersion;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "result", nullable = false, columnDefinition = "jsonb")
    private String result;

    /** Краткие поля для списков – чтобы история не читала result целиком. */
    @Column(name = "model_name")
    private String modelName;

    @Column(name = "gpu_name")
    private String gpuName;

    @Column(name = "total_tco_rub", precision = 20, scale = 2)
    private BigDecimal totalTcoRub;

    /** false – сборки ещё дописываются в calculation_candidates в фоне. */
    @Column(name = "candidates_ready", nullable = false)
    private boolean candidatesReady = true;

    /** Сколько сборок всего; null – считать по таблице. */
    @Column(name = "total_candidates")
    private Integer totalCandidates;

    @Column(name = "total_rejected")
    private Integer totalRejected;
}