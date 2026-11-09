package com.example.backend.dto;

public record ImportErrorDto(
        long row,
        String message
) {
}