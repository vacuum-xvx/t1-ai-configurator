package com.example.backend.dto;

import java.math.BigDecimal;
import java.time.LocalDate;

public record ServerPlatformResponseDto(
        Long id,
        String name,
        String manufacturer,
        Integer gpuSlots,
        String gpuFormFactor,
        Boolean nvlink,
        Integer heightU,
        String cpuModel,
        Integer ramGb,
        String storage,
        BigDecimal storageTb,
        String network,
        String interconnect,
        String customer,
        Long gpuId,
        String gpuName,
        BigDecimal gpuPriceRub,
        Integer gpuCount,
        Integer serverCount,
        Integer cpuCount,
        Integer cpuTdpW,
        Integer otherPowerW,
        BigDecimal priceWithoutGpuRub,
        String source,
        LocalDate sourceDate,
        String comment
) {
}
