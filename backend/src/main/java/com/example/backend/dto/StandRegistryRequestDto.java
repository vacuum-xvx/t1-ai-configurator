package com.example.backend.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.Getter;
import lombok.Setter;

@Getter
@Setter
public class StandRegistryRequestDto {

    @NotBlank(message = "Название Registry обязательно")
    @Size(max = 255, message = "Название Registry не должно превышать 255 символов")
    private String name;

    @NotBlank(message = "Домен Registry обязателен")
    @Size(max = 255, message = "Домен Registry не должен превышать 255 символов")
    private String domain;

    @Size(max = 255, message = "Логин не должен превышать 255 символов")
    private String username;

    private String password;
}
