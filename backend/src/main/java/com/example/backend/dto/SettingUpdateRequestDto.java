package com.example.backend.dto;

import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;

import lombok.Getter;
import lombok.Setter;
import lombok.NoArgsConstructor;

import java.math.BigDecimal;
import java.util.Map;

@Getter
@Setter
@NoArgsConstructor
public class SettingUpdateRequestDto {

    @NotEmpty(message = "Необходимо передать хотя бы одну настройку")
    private Map<
            @NotBlank(message = "Ключ настройки не может быть пустым") String,
            @NotNull(message = "Значение настройки обязательно")
            @Positive(message = "Значение настройки должно быть больше 0")
            BigDecimal
    > settings;
}
