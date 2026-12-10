package com.example.backend.dto;

import java.math.BigDecimal;
import java.time.LocalDate;

import com.example.backend.serializer.StrictIntegerDeserializer;
import com.example.backend.serializer.StrictLocalDateDeserializer;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import tools.jackson.databind.annotation.JsonDeserialize;

@Getter
@Setter
@NoArgsConstructor
public class ServerPlatformRequestDto {

    @NotBlank(message = "Название платформы обязательно")
    @Size(max = 255)
    private String name;

    @NotBlank(message = "Производитель обязателен")
    @Size(max = 255)
    private String manufacturer;

    @NotNull(message = "Количество слотов GPU обязательно")
    @Min(value = 1, message = "Количество слотов GPU должно быть от 1 до 8")
    @Max(value = 8, message = "Количество слотов GPU должно быть от 1 до 8")
    @JsonDeserialize(using = StrictIntegerDeserializer.class)
    private Integer gpuSlots;

    @NotBlank(message = "Форм-фактор GPU обязателен")
    @Pattern(
            regexp = "SXM|PCIe|OAM",
            message = "Форм-фактор должен быть SXM, PCIe или OAM"
    )
    private String gpuFormFactor;

    @NotNull(message = "Необходимо указать, есть ли быстрая связь между картами (NVLink или аналог)")
    private Boolean nvlink;

    @Min(value = 1, message = "Высота сервера должна быть от 1 до 20U")
    @Max(value = 20, message = "Высота сервера должна быть от 1 до 20U")
    @JsonDeserialize(using = StrictIntegerDeserializer.class)
    private Integer heightU;

    @NotNull(message = "Количество CPU обязательно")
    @Min(value = 1, message = "Количество CPU должно быть 1 или 2")
    @Max(value = 2, message = "Количество CPU должно быть 1 или 2")
    @JsonDeserialize(using = StrictIntegerDeserializer.class)
    private Integer cpuCount;

    @NotNull(message = "TDP процессора обязателен")
    @Positive(message = "TDP процессора должен быть больше 0")
    @JsonDeserialize(using = StrictIntegerDeserializer.class)
    private Integer cpuTdpW;

    @NotNull(message = "Прочее энергопотребление обязательно")
    @Positive(message = "Прочее энергопотребление должно быть больше 0")
    @JsonDeserialize(using = StrictIntegerDeserializer.class)
    private Integer otherPowerW;

    @NotNull(message = "Цена платформы обязательна")
    @DecimalMin(value = "0.0", inclusive = false,
            message = "Цена платформы должна быть больше 0")
    private BigDecimal priceWithoutGpuRub;

    @NotBlank(message = "Ссылка на источник обязательна")
    private String source;

    @NotNull(message = "Дата источника обязательна")
    @JsonDeserialize(using = StrictLocalDateDeserializer.class)
    private LocalDate sourceDate;

    private String comment;
}
