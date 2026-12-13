package com.example.backend.dto;

import java.util.List;

import com.example.backend.entity.StandOnboardingMode;
import com.example.backend.entity.StandSshAuthType;
import com.example.backend.entity.StandVerificationLevel;
import com.fasterxml.jackson.annotation.JsonProperty;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;
import lombok.Getter;
import lombok.Setter;

@Getter
@Setter
public class StandRequestDto {

    @NotBlank(message = "Название стенда обязательно")
    @Size(max = 255, message = "Название стенда не должно превышать 255 символов")
    private String name;

    @NotBlank(message = "Хост стенда обязателен")
    @Size(max = 255, message = "Хост стенда не должен превышать 255 символов")
    private String host;

    @JsonProperty("isSimulator")
    private boolean isSimulator;

    private StandOnboardingMode onboardingMode;

    private StandVerificationLevel verificationLevel;

    private Boolean acceptingJobs;

    /** Черновик: настройка не завершена, заявки на стенд не идут. null – не менять (при создании – false). */
    private Boolean draft;

    @Min(value = 1, message = "Лимит параллельных заявок должен быть не меньше 1")
    private Integer maxConcurrentJobs;

    private boolean supportsAllModels;

    /** Семейства моделей: «Qwen3», «Llama-3». null — не менять при обновлении. */
    private List<@jakarta.validation.constraints.Size(max = 64, message = "Название семейства не длиннее 64 символов") String> modelFamilies;

    @Positive(message = "ID GPU должен быть больше 0")
    private Long gpuId;

    @Min(value = 0, message = "Количество GPU не может быть отрицательным")
    private Integer gpuCount;

    @Positive(message = "ID платформы должен быть больше 0")
    private Long platformId;

    @Size(max = 255, message = "Описание оборудования не должно превышать 255 символов")
    private String hardwareDescription;

    @Positive(message = "ID образа движка должен быть больше 0")
    private Long engineImageId;

    @Size(max = 500, message = "Ссылка на образ не должна превышать 500 символов")
    private String engineImageRef;

    @Size(max = 100, message = "Название runtime не должно превышать 100 символов")
    private String runtime;

    @Size(max = 100, message = "Версия runtime не должна превышать 100 символов")
    private String runtimeVersion;

    private Boolean agentEnabled;

    private Boolean sshEnabled;

    @Size(max = 255)
    private String sshHost;

    @Min(1)
    @Max(65535)
    private Integer sshPort;

    @Size(max = 128)
    private String sshUser;

    private StandSshAuthType sshAuthType;

    private String sshSecret;

    /** Сохранённый в профиле SSH-ключ вместо sshSecret: сервис подставит его сам, ключ не ходит через браузер. */
    private Long sshKeyId;

    private String sshKnownHostKey;

    private Boolean sshIsContainer;

    private Boolean sshAutoManage;

    private Boolean sshInstallAgent;

    @Size(max = 500)
    private String sshWorkDir;

    @Size(max = 500)
    private String sshHfCacheDir;

    @Size(max = 255)
    private String sshEngineContainer;

    @Min(1)
    @Max(65535)
    private Integer sshEnginePort;

    private Boolean apiEnabled;

    @Size(max = 1000)
    private String apiUrl;

    private String apiKey;

    private Boolean apiViaSshTunnel;

    @Min(1)
    @Max(65535)
    private Integer apiRemotePort;

    private List<@Positive(message = "ID модели должен быть больше 0") Long> modelIds;

    private String comment;
}
