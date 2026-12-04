package com.example.backend.dto;

import java.time.LocalDate;
import java.util.List;

import com.example.backend.entity.ConfigurationType;
import com.example.backend.serializer.StrictDoubleDeserializer;
import com.example.backend.serializer.StrictIntegerDeserializer;
import com.example.backend.serializer.StrictLocalDateDeserializer;
import com.example.backend.serializer.StrictLongDeserializer;

import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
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
public class GpuConfigurationRequestDto {

    @NotBlank(message = "Название конфигурации обязательно")
    @Size(max = 255, message = "Название конфигурации не должно превышать 255 символов")
    private String name;

    @NotBlank(message = "Тип нагрузки обязателен")
    @Size(max = 100, message = "Тип нагрузки не должен превышать 100 символов")
    private String loadType;

    private ConfigurationType configurationType = ConfigurationType.PRESET;

    @NotBlank(message = "Название GPU обязательно")
    @Size(max = 255, message = "Название GPU не должно превышать 255 символов")
    private String gpuName;

    @NotNull(message = "Количество карт на сервере обязательно")
    @Positive(message = "Количество карт на сервере должно быть больше 0")
    @JsonDeserialize(using = StrictIntegerDeserializer.class)
    private Integer cardsPerServer;

    @NotNull(message = "Количество серверов обязательно")
    @Positive(message = "Количество серверов должно быть больше 0")
    @JsonDeserialize(using = StrictIntegerDeserializer.class)
    private Integer servers;

    @NotNull(message = "Лимит мощности стойки обязателен")
    @DecimalMin(value = "8.0", message = "Лимит стойки должен быть не менее 8 кВт")
    @DecimalMax(value = "20.0", message = "Лимит стойки должен быть не более 20 кВт")
    @JsonDeserialize(using = StrictDoubleDeserializer.class)
    private Double rackLimitKw;

    @NotBlank(message = "Источник информации обязателен")
    private String source;

    @NotNull(message = "Дата проверки источника обязательна")
    @JsonDeserialize(using = StrictLocalDateDeserializer.class)
    private LocalDate sourceDate;

    @NotNull(message = "Серверная платформа обязательна")
    @JsonDeserialize(using = StrictLongDeserializer.class)
    private Long platformId;

    @JsonDeserialize(using = StrictLongDeserializer.class)
    private Long modelId;

    @Positive(message = "TP должен быть больше 0")
    @JsonDeserialize(using = StrictIntegerDeserializer.class)
    private Integer tp;

    @Size(max = 20, message = "Точность весов не должна превышать 20 символов")
    private String weightsPrecision;

    @Size(max = 20, message = "Точность KV-кэша не должна превышать 20 символов")
    private String kvPrecision;

    @Size(max = 50, message = "Метод квантования не должен превышать 50 символов")
    private String quantizationMethod;

    private List<@Positive(message = "ID теста должен быть больше 0") Long> testIds;

    @Valid
    @Size(max = 100, message = "Нельзя добавить более 100 тестов за один запрос")
    private List<ConfigurationBenchmarkTestDto> tests;
}