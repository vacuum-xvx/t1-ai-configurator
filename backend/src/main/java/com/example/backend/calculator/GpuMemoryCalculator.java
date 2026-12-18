
package com.example.backend.calculator;

import java.math.BigDecimal;
import java.math.MathContext;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Set;

public class GpuMemoryCalculator {

    private static final BigDecimal BILLION = new BigDecimal("1000000000");
    
    private static final BigDecimal WARNING_MEMORY_GB = BILLION;

    private static final MathContext MC = MathContext.DECIMAL128;

    private static final java.util.regex.Pattern PRECISION_SPLIT =
            java.util.regex.Pattern.compile("[,;/]+");

    private static final List<Integer> GPU_COUNTS = List.of(1, 2, 4, 8);

    public PlacementCalculation calculatePlacement(MemoryCalculationInput input) {
        return calculatePlacements(input, PlacementMode.FIRST).getFirst();
    }

    public List<PlacementCalculation> calculatePlacementVariants(MemoryCalculationInput input) {
        return calculatePlacements(input, PlacementMode.ALL);
    }

    /** В каталоге нужен минимальный TP и фактическая проверка каждого столбца, включая большие TP. */
    public PlacementCalculation calculateCatalogPlacement(MemoryCalculationInput input) {
        return calculatePlacements(input, PlacementMode.CATALOG).getFirst();
    }

    public enum PlacementMode { FIRST, ALL, CATALOG }

    public List<PlacementCalculation> calculatePlacements(MemoryCalculationInput input, PlacementMode mode) {

        if (input == null) {
            throw new IllegalArgumentException( "Параметры расчёта не заданы");
        }
        validatePrecision(input);

        List<MemoryCalculation> attempts = new ArrayList<>();
        List<Integer> allowed = new ArrayList<>();
        List<PlacementCalculation> fitting = new ArrayList<>();

        MemoryCalculation largestDivisibleAttempt = null;

        for (int count : GPU_COUNTS) {

            if (count > input.maxCardsInServer()) {
                continue;
            }

            String divisionError = getDivisionError(
                    input.attentionHeads(),
                    input.kvHeads(),
                    count
            );

            if (divisionError != null) {

                attempts.add(new MemoryCalculation(
                        count,
                        false,
                        divisionError,
                        null,
                        null,
                        null,
                        null,
                        null,
                        null,
                        false,
                        "Модель нельзя разделить на "
                                + count + " GPU: " + divisionError
                ));

                continue;
            }

            allowed.add(count);

            MemoryCalculation result = calculateForGpuCount(input, count);

            attempts.add(result);

            largestDivisibleAttempt = result;

            if (result.fits()) {

                String message = "Модель помещается на "
                        + count + " GPU.";

                // Предупреждение, если свободной памяти меньше 1 ГБ.
                if (result.freeBytes().compareTo(WARNING_MEMORY_GB) < 0) {

                    BigDecimal freeGb = result.freeBytes()
                            .divide(BILLION, 3, java.math.RoundingMode.HALF_UP);

                    message += " ВНИМАНИЕ: запас видеопамяти составляет "
                            + freeGb.toPlainString()
                            + " ГБ, что меньше 1 ГБ. "
                            + "Рекомендуется дополнительная проверка конфигурации.";
                }

                fitting.add(new PlacementCalculation(
                        true,
                        count,
                        result,
                        List.copyOf(attempts),
                        List.copyOf(allowed),
                        message
                ));
                if (mode == PlacementMode.FIRST) {
                    return fitting;
                }
            }
        }

        if (mode == PlacementMode.CATALOG && !fitting.isEmpty()) {
            PlacementCalculation first = fitting.getFirst();
            return List.of(new PlacementCalculation(true, first.selectedGpuCount(),
                    first.selectedCalculation(), List.copyOf(attempts), List.copyOf(allowed), first.message()));
        }

        if (!fitting.isEmpty()) {
            return fitting;
        }

        if (largestDivisibleAttempt == null) {

            String reason = attempts.isEmpty()
                    ? "В сервере нет допустимого количества GPU."
                    : attempts.get(attempts.size() - 1).divisionError();

            return List.of(new PlacementCalculation(
                    false,
                    null,
                    null,
                    List.copyOf(attempts),
                    List.copyOf(allowed),
                    "Модель нельзя разместить: " + reason
            ));
        }

        BigDecimal missingGb = largestDivisibleAttempt.freeBytes()
                .abs()
                .divide(BILLION, 3, java.math.RoundingMode.HALF_UP);

        String message =
                "Модель не помещается. Не хватает "
                        + missingGb.stripTrailingZeros().toPlainString()
                        + " ГБ видеопамяти при размещении на "
                        + largestDivisibleAttempt.gpuCount()
                        + " GPU."
                        + tightFitNote(input, allowed);

        return List.of(new PlacementCalculation(
                false,
                null,
                largestDivisibleAttempt,
                List.copyOf(attempts),
                List.copyOf(allowed),
                message
        ));
    }

