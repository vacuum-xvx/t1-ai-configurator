package com.example.backend.entity;

import java.time.OffsetDateTime;
import java.util.LinkedHashSet;
import java.util.Set;

import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.JoinTable;
import jakarta.persistence.ManyToMany;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.Setter;

@Getter
@Setter
@Entity
@Table(name = "stands")
public class Stand {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, unique = true)
    private String name;

    @Column(nullable = false)
    private String host;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "gpu_id")
    private Gpu gpu;

    @Column(name = "gpu_count", nullable = false)
    private Integer gpuCount = 1;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "platform_id")
    private ServerPlatform platform;

    @Column(name = "hardware_description")
    private String hardwareDescription;

    @Column(name = "is_simulator", nullable = false)
    private boolean simulator = false;

    @Enumerated(EnumType.STRING)
    @Column(name = "onboarding_mode", nullable = false, length = 30)
    private StandOnboardingMode onboardingMode = StandOnboardingMode.MANUAL;

    @Enumerated(EnumType.STRING)
    @Column(name = "verification_level", nullable = false, length = 30)
    private StandVerificationLevel verificationLevel = StandVerificationLevel.VERIFIED_GPU;

    @Column(name = "accepting_jobs", nullable = false)
    private boolean acceptingJobs = true;

    @Column(name = "max_concurrent_jobs", nullable = false)
    private Integer maxConcurrentJobs = 1;

    @Column(name = "supports_all_models", nullable = false)
    private boolean supportsAllModels = false;

    /** Семейства моделей через запятую, в нижнем регистре: «qwen3,llama-3». */
    @Column(name = "model_families", length = 1000)
    private String modelFamilies;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "engine_image_id")
    private StandEngineImage engineImage;

    @Column(name = "engine_image_ref", length = 500)
    private String engineImageRef;

    @Column(length = 100)
    private String runtime;

    @Column(name = "runtime_version", length = 100)
    private String runtimeVersion;

    @Column(name = "agent_version", length = 100)
    private String agentVersion;

    @Column(name = "agent_enabled", nullable = false)
    private boolean agentEnabled = true;

    @Column(name = "token_hash", unique = true, length = 64)
    private String tokenHash;

    @Column(name = "token_prefix", length = 16)
    private String tokenPrefix;

    @Column(name = "last_seen_at")
    private OffsetDateTime lastSeenAt;

    @Column(name = "ssh_enabled", nullable = false)
    private boolean sshEnabled = false;

    @Column(name = "ssh_host")
    private String sshHost;

    @Column(name = "ssh_port", nullable = false)
    private Integer sshPort = 22;

    @Column(name = "ssh_user", length = 128)
    private String sshUser;

    @Enumerated(EnumType.STRING)
    @Column(name = "ssh_auth_type", length = 20)
    private StandSshAuthType sshAuthType;

    @Column(name = "ssh_secret_enc", columnDefinition = "TEXT")
    private String sshSecretEnc;

    @Column(name = "ssh_known_host_key", columnDefinition = "TEXT")
    private String sshKnownHostKey;

    @Column(name = "ssh_host_fingerprint")
    private String sshHostFingerprint;

    @Column(name = "ssh_is_container", nullable = false)
    private boolean sshIsContainer = false;

    @Column(name = "ssh_has_docker", nullable = false)
    private boolean sshHasDocker = false;

    /** ОЗУ стенда по последней SSH-проверке, ГБ: всего и свободно (MemAvailable). */
    @Column(name = "ssh_ram_total_gb")
    private Double sshRamTotalGb;

    @Column(name = "ssh_ram_available_gb")
    private Double sshRamAvailableGb;

    @Column(name = "ssh_auto_manage", nullable = false)
    private boolean sshAutoManage = false;

    @Column(name = "ssh_install_agent", nullable = false)
    private boolean sshInstallAgent = false;

    @Column(name = "ssh_work_dir", length = 500)
    private String sshWorkDir;

    @Column(name = "ssh_hf_cache_dir", length = 500)
    private String sshHfCacheDir;

    @Column(name = "ssh_engine_container")
    private String sshEngineContainer;

    @Column(name = "ssh_engine_port", nullable = false)
    private Integer sshEnginePort = 8000;

    @Enumerated(EnumType.STRING)
    @Column(name = "ssh_status", nullable = false, length = 20)
    private StandChannelStatus sshStatus = StandChannelStatus.UNCONFIGURED;

    @Column(name = "ssh_checked_at")
    private OffsetDateTime sshCheckedAt;

    @Column(name = "ssh_last_error", columnDefinition = "TEXT")
    private String sshLastError;

    @Column(name = "api_enabled", nullable = false)
    private boolean apiEnabled = false;

    @Column(name = "api_url", length = 1000)
    private String apiUrl;

    @Column(name = "api_key_enc", columnDefinition = "TEXT")
    private String apiKeyEnc;

    @Column(name = "api_via_ssh_tunnel", nullable = false)
    private boolean apiViaSshTunnel = false;

    @Column(name = "api_remote_port", nullable = false)
    private Integer apiRemotePort = 8000;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "api_discovered_models", columnDefinition = "jsonb")
    private String apiDiscoveredModels;

    @Enumerated(EnumType.STRING)
    @Column(name = "api_status", nullable = false, length = 20)
    private StandChannelStatus apiStatus = StandChannelStatus.UNCONFIGURED;

    @Column(name = "api_checked_at")
    private OffsetDateTime apiCheckedAt;

    @Column(name = "api_last_error", columnDefinition = "TEXT")
    private String apiLastError;

    @Column(name = "cleanup_required", nullable = false)
    private boolean cleanupRequired = false;

    /** Почему восстановление после сбоя не удалось; null – не было ошибки. */
    @Column(name = "cleanup_error", columnDefinition = "TEXT")
    private String cleanupError;

    /** Карта занята чужой задачей – до этого времени заявки на стенд не идут. */
    @Column(name = "gpu_busy_until")
    private OffsetDateTime gpuBusyUntil;

    @Column(name = "gpu_busy_reason", columnDefinition = "TEXT")
    private String gpuBusyReason;

    /** Проверка образа с самого стенда: для какого образа, итог (LOCAL, OK, FAILED, SKIPPED) и пояснение. */
    @Column(name = "image_check_ref", columnDefinition = "TEXT")
    private String imageCheckRef;

    @Column(name = "image_check_status", length = 20)
    private String imageCheckStatus;

    @Column(name = "image_check_message", columnDefinition = "TEXT")
    private String imageCheckMessage;

    @Column(name = "image_check_at")
    private OffsetDateTime imageCheckAt;

    /** Диск стенда от воркера: {freeGb, path, models: [{hfId, sizeGb, complete}]}. */
    @Column(name = "storage_json", columnDefinition = "TEXT")
    private String storageJson;

    @Column(name = "storage_checked_at")
    private OffsetDateTime storageCheckedAt;

    public boolean isGpuBusy(OffsetDateTime now) {
        return gpuBusyUntil != null && gpuBusyUntil.isAfter(now);
    }

    /** Настройка в мастере не завершена: стенд виден в пуле, но заявки на него не идут. */
    @Column(nullable = false)
    private boolean draft = false;

    @Column(columnDefinition = "TEXT")
    private String comment;

    @Column(name = "created_at", nullable = false)
    private OffsetDateTime createdAt;

    @ManyToMany(fetch = FetchType.LAZY)
    @JoinTable(
            name = "stand_models",
            joinColumns = @JoinColumn(name = "stand_id"),
            inverseJoinColumns = @JoinColumn(name = "model_id")
    )
    private Set<AiModel> models = new LinkedHashSet<>();
}
