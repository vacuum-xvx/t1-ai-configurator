package com.example.backend.dto;

import java.time.OffsetDateTime;
import java.util.List;

import com.example.backend.entity.StandChannelStatus;
import com.example.backend.entity.StandExecutorType;
import com.example.backend.entity.StandOnboardingMode;
import com.example.backend.entity.StandSshAuthType;
import com.example.backend.entity.StandStatus;
import com.example.backend.entity.StandVerificationLevel;
import com.fasterxml.jackson.annotation.JsonProperty;

public record StandResponseDto(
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
        GpuDto gpu,
        Integer gpuCount,
        PlatformDto platform,
        String hardwareDescription,
        StandEngineImageResponseDto engineImage,
        String engineImageRef,
        String runtime,
        String runtimeVersion,
        String agentVersion,
        boolean agentEnabled,
        List<ModelDto> models,
        String tokenPrefix,
        OffsetDateTime lastSeenAt,
        SshConfigDto ssh,
        ApiConfigDto api,
        long runningJobsCount,
        long completedJobsCount,
        String comment,
        OffsetDateTime createdAt,
        boolean draft,
        String cleanupError,
        String gpuBusyReason,
        ImageOnStandDto imageOnStand,
        StorageDto storage
) {
    public StandResponseDto(
            Long id,
            String name,
            String host,
            StandStatus status,
            boolean isSimulator,
            boolean acceptingJobs,
            Integer maxConcurrentJobs,
            boolean supportsAllModels,
            GpuDto gpu,
            Integer gpuCount,
            PlatformDto platform,
            String hardwareDescription,
            StandEngineImageResponseDto engineImage,
            String engineImageRef,
            String runtime,
            String runtimeVersion,
            String agentVersion,
            List<ModelDto> models,
            String tokenPrefix,
            OffsetDateTime lastSeenAt,
            long runningJobsCount,
            long completedJobsCount,
            String comment,
            OffsetDateTime createdAt
    ) {
        this(
                id, name, host, status, isSimulator,
                StandOnboardingMode.MANUAL,
                isSimulator ? StandVerificationLevel.SIMULATOR : StandVerificationLevel.VERIFIED_GPU,
                acceptingJobs, maxConcurrentJobs, supportsAllModels, List.of(),
                status == StandStatus.ONLINE && acceptingJobs,
                false,
                status == StandStatus.ONLINE ? List.of(StandExecutorType.AGENT) : List.of(),
                gpu, gpuCount, platform, hardwareDescription, engineImage, engineImageRef,
                runtime, runtimeVersion, agentVersion, true, models, tokenPrefix, lastSeenAt,
                null, null, runningJobsCount, completedJobsCount, comment, createdAt, false, null, null, null, null
        );
    }

    /** Видит ли образ сам стенд; только для образа, который выбран у стенда сейчас. */
    /** Диск стенда: свободное место там, куда движок качает веса, и уже скачанные модели. */
    public record StorageDto(
            Double freeGb,
            String path,
            List<CachedModelDto> models,
            OffsetDateTime checkedAt
    ) {
    }

    /** complete=false – загрузка оборвалась: файлы занимают место, но запустить модель из них нельзя. */
    public record CachedModelDto(
            String hfId,
            Double sizeGb,
            boolean complete
    ) {
    }

    public record ImageOnStandDto(
            String image,
            String status,
            String message,
            OffsetDateTime checkedAt
    ) {
    }

    public record GpuDto(
            Long id,
            String name
    ) {
    }

    public record PlatformDto(
            Long id,
            String name
    ) {
    }

    public record ModelDto(
            Long id,
            String name,
            String hfId
    ) {
    }

    public record SshConfigDto(
            boolean enabled,
            String host,
            Integer port,
            String user,
            StandSshAuthType authType,
            boolean hasSecret,
            boolean hasKnownHostKey,
            String hostFingerprint,
            boolean isContainer,
            boolean hasDocker,
            boolean autoManage,
            boolean installAgent,
            String workDir,
            String hfCacheDir,
            String engineContainer,
            Integer enginePort,
            StandChannelStatus status,
            OffsetDateTime checkedAt,
            String lastError,
            /** ОЗУ стенда по SSH-проверке, ГБ: всего и свободно; null – ещё не проверяли. */
            Double ramTotalGb,
            Double ramAvailableGb
    ) {
    }

    public record ApiConfigDto(
            boolean enabled,
            String url,
            boolean hasApiKey,
            boolean viaSshTunnel,
            Integer remotePort,
            List<String> discoveredModels,
            StandChannelStatus status,
            OffsetDateTime checkedAt,
            String lastError
    ) {
    }
}
