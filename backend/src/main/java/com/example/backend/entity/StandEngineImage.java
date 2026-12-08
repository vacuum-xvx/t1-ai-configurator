package com.example.backend.entity;

import java.time.OffsetDateTime;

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
@Table(name = "stand_engine_images")
public class StandEngineImage {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "registry_id", nullable = false)
    private StandRegistry registry;

    @Column(nullable = false)
    private String name;

    @Column(nullable = false, length = 100)
    private String tag = "latest";

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private StandEngineImageKind kind = StandEngineImageKind.GPU;

    @Column(length = 100)
    private String arch;

    @Column(columnDefinition = "TEXT")
    private String summary;

    @Column(name = "created_at", nullable = false)
    private OffsetDateTime createdAt;

    public String getFullImage() {
        String prefix = registry != null && registry.getDomain() != null && !registry.getDomain().isBlank()
                ? registry.getDomain() + "/"
                : "";
        return prefix + name + ":" + (tag == null || tag.isBlank() ? "latest" : tag);
    }
}
