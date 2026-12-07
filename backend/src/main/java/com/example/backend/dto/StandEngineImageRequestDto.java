package com.example.backend.dto;

import com.example.backend.entity.StandEngineImageKind;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;
import lombok.Getter;
import lombok.Setter;

@Getter
@Setter
public class StandEngineImageRequestDto {

    @NotNull(message = "ID Registry обязателен")
    @Positive(message = "ID Registry должен быть больше 0")
    private Long registryId;

    @NotBlank(message = "Имя образа обязательно")
    @Size(max = 255, message = "Имя образа не должно превышать 255 символов")
    private String name;

    @Size(max = 100, message = "Тег образа не должен превышать 100 символов")
    private String tag = "latest";

    private StandEngineImageKind kind = StandEngineImageKind.GPU;

    @Size(max = 100, message = "Архитектура не должна превышать 100 символов")
    private String arch;

    private String summary;
}
