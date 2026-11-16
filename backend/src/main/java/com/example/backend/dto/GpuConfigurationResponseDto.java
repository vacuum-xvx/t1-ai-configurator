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
public class GpuConfigurationResponseDto {

    private Long id;
    private String name;
    private String loadType;
    private String gpuName;
    private Integer cardsPerServer;
    private Integer servers;
    private Double rackLimitKw;
    private String source;
    private LocalDate sourceDate;
    private Long platformId;
    private String platformName;
}
