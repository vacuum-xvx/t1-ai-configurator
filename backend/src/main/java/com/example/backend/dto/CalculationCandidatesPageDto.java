package com.example.backend.dto;

import java.util.List;

import io.swagger.v3.oas.annotations.media.Schema;

@Schema(description = "Часть списка вариантов сохранённого расчёта – для догрузки после первого ответа")
public record CalculationCandidatesPageDto(
        List<CalculationResponseDto.CandidateDto> candidates,
        int totalCandidates,
        boolean hasMoreCandidates,
        List<CalculationResponseDto.RejectedCandidateDto> rejectedCandidates,
        int totalRejectedCandidates,
        boolean hasMoreRejected
) {
}
