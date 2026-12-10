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

    @Size(max = 255, message = "Модель CPU – не длиннее 255 символов")
    private String cpuModel;

    @Positive(message = "ОЗУ должно быть больше 0")
    @Max(value = 65536, message = "ОЗУ – не больше 65 536 ГБ")
    @JsonDeserialize(using = StrictIntegerDeserializer.class)
    private Integer ramGb;

    @Size(max = 255, message = "Накопители – не длиннее 255 символов")
    private String storage;

    @DecimalMin(value = "0.0", inclusive = false, message = "Объём накопителей должен быть больше 0")
    private BigDecimal storageTb;

    @Size(max = 255, message = "Сеть – не длиннее 255 символов")
    private String network;

    @Size(max = 100, message = "Тип связи карт – не длиннее 100 символов")
    private String interconnect;

    @Size(max = 255, message = "Заказчик – не длиннее 255 символов")
    private String customer;

    /** Карты, которые уже стоят в сервере; без них сервер «пустой» и карты подбирает расчёт. */
    private Long gpuId;

    @Min(value = 1, message = "Карт в сервере – от 1 до 8")
    @Max(value = 8, message = "Карт в сервере – от 1 до 8")
    @JsonDeserialize(using = StrictIntegerDeserializer.class)
    private Integer gpuCount;

    @Positive(message = "Серверов должно быть больше 0")
    @JsonDeserialize(using = StrictIntegerDeserializer.class)
    private Integer serverCount;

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

    @NotNull(message = "Цена сервера без GPU обязательна")
    @DecimalMin(value = "0.0", inclusive = false,
            message = "Цена сервера без GPU должна быть больше 0")
    private BigDecimal priceWithoutGpuRub;

    @NotBlank(message = "Ссылка на источник обязательна")
    private String source;

    @NotNull(message = "Дата источника обязательна")
    @JsonDeserialize(using = StrictLocalDateDeserializer.class)
    private LocalDate sourceDate;

    private String comment;
}
