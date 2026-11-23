package com.example.backend.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.Getter;
import lombok.Setter;

@Getter
@Setter
public class StandJobFailRequestDto {

    @NotBlank
    private String error;

    @Size(max = 10000)
    private String log;
}
