package com.example.backend.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.Getter;
import lombok.Setter;

@Getter
@Setter
public class WorkerJobClaimRequestDto {

    @NotBlank(message = "workerId обязателен")
    @Size(max = 128)
    private String workerId;

    /** Задан ли у исполнителя токен Hugging Face. Только признак, сам токен не передаётся. */
    private Boolean hfToken;
    private boolean clusterCapable;
}
