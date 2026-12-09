package com.example.backend.dto;

import java.math.BigDecimal;
import java.time.LocalDate;

import com.example.backend.serializer.StrictDoubleDeserializer;
import com.example.backend.serializer.StrictIntegerDeserializer;
import com.example.backend.serializer.StrictLocalDateDeserializer;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import tools.jackson.databind.annotation.JsonDeserialize;

@Getter
@Setter
@NoArgsConstructor
public class GpuRequestDto {

    @NotBlank(message = "Название видеокарты обязательно")
    @Size(max = 255, message = "Название видеокарты не должно превышать 255 символов")
    private String name;

    @NotNull(message = "Объём видеопамяти обязателен")
    @Positive(message = "Объём видеопамяти должен быть больше 0")
    @JsonDeserialize(using = StrictIntegerDeserializer.class)
    private Integer vramGb;

    @Positive(message = "Пропускная способность должна быть больше 0")
    @JsonDeserialize(using = StrictDoubleDeserializer.class)
    private Double memoryBandwidthTbS;

    @Positive(message = "Производительность FP16 должна быть больше 0")
    @JsonDeserialize(using = StrictDoubleDeserializer.class)
    private Double tflopsFp16;

    @Positive(message = "Производительность FP8 должна быть больше 0")
    @JsonDeserialize(using = StrictDoubleDeserializer.class)
    private Double tflopsFp8;

    @Positive(message = "Производительность FP4 должна быть больше 0")
    @JsonDeserialize(using = StrictDoubleDeserializer.class)
    private Double tflopsFp4;

    @Positive(message = "Производительность INT8 должна быть больше 0")
    @JsonDeserialize(using = StrictDoubleDeserializer.class)
    private Double topsInt8;

    @Positive(message = "Мощность должна быть больше 0")
    @JsonDeserialize(using = StrictIntegerDeserializer.class)
    private Integer powerW;

    @NotBlank(message = "Форм-фактор обязателен")
    @Size(max = 50, message = "Форм-фактор не должен превышать 50 символов")
    private String formFactor;

    @Positive(message = "Цена должна быть больше 0")
    private BigDecimal priceRub;

    @NotBlank(message = "Поддерживаемые точности обязательны")
    @Size(max = 100, message = "Список точностей не должен превышать 100 символов")
    private String supportedPrecisions;

    @NotBlank(message = "Источник характеристик обязателен")
    private String source;

    @NotNull(message = "Дата проверки характеристик обязательна")
    @JsonDeserialize(using = StrictLocalDateDeserializer.class)
    private LocalDate sourceDate;

    @NotBlank(message = "Источник цены обязателен")
    private String priceSource;

    @NotNull(message = "Дата проверки цены обязательна")
    @JsonDeserialize(using = StrictLocalDateDeserializer.class)
    private LocalDate priceDate;
}
