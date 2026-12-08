package com.example.backend.dto;

import java.util.List;

import jakarta.validation.constraints.Size;
import lombok.Getter;
import lombok.Setter;

@Getter
@Setter
public class StandHeartbeatRequestDto {

    @Size(max = 100, message = "Название runtime не должно превышать 100 символов")
    private String runtime;

    @Size(max = 100, message = "Версия runtime не должна превышать 100 символов")
    private String runtimeVersion;

    @Size(max = 100, message = "Версия агента не должна превышать 100 символов")
    private String agentVersion;

    private List<String> modelHfIds;

    private Boolean syncModels;

    private Long activeJobId;
}
