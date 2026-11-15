package com.example.backend.entity;

import java.math.BigDecimal;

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
@Table(name = "cost_items")
public class CostItem {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(
        name = "settings_version_id",
        nullable = false
    )
    private SettingsVersion settingsVersion;

    @Column(nullable = false, length = 255)
    private String name;

    @Enumerated(EnumType.STRING)
    @Column(name = "calculation_type", nullable = false, length = 50)
    private CalculationType calculationType;

    @Column(nullable = false, precision = 19, scale = 6)
    private BigDecimal value;

    @Column(nullable = false)
    private Boolean enabled;

    public enum CalculationType {
        FIXED_PER_YEAR,
        PER_SERVER_PER_YEAR,
        PER_RACK_PER_YEAR,
        CAPEX_PERCENT_PER_YEAR
    }
}
