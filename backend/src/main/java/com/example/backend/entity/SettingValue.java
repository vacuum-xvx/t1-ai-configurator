package com.example.backend.entity;

import java.math.BigDecimal;
import java.time.LocalDate;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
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
@Table(name = "setting_values")
public class SettingValue {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(
        name = "settings_version_id",
        nullable = false
    )
    private SettingsVersion settingsVersion;

    @Column(name = "setting_key", nullable = false, length = 100)
    private String settingKey;

    @Column(nullable = false, precision = 19, scale = 6)
    private BigDecimal value;

    @Column(nullable = false, length = 50)
    private String unit;

    @Column(columnDefinition = "TEXT")
    private String source;

    @Column(name = "source_date")
    private LocalDate sourceDate;

    @Column(columnDefinition = "TEXT")
    private String comment;
}
