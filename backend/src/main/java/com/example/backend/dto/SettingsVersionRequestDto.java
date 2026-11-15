package com.example.backend.dto;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;

import com.example.backend.entity.CostItem.CalculationType;

import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;

public record SettingsVersionRequestDto(

        @NotBlank
        String author,

        String comment,

        @NotEmpty
        List<@Valid SettingInput> settings,

        List<@Valid CostItemInput> costItems

) {

    public record SettingInput(

            @NotBlank
            String settingKey,

            @NotNull
            BigDecimal value,

            @NotBlank
            String unit,

            String source,

            LocalDate sourceDate,

            String comment

    ) {}

    public record CostItemInput(

            @NotBlank
            String name,

            @NotNull
            CalculationType calculationType,

            @NotNull
            @DecimalMin("0")
            BigDecimal value,

            @NotNull
            Boolean enabled

    ) {}
}
