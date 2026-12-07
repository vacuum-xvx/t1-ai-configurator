package com.example.backend.dto;

import com.example.backend.entity.StandTaskType;

import tools.jackson.databind.JsonNode;

public record WorkerTaskAssignmentDto(
        Long id,
        Long standId,
        StandTaskType taskType,
        JsonNode payload,
        WorkerJobAssignmentDto.StandTargetDto stand
) {
}
