package com.example.backend.entity;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;

@Getter
@Setter
@Entity
@Table(
    name = "settings_versions",
    uniqueConstraints = {
        @UniqueConstraint(
            name = "uq_settings_version_number",
            columnNames = "version_number"
        )
    }
)
public class SettingsVersion {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "version_number", nullable = false, unique = true)
    private Integer versionNumber;

    @Column(name = "created_at", nullable = false)
    private LocalDateTime createdAt;

    @Column(nullable = false, length = 255)
    private String author;

    @Column(columnDefinition = "TEXT")
    private String comment;

    @OneToMany(
        mappedBy = "settingsVersion",
        cascade = CascadeType.ALL,
        orphanRemoval = true
    )
    private List<SettingValue> settings = new ArrayList<>();

    @OneToMany(
        mappedBy = "settingsVersion",
        cascade = CascadeType.ALL,
        orphanRemoval = true
    )
    private List<CostItem> costItems = new ArrayList<>();

    @PrePersist
    protected void onCreate() {
        if (createdAt == null) {
            createdAt = LocalDateTime.now();
        }
    }
}