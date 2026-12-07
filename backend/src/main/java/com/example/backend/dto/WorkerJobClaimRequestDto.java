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
}
