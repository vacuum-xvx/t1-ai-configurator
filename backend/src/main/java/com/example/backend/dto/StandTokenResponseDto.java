package com.example.backend.dto;

public record StandTokenResponseDto(
        Long standId,
        String tokenPrefix,
        String agentToken
) {
}
