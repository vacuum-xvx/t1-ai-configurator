package com.example.backend.dto;

public record WorkerJobProgressResponseDto(
        Long jobId,
        String status,
        boolean cancelRequested
) {
}
