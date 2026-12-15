package com.example.backend.dto;

import java.time.OffsetDateTime;
import java.util.List;

import com.example.backend.entity.StandExecutorType;
import com.example.backend.entity.StandSshAuthType;

public record WorkerJobAssignmentDto(
        Long id,
        OffsetDateTime createdAt,
        OffsetDateTime startedAt,
        StandExecutorType executor,
        com.example.backend.entity.StandBenchTool benchTool,
        StandJobResponseDto.VariantDto variant,
        StandJobResponseDto.LoadDto load,
        StandTargetDto stand,
        /** Личный токен Hugging Face автора заявки; null – исполнитель берёт общий HF_TOKEN. */
        String hfToken,
        ClusterPlan clusterPlan,
        List<StandTargetDto> clusterNodes
) {
    public record StandTargetDto(
            Long id,
            String name,
            boolean isSimulator,
            String runtime,
            String runtimeVersion,
            String engineImageRef,
            boolean sshEnabled,
            String sshHost,
            Integer sshPort,
            String sshUser,
            StandSshAuthType sshAuthType,
            String sshSecret,
            String sshKnownHostKey,
            boolean sshIsContainer,
            boolean sshHasDocker,
            boolean sshAutoManage,
            String sshWorkDir,
            String sshHfCacheDir,
            String sshEngineContainer,
            Integer sshEnginePort,
            boolean apiEnabled,
            String apiUrl,
            String apiKey,
            boolean apiViaSshTunnel,
            Integer apiRemotePort,
            List<String> apiDiscoveredModels,
            String registryDomain,
            String registryUsername,
            String registryPassword,
            /** Карт на стенде и память одной карты по каталогу: воркер не качает модель, которая не влезет в них. */
            Integer gpuCount,
            Integer gpuVramGb
    ) {
    }
}
