package com.example.backend.entity;

import java.time.LocalDate;
import java.util.HashSet;
import java.util.Set;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.ForeignKey;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.JoinTable;
import jakarta.persistence.ManyToMany;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.Setter;

@Getter
@Setter
@Entity
@Table(name = "gpu_configurations")
public class GpuConfiguration {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false)
    private String name;

    @Column(name = "load_type", nullable = false, length = 100)
    private String loadType;

    @Enumerated(EnumType.STRING)
    @Column(name = "configuration_type", nullable = false, length = 20)
    private ConfigurationType configurationType = ConfigurationType.PRESET;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(
            name = "gpu",
            referencedColumnName = "name",
            nullable = false,
            foreignKey = @ForeignKey(name = "fk_gpu_configuration_gpu")
    )
    private Gpu gpu;

    @Column(name = "cards_per_server", nullable = false)
    private Integer cardsPerServer;

    @Column(nullable = false)
    private Integer servers;

    @Column(name = "rack_limit_kw", nullable = false)
    private Double rackLimitKw;

    @Column(nullable = false, columnDefinition = "TEXT")
    private String source;

    @Column(name = "source_date", nullable = false)
    private LocalDate sourceDate;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "platform_id")
    private ServerPlatform platform;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(
            name = "model_id",
            foreignKey = @ForeignKey(name = "fk_gpu_configuration_model")
    )
    private AiModel model;

    /** Сборка заведена автоматически из платформы с картами заказчика – ведётся вместе с ней. */
    @Column(name = "from_platform_id", unique = true)
    private Long fromPlatformId;

    @Column(name = "tp")
    private Integer tp;

    @Column(name = "weights_precision", length = 20)
    private String weightsPrecision;

    @Column(name = "kv_precision", length = 20)
    private String kvPrecision;

    @Column(name = "quantization_method", length = 50)
    private String quantizationMethod;

    @ManyToMany(fetch = FetchType.LAZY)
    @JoinTable(
            name = "configuration_tests",
            joinColumns = @JoinColumn(
                    name = "configuration_id",
                    foreignKey = @ForeignKey(
                            name = "fk_configuration_tests_configuration"
                    )
            ),
            inverseJoinColumns = @JoinColumn(
                    name = "test_id",
                    foreignKey = @ForeignKey(
                            name = "fk_configuration_tests_test"
                    )
            )
    )
    private Set<BenchmarkTest> tests = new HashSet<>();
}