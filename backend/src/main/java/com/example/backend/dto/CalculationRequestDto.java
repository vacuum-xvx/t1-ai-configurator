package com.example.backend.dto;

import java.math.BigDecimal;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;

@Schema(description = "Запрос на расчёт конфигурации AI")
public record CalculationRequestDto(

        @NotNull
        @Schema(description = "Сценарий расчёта", example = "NEW_SELECTION")
        Scenario scenario,

        @NotNull
        @Valid
        ModelInput model,

        @NotBlank
        @Schema(description = "Точность весов", example = "FP16")
        String weightsPrecision,

        @NotBlank
        @Schema(description = "Точность KV-кэша", example = "FP16")
        String kvPrecision,

        @NotNull
        @Valid
        LoadInput load,

        @Valid
        EquipmentInput equipment,

        @Schema(description = "ID видеокарты для ограничения подбора")
        Long gpuId,

        @Schema(description = "ID серверной платформы для ограничения подбора")
        Long platformId,

        @Schema(description = "ID сборки из каталога для сценария OWN_EQUIPMENT")
        Long configurationId,

        @Schema(description = "Автор расчёта", example = "user")
        String author,

        @Schema(description = "Комментарий к расчёту")
        String comment

) {
    public CalculationRequestDto(
            Scenario scenario,
            ModelInput model,
            String weightsPrecision,
            String kvPrecision,
            LoadInput load,
            EquipmentInput equipment,
            Long gpuId,
            Long platformId,
            String author,
            String comment
    ) {
        this(
                scenario,
                model,
                weightsPrecision,
                kvPrecision,
                load,
                equipment,
                gpuId,
                platformId,
                null,
                author,
                comment
        );
    }

    public enum Scenario {
        NEW_SELECTION,
        OWN_EQUIPMENT
    }

    @Schema(description = "Характеристики модели")
    public record ModelInput(
            @Positive
            @Schema(description = "ID модели из каталога. Не передаётся при ручном вводе", example = "11", nullable = true)
            Long modelId,

            @Schema(description = "Название модели при ручном вводе", example = "My Custom LLM")
            String modelName,

            @DecimalMin("0.1")
            @Schema(description = "Количество параметров модели, млрд", example = "70")
            BigDecimal paramsMrd,

            @DecimalMin("0.000001")
            @Schema(description = "Активные параметры модели, млрд. Если не заданы, равны полному числу параметров", example = "70")
            BigDecimal activeParamsMrd,

            @Positive
            @Schema(description = "Количество слоёв", example = "80")
            Integer layersCount,

            @Positive
            @Schema(description = "Количество голов внимания", example = "64")
            Integer attentionHeads,

            @Positive
            @Schema(description = "Количество KV-голов", example = "8")
            Integer kvHeads,

            @Positive
            @Schema(description = "Размер головы", example = "128")
            Integer headSize,

            @NotNull
            @Positive
            @Schema(description = "Максимальный контекст модели в токенах", example = "131072")
            Integer maxContextTokens
    ) {
        public ModelInput(
                Long modelId,
                String modelName,
                BigDecimal paramsMrd,
                Integer layersCount,
                Integer attentionHeads,
                Integer kvHeads,
                Integer headSize,
                Integer maxContextTokens
        ) {
            this(
                    modelId,
                    modelName,
                    paramsMrd,
                    null,
                    layersCount,
                    attentionHeads,
                    kvHeads,
                    headSize,
                    maxContextTokens
            );
        }
    }
    public enum LoadProfile {
        CHAT,
        RAG,
        BATCH,
        MANUAL
    }

    public record LoadInput(
            @Schema(description = "Профиль нагрузки. Числовые параметры пользователь задаёт вручную", example = "CHAT")
            LoadProfile profile,

            @NotNull
            @Positive
            Integer inputTokens,

            @NotNull
            @Positive
            Integer outputTokens,

            @NotNull
            @Positive
            Integer contextTokens,

            @NotNull 
            @Positive 
            Integer sessionsPerCopy,

            @NotNull 
            @Positive 
            Integer totalSessions,

            @NotNull
            @DecimalMin("0.05")
            BigDecimal targetTtftSeconds,

            @NotNull
            @DecimalMin("5")
            BigDecimal targetTpotMs,

            @DecimalMin("0")
            BigDecimal targetRps,

            @DecimalMin("0")
            @jakarta.validation.constraints.DecimalMax("100")
            @Schema(description = "Резерв RPS в процентах. Если не задан, используется резерв из настроек", example = "20")
            BigDecimal rpsReservePercent,

            @Schema(description = "Запасной экземпляр (N+1). Если не задан, используется значение из настроек", example = "false")
            Boolean nPlusOne,

            @DecimalMin("8")
            @jakarta.validation.constraints.DecimalMax("20")
            @Schema(description = "Лимит мощности стойки, кВт. Если не задан, используется лимит из настроек", example = "8")
            BigDecimal rackPowerLimitKw,

            @Schema(description = "Подобрать батч (сессий на копию) самому: перебираются размеры от всех сессий до одной, "
                    + "для каждой пары GPU и платформы берётся самый дешёвый вариант, укладывающийся в память и задержки. "
                    + "sessionsPerCopy при этом – верхняя граница", example = "true")
            Boolean autoBatch

    ) {
        /** Без автоподбора батча. */
        public LoadInput(
                LoadProfile profile,
                Integer inputTokens,
                Integer outputTokens,
                Integer contextTokens,
                Integer sessionsPerCopy,
                Integer totalSessions,
                BigDecimal targetTtftSeconds,
                BigDecimal targetTpotMs,
                BigDecimal targetRps,
                BigDecimal rpsReservePercent,
                Boolean nPlusOne,
                BigDecimal rackPowerLimitKw
        ) {
            this(profile, inputTokens, outputTokens, contextTokens, sessionsPerCopy, totalSessions,
                    targetTtftSeconds, targetTpotMs, targetRps, rpsReservePercent, nPlusOne, rackPowerLimitKw, null);
        }

        /** Тот же запрос с другим батчем – для автоподбора. */
        public LoadInput withSessionsPerCopy(int sessions) {
            return new LoadInput(profile, inputTokens, outputTokens, contextTokens, sessions, totalSessions,
                    targetTtftSeconds, targetTpotMs, targetRps, rpsReservePercent, nPlusOne, rackPowerLimitKw, false);
        }
        /** Без N+1 и лимита стойки – оба берутся из настроек. */
        public LoadInput(
                LoadProfile profile,
                Integer inputTokens,
                Integer outputTokens,
                Integer contextTokens,
                Integer sessionsPerCopy,
                Integer totalSessions,
                BigDecimal targetTtftSeconds,
                BigDecimal targetTpotMs,
                BigDecimal targetRps,
                BigDecimal rpsReservePercent
        ) {
            this(profile, inputTokens, outputTokens, contextTokens, sessionsPerCopy, totalSessions,
                    targetTtftSeconds, targetTpotMs, targetRps, rpsReservePercent, null, null, null);
        }

        public LoadInput(
                Integer inputTokens,
                Integer outputTokens,
                Integer contextTokens,
                Integer sessionsPerCopy,
                Integer totalSessions,
                BigDecimal targetTtftSeconds,
                BigDecimal targetTpotMs,
                BigDecimal targetRps
        ) {
            this(null, inputTokens, outputTokens, contextTokens, sessionsPerCopy,
                    totalSessions, targetTtftSeconds, targetTpotMs, targetRps, null, null, null, null);
        }
    }

    public record EquipmentInput(

            @Positive
            Integer cardsPerServer,

            @Positive
            Integer servers,

            @Positive
            Integer racks

    ) {}
}
