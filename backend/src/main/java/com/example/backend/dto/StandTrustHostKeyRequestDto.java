package com.example.backend.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.Getter;
import lombok.Setter;

@Getter
@Setter
public class StandTrustHostKeyRequestDto {

    @NotBlank(message = "SSH host key обязателен")
    @Size(max = 4000, message = "SSH host key слишком длинный")
    private String knownHostKey;

    @Size(max = 255)
    private String fingerprint;
}
