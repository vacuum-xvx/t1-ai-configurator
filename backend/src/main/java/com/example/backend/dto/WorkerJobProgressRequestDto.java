package com.example.backend.dto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Size;
import lombok.Getter;
import lombok.Setter;

@Getter
@Setter
public class WorkerJobProgressRequestDto {

    @Size(max = 128)
    private String workerId;

    @Size(max = 120)
    private String stage;

    @Min(0)
    @Max(100)
    private Integer progressPct;

    @Size(max = 10000)
    private String logLine;

    private Double networkRttMs;
}
