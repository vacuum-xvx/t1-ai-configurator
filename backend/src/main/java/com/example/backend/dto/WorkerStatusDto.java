package com.example.backend.dto;

import io.swagger.v3.oas.annotations.media.Schema;

@Schema(description = "Исполнители тестов на стендах")
public record WorkerStatusDto(
        @Schema(description = "Сколько исполнителей на связи (опрашивали за последние 2 минуты)")
        int online,

        @Schema(description = "Задан ли токен Hugging Face у исполнителей: true – у всех, false – не у всех, "
                + "null – неизвестно")
        Boolean hfTokenConfigured
) {
}
