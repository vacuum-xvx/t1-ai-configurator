package com.example.backend.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;

import lombok.Getter;
import lombok.Setter;
import lombok.NoArgsConstructor;

import java.math.BigDecimal;
import java.time.LocalDate;

@Getter
@Setter
@NoArgsConstructor
public class GpuRequestDto {

    @NotBlank(message = "Название видеокарты обязательно")
    @Size(max = 255, message = "Название видеокарты не должно превышать 255 символов")
    private String name;

    @NotNull(message = "Объём видеопамяти обязателен")
    @Positive(message = "Объём видеопамяти должен быть больше 0")
    private Integer vramGb;

    @NotNull(message = "Пропускная способность памяти обязательна")
    @Positive(message = "Пропускная способность должна быть больше 0")
    private Double memoryBandwidthTbS;

    @NotNull(message = "Производительность FP16 обязательна")
    @Positive(message = "Производительность FP16 должна быть больше 0")
    private Double tflopsFp16;

    @Positive(message = "Производительность FP8 должна быть больше 0")
    private Double tflopsFp8;

    @Positive(message = "Производительность FP4 должна быть больше 0")
    private Double tflopsFp4;

    @NotNull(message = "Мощность видеокарты обязательна")
    @Positive(message = "Мощность должна быть больше 0")
    private Integer powerW;

    @NotBlank(message = "Форм-фактор обязателен")
    @Size(max = 50, message = "Форм-фактор не должен превышать 50 символов")
    private String formFactor;

    @NotNull(message = "Цена видеокарты обязательна")
    @Positive(message = "Цена должна быть больше 0")
    private BigDecimal priceRub;

    @NotBlank(message = "Поддерживаемые точности обязательны")
    @Size(max = 100, message = "Список точностей не должен превышать 100 символов")
    private String supportedPrecisions;

    @NotBlank(message = "Источник характеристик обязателен")
    private String source;

    @NotNull(message = "Дата проверки характеристик обязательна")
    private LocalDate sourceDate;

    @NotBlank(message = "Источник цены обязателен")
    private String priceSource;

    @NotNull(message = "Дата проверки цены обязательна")
    private LocalDate priceDate;
}
