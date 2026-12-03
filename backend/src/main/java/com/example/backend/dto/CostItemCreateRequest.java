package com.example.backend.dto;

import java.math.BigDecimal;

import com.example.backend.entity.CostItem.CalculationType;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public record CostItemCreateRequest(

        @NotBlank
        @Size(max = 255)
        String name,

        @NotNull
        CalculationType calculationType,

        @NotNull
        @DecimalMin("0")
        BigDecimal value,

        @NotNull
        Boolean enabled

) {}
