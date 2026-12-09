package com.example.backend.entity;

import java.math.BigDecimal;
import java.time.LocalDate;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;
import lombok.Getter;
import lombok.Setter;

@Getter
@Setter
@Entity
@Table(name = "gpus", uniqueConstraints = {@UniqueConstraint(name = "uq_gpus_name",columnNames = "name")})
public class Gpu {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, length = 255)
    private String name;

    @Column(name = "vram_gb", nullable = false)
    private Integer vramGb;

    @Column(name = "memory_bandwidth_tb_s")
    private Double memoryBandwidthTbS;

    @Column(name = "tflops_fp16")
    private Double tflopsFp16;

    @Column(name = "tflops_fp8")
    private Double tflopsFp8;

    @Column(name = "tflops_fp4")
    private Double tflopsFp4;

    /** INT8 в TOPS, без разреженности. У A100 FP8 нет, а INT8 есть; у Blackwell Ultra INT8 медленнее FP8. */
    @Column(name = "tops_int8")
    private Double topsInt8;

    @Column(name = "power_w")
    private Integer powerW;

    @Column(name = "form_factor", nullable = false, length = 50)
    private String formFactor;

    @Column(name = "price_rub", precision = 15, scale = 2)
    private BigDecimal priceRub;

    @Column(name = "supported_precisions", nullable = false, length = 100)
    private String supportedPrecisions;

    @Column(nullable = false, columnDefinition = "TEXT")
    private String source;

    @Column(name = "source_date", nullable = false)
    private LocalDate sourceDate;

    @Column(name = "price_source", nullable = false, columnDefinition = "TEXT")
    private String priceSource;

    @Column(name = "price_date", nullable = false)
    private LocalDate priceDate;
}
