package com.example.backend.dto.auth;

public record CsrfResponseDto(
        String headerName,
        String token
) {}
