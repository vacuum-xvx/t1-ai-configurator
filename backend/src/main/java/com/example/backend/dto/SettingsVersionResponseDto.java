package com.example.backend.dto;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;

public record SettingsVersionResponseDto(

        Long id,

        Integer versionNumber,

        LocalDateTime createdAt,

        String author,

        String comment,

        List<SettingResponse> settings,

        List<CostItemResponse> costItems

) {

    public record SettingResponse(

            Long id,

            String settingKey,

            BigDecimal value,

            String unit,

            String source,

            LocalDate sourceDate,

            String comment

    ) {}

    public record CostItemResponse(

            Long id,

            String name,

            String calculationType,

            BigDecimal value,

            Boolean enabled

    ) {}
}
