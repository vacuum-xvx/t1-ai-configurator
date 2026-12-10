package com.example.backend.dto;

import java.time.LocalDate;
import java.util.List;

import com.example.backend.entity.ConfigurationType;

import lombok.AllArgsConstructor;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
public class GpuConfigurationResponseDto {

    private Long id;
    private String name;
    private ConfigurationType configurationType;
    private String loadType;
    private String gpuName;
    private Integer cardsPerServer;
    private Integer servers;
    private Double rackLimitKw;
    private String source;
    private LocalDate sourceDate;

    private Long platformId;
    private String platformName;

    private Long modelId;
    private String modelName;

    private Integer tp;
    private String weightsPrecision;
    private String kvPrecision;
    private String quantizationMethod;

    private List<Long> testIds;

    /** Сборка заведена из сервера заказчика (платформы с картами) и ведётся вместе с ним. */
    private Long fromPlatformId;
}
