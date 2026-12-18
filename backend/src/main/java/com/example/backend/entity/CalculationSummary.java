package com.example.backend.entity;

import java.math.BigDecimal;
import java.time.Instant;

import org.hibernate.annotations.Immutable;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.NoArgsConstructor;

/**
 * Расчёт для списков (история, профиль): только короткие колонки, без входа, снимка каталога
 * и результата – они весят мегабайты. Только на чтение, пишет {@link Calculation}.
 */
@Getter
@NoArgsConstructor
@Entity
@Immutable
@Table(name = "calculations")
public class CalculationSummary {

    @Id
    private Long id;

    @Column(name = "created_at")
    private Instant createdAt;

    private String author;

    private String scenario;

    @Column(name = "settings_version_id")
    private Long settingsVersionId;

    @Column(name = "application_version")
    private String applicationVersion;

    @Column(name = "model_name")
    private String modelName;

    @Column(name = "gpu_name")
    private String gpuName;

    @Column(name = "total_tco_rub")
    private BigDecimal totalTcoRub;
}
