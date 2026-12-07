package com.example.backend.dto;

import java.util.List;

public record StandHeartbeatResponseDto(
        Long standId,
        String status,
        boolean acceptingJobs,
        int syncedModelsCount,
        List<Long> cancelJobIds
) {
    public StandHeartbeatResponseDto(Long standId, String status, boolean acceptingJobs, int syncedModelsCount) {
        this(standId, status, acceptingJobs, syncedModelsCount, List.of());
    }
}