    public MemoryCalculation calculateForGpuCount(
            MemoryCalculationInput input,
            int gpuCount) {

        if (input == null) {
            throw new IllegalArgumentException(
                    "Параметры расчёта не заданы");
        }

        if (!GPU_COUNTS.contains(gpuCount)
                || gpuCount > input.maxCardsInServer()) {

            throw new IllegalArgumentException(
                    "Количество GPU должно быть 1, 2, 4 или 8 "
                            + "и не превышать число карт в сервере"
            );
        }

        String divisionError = getDivisionError(
                input.attentionHeads(),
                input.kvHeads(),
                gpuCount
        );

        if (divisionError != null) {

            return new MemoryCalculation(
                    gpuCount,
                    false,
                    divisionError,
                    null,
                    null,
                    null,
                    null,
                    null,
                    null,
                    false,
                    "Модель нельзя разделить на "
                            + gpuCount + " GPU: " + divisionError
            );
        }

        validatePrecision(input);

        // 1. Память под веса:
        // M_w = N * b_w * 1.2.
        // Коэффициент резерва берётся из настроек.

        BigDecimal weightBytes = input.parametersCount()
                .multiply(
                        bytesPerElement(input.weightsPrecision()),
                        MC
                )
                .multiply(input.weightsReserve(), MC);

        int effectiveKvHeads = Math.max(input.kvHeads(), gpuCount);



        BigDecimal kvBytesPerToken = BigDecimal.valueOf(2L)
                .multiply(
                        BigDecimal.valueOf(input.layersCount())
                )
                .multiply(
                        BigDecimal.valueOf(effectiveKvHeads)
                )
                .multiply(
                        BigDecimal.valueOf(input.headSize())
                )
                .multiply(
                        bytesPerElement(input.kvPrecision()),
                        MC
                );

        BigDecimal totalKvBytes = kvBytesPerToken
                .multiply(
                        BigDecimal.valueOf(input.sessions()),
                        MC
                )
                .multiply(
                        BigDecimal.valueOf(
                                (long) input.inputTokens()
                                        + input.outputTokens()
                        ),
                        MC
                );

        BigDecimal requiredBytes =
                weightBytes.add(totalKvBytes, MC);


        // 6. Доступная память:
        // Доступная память:
        // M_available = доля_доступной_памяти * TP * V.
        // Значение доли берётся из настроек (по умолчанию 0.9).

        BigDecimal availableBytes =
                BigDecimal.valueOf(input.vramGbPerCard())
                        .multiply(BILLION)
                        .multiply(BigDecimal.valueOf(gpuCount))
                        .multiply(
                                input.gpuMemoryUtilization(),
                                MC
                        );


        BigDecimal freeBytes =
                availableBytes.subtract(requiredBytes, MC);


        boolean fits =
                requiredBytes.compareTo(availableBytes) <= 0;


        return new MemoryCalculation(
                gpuCount,
                true,
                null,
                weightBytes,
                kvBytesPerToken,
                totalKvBytes,
                requiredBytes,
                availableBytes,
                freeBytes,
                fits,
                fits ? "Помещается" : "Не помещается"
        );
    }

