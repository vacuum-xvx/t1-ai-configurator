package com.example.backend.dto;

import jakarta.validation.constraints.NotNull;
import lombok.Getter;
import lombok.Setter;

@Getter
@Setter
public class StandAcceptingRequestDto {

    @NotNull(message = "Поле acceptingJobs обязательно")
    private Boolean acceptingJobs;
}
