package com.example.backend.dto;

import java.math.BigDecimal;
import java.time.LocalDate;

import lombok.AllArgsConstructor;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
public class GpuResponseDto {

    private Long id;
    private String name;
    private Integer vramGb;
    private Double memoryBandwidthTbS;
    private Double tflopsFp16;
    private Double tflopsFp8;
    private Double tflopsFp4;
    private Double topsInt8;
    private Integer powerW;
    private String formFactor;
    private BigDecimal priceRub;
    private String supportedPrecisions;
    private String source;
    private LocalDate sourceDate;
    private String priceSource;
    private LocalDate priceDate;
}
