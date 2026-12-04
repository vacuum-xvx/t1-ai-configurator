package com.example.backend.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public record CalculationComparisonRequestDto(

        @NotBlank
        @Size(max = 200)
        String name,

        @NotBlank
        @Size(max = 255)
        String author,

        @NotNull
        @Valid
        VariantRequest variantA,

        @NotNull
        @Valid
        VariantRequest variantB

) {
    public record VariantRequest(
            @NotNull Long calculationId,
            Integer candidateIndex
    ) {}
}
