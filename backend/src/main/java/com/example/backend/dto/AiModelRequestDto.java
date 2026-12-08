package com.example.backend.dto;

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
public class AiModelRequestDto {

    @NotBlank(message = "Название модели обязательно")
    @Size(max = 255, message = "Название модели не должно превышать 255 символов")
    private String name;

    @NotBlank(message = "Разработчик обязателен")
    @Size(max = 255, message = "Название разработчика не должно превышать 255 символов")
    private String developer;

    @NotNull(message = "Количество параметров обязательно")
    @Positive(message = "Количество параметров должно быть больше 0")
    @JsonDeserialize(using = StrictDoubleDeserializer.class)
    private Double paramsMrd;

    @NotNull(message = "Максимальный размер контекста обязателен")
    @Positive(message = "Максимальный размер контекста должен быть больше 0")
    @JsonDeserialize(using = StrictIntegerDeserializer.class)
    private Integer maxContextTokens;

    @NotBlank(message = "Модальность обязательна")
    @Size(max = 100, message = "Модальность не должна превышать 100 символов")
    private String modality;

    @NotBlank(message = "Варианты точности обязательны")
    @Size(max = 100, message = "Варианты точности не должны превышать 100 символов")
    private String precisions;

    @Size(max = 50, message = "Метод квантования не должен превышать 50 символов")
    private String quantizationMethod;  

    @Positive(message = "Количество слоёв должно быть больше 0")
    @JsonDeserialize(using = StrictIntegerDeserializer.class)
    private Integer layersCount;

    @Positive(message = "Количество слоёв полного внимания должно быть больше 0")
    @JsonDeserialize(using = StrictIntegerDeserializer.class)
    private Integer fullAttentionLayersCount;

    @Positive(message = "Количество слоёв линейного внимания должно быть больше 0")
    @JsonDeserialize(using = StrictIntegerDeserializer.class)
    private Integer linearAttentionLayersCount;

    @Positive(message = "Количество голов внимания должно быть больше 0")
    @JsonDeserialize(using = StrictIntegerDeserializer.class)
    private Integer attentionHeads;

    @Positive(message = "Количество KV-голов должно быть больше 0")
    @JsonDeserialize(using = StrictIntegerDeserializer.class)
    private Integer kvHeads;

    @Positive(message = "Размер головы должен быть больше 0")
    @JsonDeserialize(using = StrictIntegerDeserializer.class)
    private Integer headSize;

    @NotBlank(message = "Источник информации обязателен")
    private String source;

    @NotNull(message = "Дата проверки источника обязательна")
    @JsonDeserialize(using = StrictLocalDateDeserializer.class)
    private LocalDate sourceDate;

    @Positive(message = "Активное число параметров должно быть больше 0")
    @JsonDeserialize(using = StrictDoubleDeserializer.class)
    private Double activeParamsMrd;

    @Size(max = 255, message = "hfId не должен превышать 255 символов")
    private String hfId;
}