    /**
     * Копия на нескольких серверах – когда в один сервер модель не помещается.
     * Внутри сервера модель делится по картам (TP – наибольшее допустимое число карт в сервере),
     * между серверами – по слоям (PP – число серверов). Так её запускает воркер:
     * --tensor-parallel-size TP --pipeline-parallel-size PP.
     * Возвращает размещение на наименьшем числе серверов или null, если не хватает и maxServers.
     */
    public PlacementCalculation calculatePipelinePlacement(MemoryCalculationInput input, int maxServers) {
        // Наибольший TP – меньше серверов и быстрее токен; варианты идут от меньшего TP к большему
        List<PlacementCalculation> variants = calculatePipelineVariants(input, maxServers);
        return variants.isEmpty() ? null : variants.getLast();
    }

    /**
     * Все кластерные варианты для подбора: для каждого допустимого числа карт в сервере (TP), при котором
     * в один сервер модель не помещается, – наименьшее число серверов. Так в подбор попадают и платформы
     * с малым числом слотов (2 сервера по 4 карты), а лучший вариант выбирается по TCO и задержкам.
     */
    public List<PlacementCalculation> calculatePipelineVariants(MemoryCalculationInput input, int maxServers) {
        List<PlacementCalculation> variants = new ArrayList<>();
        if (input == null || maxServers < 2) {
            return variants;
        }
        validatePrecision(input);
        int limit = Math.min(maxServers, input.totalLayersCount());
        for (int tp : GPU_COUNTS) {
            if (tp > input.maxCardsInServer()
                    || getDivisionError(input.attentionHeads(), input.kvHeads(), tp) != null
                    || calculateForGpuCount(input, tp).fits()) {
                continue;
            }
            for (int servers = 2; servers <= limit; servers++) {
                MemoryCalculation result = calculateForPipeline(input, tp, servers);
                if (result.fits()) {
                    variants.add(new PlacementCalculation(true, result.gpuCount(), result, List.of(result),
                            List.of(tp), "Модель помещается на " + servers + " серверах по " + tp
                                    + " GPU (TP=" + tp + ", PP=" + servers + ")."));
                    break;
                }
            }
        }
        return variants;
    }

    /**
     * Память копии на servers серверах по tp карт. vLLM делит слои неровно: самому загруженному
     * серверу достаётся ⌈слоёв / серверов⌉, поэтому проверяем именно его – как previewCluster у теста.
     */
    public MemoryCalculation calculateForPipeline(MemoryCalculationInput input, int tp, int servers) {
        MemoryCalculation whole = calculateForGpuCount(input, tp);
        int layers = input.totalLayersCount();
        BigDecimal stageShare = BigDecimal.valueOf((layers + servers - 1) / servers)
                .divide(BigDecimal.valueOf(layers), MC);
        BigDecimal stageRequired = whole.requiredBytes().multiply(stageShare, MC);
        BigDecimal stageAvailable = whole.availableBytes();
        BigDecimal totalAvailable = stageAvailable.multiply(BigDecimal.valueOf(servers), MC);
        // Запас считаем по самому загруженному серверу: столько не хватает или остаётся на каждом
        BigDecimal free = stageAvailable.subtract(stageRequired, MC).multiply(BigDecimal.valueOf(servers), MC);
        boolean fits = stageRequired.compareTo(stageAvailable) <= 0;
        return new MemoryCalculation(
                tp * servers,
                true,
                null,
                whole.weightBytes(),
                whole.kvBytesPerToken(),
                whole.totalKvBytes(),
                whole.requiredBytes(),
                totalAvailable,
                free,
                fits,
                fits ? "Помещается" : "Не помещается",
                servers
        );
    }

    private String getDivisionError(
            int attentionHeads,
            int kvHeads,
            int gpuCount) {

        if (attentionHeads % gpuCount != 0) {

            return attentionHeads
                    + " голов внимания не делятся на "
                    + gpuCount + " карт нацело";
        }

        if (kvHeads % gpuCount != 0
                && gpuCount % kvHeads != 0) {

            return kvHeads
                    + " KV-голов и "
                    + gpuCount
                    + " карт не делятся друг на друга нацело";
        }

        return null;
    }

