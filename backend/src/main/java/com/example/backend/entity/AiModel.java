package com.example.backend.entity;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;

import java.time.LocalDate;

@Getter
@Setter
@Entity
@Table(name = "models")
public class AiModel {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, length = 255)
    private String name;

    @Column(nullable = false, length = 255)
    private String developer;

    @Column(name = "params_mrd", nullable = false)
    private Double paramsMrd;

    @Column(name = "max_context_tokens", nullable = false)
    private Integer maxContextTokens;

    @Column(nullable = false, length = 100)
    private String modality;

    @Column(nullable = false, length = 100)
    private String precisions;

    @Column(name = "layers_count")
    private Integer layersCount;

    @Column(name = "attention_heads")
    private Integer attentionHeads;

    @Column(name = "kv_heads")
    private Integer kvHeads;

    @Column(name = "head_size")
    private Integer headSize;

    @Column(nullable = false, columnDefinition = "TEXT")
    private String source;

    @Column(name = "source_date", nullable = false)
    private LocalDate sourceDate;
}
