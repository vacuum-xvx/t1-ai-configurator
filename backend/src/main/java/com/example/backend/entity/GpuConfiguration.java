package com.example.backend.entity;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;

import java.time.LocalDate;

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

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(
        name = "gpu",
        referencedColumnName = "name",
        nullable = false,
        foreignKey = @ForeignKey(
            name = "fk_gpu_configuration_gpu"
        )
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
}