    private void validatePrecision(
            MemoryCalculationInput input) {

        Set<String> gpuPrecisions =
                normalizePrecisionSet(
                        input.gpuSupportedPrecisions()
                );

        String weights =
                normalizePrecision(input.weightsPrecision());

        String kv =
                normalizePrecision(input.kvPrecision());

        if (!PrecisionSupport.supports(gpuPrecisions, weights)) {

            throw new IllegalArgumentException(
                    "Карта не поддерживает точность весов "
                            + input.weightsPrecision()
            );
        }

        if (!PrecisionSupport.supports(gpuPrecisions, kv)) {

            throw new IllegalArgumentException(
                    "Карта не поддерживает точность KV-кэша "
                            + input.kvPrecision()
            );
        }

        if ("FP4".equals(kv)) {

            throw new IllegalArgumentException(
                    "Для KV-кэша точность FP4 не поддерживается методикой"
            );
        }
    }


    private Set<String> normalizePrecisionSet(String value) {

        if (value == null || value.isBlank()) {

            throw new IllegalArgumentException(
                    "В каталоге GPU не указаны поддерживаемые точности"
            );
        }

        String[] parts = PRECISION_SPLIT.split(value.toUpperCase(Locale.ROOT));
        Set<String> result = new java.util.HashSet<>(parts.length * 2);
        for (String part : parts) {
            if (!part.isBlank()) {
                result.add(normalizePrecision(part));
            }
        }
        return result;
    }


    private String normalizePrecision(String value) {

        if (value == null || value.isBlank()) {

            throw new IllegalArgumentException(
                    "Не указана точность"
            );
        }

        return value.trim()
                .toUpperCase(Locale.ROOT)
                .replace("16 БИТ", "FP16")
                .replace("16BIT", "FP16")
                .replace("8 БИТ", "FP8")
                .replace("BF 16", "BF16");
    }

    private BigDecimal bytesPerElement(String precision) {

        return switch (normalizePrecision(precision)) {

            case "FP16", "BF16" ->
                    new BigDecimal("2");

            case "FP8", "INT8" ->
                    BigDecimal.ONE;

            case "FP4", "NVFP4", "INT4" ->
                    new BigDecimal("0.5");

            default ->
                    throw new IllegalArgumentException(
                            "Неизвестная точность: " + precision
                    );
        };
    }

    public record PlacementCalculation(

            boolean fits,

            Integer selectedGpuCount,

            MemoryCalculation selectedCalculation,

            List<MemoryCalculation> attempts,

            List<Integer> allowedGpuCounts,

            String message

    ) {}

    /**
     * Методика закладывает на веса запас (×1,2 по умолчанию), а движок грузит их без запаса.
     * Не поместилось с запасом, но помещается впритык – так и пишем: это можно проверить тестом.
     */
    String tightFitNote(MemoryCalculationInput input, List<Integer> allowedCounts) {
        if (input.weightsReserve().compareTo(BigDecimal.ONE) <= 0) {
            return "";
        }
        MemoryCalculationInput tight = new MemoryCalculationInput(
                input.parametersCount(), input.layersCount(), input.attentionHeads(), input.kvHeads(),
                input.headSize(), input.maxContextTokens(), input.sessions(), input.inputTokens(),
                input.outputTokens(), input.contextTokens(), input.weightsPrecision(), input.kvPrecision(),
                input.maxCardsInServer(), input.vramGbPerCard(), input.gpuSupportedPrecisions(),
                BigDecimal.ONE, input.gpuMemoryUtilization(), input.totalLayersCount());
        for (int count : allowedCounts) {
            if (calculateForGpuCount(tight, count).fits()) {
                return " По методике веса считаются с запасом ×"
                        + input.weightsReserve().stripTrailingZeros().toPlainString().replace('.', ',')
                        + "; впритык, как грузит движок, модель помещается на " + count
                        + " GPU – можно проверить тестом на стенде.";
            }
        }
        return "";
    }

}
