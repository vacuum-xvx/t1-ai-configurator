package com.example.backend.dto;

import lombok.AllArgsConstructor;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.LocalDate;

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
}
