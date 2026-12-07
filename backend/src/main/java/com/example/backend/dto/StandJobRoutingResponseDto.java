package com.example.backend.dto;

import java.util.List;

import com.example.backend.entity.StandExecutorType;
import com.example.backend.entity.StandJobStatus;
import com.example.backend.entity.StandStatus;
import com.fasterxml.jackson.annotation.JsonProperty;

public record StandJobRoutingResponseDto(
        Long jobId,
        StandJobStatus status,
        List<StandCandidateDto> stands
) {
    public record StandCandidateDto(
            Long standId,
            String standName,
            StandStatus status,
            @JsonProperty("isSimulator") boolean isSimulator,
            boolean acceptingJobs,
            long runningJobsCount,
            int maxConcurrentJobs,
            boolean eligible,
            StandExecutorType preferredExecutor,
            List<StandExecutorType> availableExecutors,
            String reason
    ) {
        public StandCandidateDto(
                Long standId,
                String standName,
                StandStatus status,
                boolean isSimulator,
                boolean acceptingJobs,
                long runningJobsCount,
                int maxConcurrentJobs,
                boolean eligible,
                String reason
        ) {
            this(standId, standName, status, isSimulator, acceptingJobs, runningJobsCount, maxConcurrentJobs,
                    eligible, null, List.of(), reason);
        }
    }
}
