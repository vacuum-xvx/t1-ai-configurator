package com.example.backend.dto;

import java.time.OffsetDateTime;

import com.example.backend.entity.StandTaskStatus;
import com.example.backend.entity.StandTaskType;

import tools.jackson.databind.JsonNode;

public record StandTaskResponseDto(
        Long id,
        Long standId,
        StandTaskType taskType,
        StandTaskStatus status,
        String workerId,
        JsonNode result,
        String logs,
        String error,
        OffsetDateTime createdAt,
        OffsetDateTime startedAt,
        OffsetDateTime finishedAt
) {
}
