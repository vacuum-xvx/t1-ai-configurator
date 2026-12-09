package com.example.backend.dto;

import java.time.OffsetDateTime;
import java.util.List;

import com.example.backend.entity.StandExecutorType;
import com.example.backend.entity.StandOnboardingMode;
import com.example.backend.entity.StandStatus;
import com.example.backend.entity.StandVerificationLevel;
import com.fasterxml.jackson.annotation.JsonProperty;

public record StandCreatedResponseDto(
        Long id,
        String name,
        String host,
        StandStatus status,
        @JsonProperty("isSimulator") boolean isSimulator,
        StandOnboardingMode onboardingMode,
        StandVerificationLevel verificationLevel,
        boolean acceptingJobs,
        Integer maxConcurrentJobs,
        boolean supportsAllModels,
        List<String> modelFamilies,
        boolean readyForAutoTests,
        boolean cleanupRequired,
        List<StandExecutorType> availableExecutors,
        StandResponseDto.GpuDto gpu,
        Integer gpuCount,
        StandResponseDto.PlatformDto platform,
        String hardwareDescription,
        StandEngineImageResponseDto engineImage,
        String engineImageRef,
        String runtime,
        String runtimeVersion,
        String agentVersion,
        boolean agentEnabled,
        List<StandResponseDto.ModelDto> models,
        String tokenPrefix,
        OffsetDateTime lastSeenAt,
        StandResponseDto.SshConfigDto ssh,
        StandResponseDto.ApiConfigDto api,
        long runningJobsCount,
        long completedJobsCount,
        String comment,
        OffsetDateTime createdAt,
        boolean draft,
        String cleanupError,
        String gpuBusyReason,
        StandResponseDto.ImageOnStandDto imageOnStand,
        String agentToken
) {
    public static StandCreatedResponseDto from(StandResponseDto stand, String agentToken) {
        return new StandCreatedResponseDto(
                stand.id(),
                stand.name(),
                stand.host(),
                stand.status(),
                stand.isSimulator(),
                stand.onboardingMode(),
                stand.verificationLevel(),
                stand.acceptingJobs(),
                stand.maxConcurrentJobs(),
                stand.supportsAllModels(),
                stand.modelFamilies(),
                stand.readyForAutoTests(),
                stand.cleanupRequired(),
                stand.availableExecutors(),
                stand.gpu(),
                stand.gpuCount(),
                stand.platform(),
                stand.hardwareDescription(),
                stand.engineImage(),
                stand.engineImageRef(),
                stand.runtime(),
                stand.runtimeVersion(),
                stand.agentVersion(),
                stand.agentEnabled(),
                stand.models(),
                stand.tokenPrefix(),
                stand.lastSeenAt(),
                stand.ssh(),
                stand.api(),
                stand.runningJobsCount(),
                stand.completedJobsCount(),
                stand.comment(),
                stand.createdAt(),
                stand.draft(),
                stand.cleanupError(),
                stand.gpuBusyReason(),
                stand.imageOnStand(),
                agentToken
        );
    }
}
