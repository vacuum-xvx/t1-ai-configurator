package com.example.backend.dto;

import jakarta.validation.constraints.Size;
import lombok.Getter;
import lombok.Setter;
import tools.jackson.databind.JsonNode;

@Getter
@Setter
public class WorkerTaskResultRequestDto {

    @Size(max = 128)
    private String workerId;

    private JsonNode result;

    @Size(max = 20000)
    private String logs;

    @Size(max = 2000)
    private String error;
}
