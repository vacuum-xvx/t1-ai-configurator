package com.example.backend.dto;

import java.time.LocalDate;

import lombok.AllArgsConstructor;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
public class AiModelResponseDto {

    private Long id;
    private String name;
    private String developer;
    private Double paramsMrd;
    private Integer maxContextTokens;
    private String modality;
    private String precisions;
    private String quantizationMethod;
    private Integer layersCount;
    private Integer fullAttentionLayersCount;
    private Integer linearAttentionLayersCount;
    private Integer attentionHeads;
    private Integer kvHeads;
    private Integer headSize;
    private String source;
    private LocalDate sourceDate;
    private Double activeParamsMrd;
    private String hfId;
}
