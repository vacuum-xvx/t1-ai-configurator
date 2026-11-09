package com.example.backend.calculator;

import java.math.BigDecimal;
import java.math.MathContext;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/** Pure calculation class: no Spring, repositories, database access or I/O. */
public class GpuMemoryCalculator {
    private static final BigDecimal BILLION = new BigDecimal("1000000000");
    private static final MathContext MC = MathContext.DECIMAL128;
    private static final List<Integer> GPU_COUNTS = List.of(1, 2, 4, 8);

    public PlacementCalculation calculatePlacement(MemoryCalculationInput input) {
        validatePrecision(input);
        List<MemoryCalculation> attempts = new ArrayList<>();
        List<Integer> allowed = new ArrayList<>();

        for (int count : GPU_COUNTS) {
            if (count > input.maxCardsInServer()) continue;
            String divisionError = getDivisionError(input.attentionHeads(), input.kvHeads(), count);
            if (divisionError != null) {
                attempts.add(new MemoryCalculation(count, false, divisionError,
                        null, null, null, null, null, null, false, "Модель нельзя поделить на " + count + " карт: " + divisionError));
                continue;
            }
            allowed.add(count);
            MemoryCalculation result = calculateForGpuCount(input, count);
            attempts.add(result);
            if (result.fits()) return new PlacementCalculation(true, count, result, attempts, allowed,
                    "Модель помещается на " + count + " GPU.");
        }

        if (allowed.isEmpty()) {
            String reason = attempts.isEmpty() ? "В сервере нет допустимого количества GPU (1, 2, 4 или 8)."
                    : attempts.get(attempts.size() - 1).divisionError();
            return new PlacementCalculation(false, null, null, attempts, allowed,
                    "Модель нельзя разместить: " + reason);
        }

        MemoryCalculation lastValid = null;
        for (MemoryCalculation attempt : attempts) if (attempt.divisible()) lastValid = attempt;
        return new PlacementCalculation(false, null, lastValid, attempts, allowed,
                "Модель не помещается. Не хватает " + lastValid.freeBytes().abs().toPlainString() + " байт при размещении на " + lastValid.gpuCount() + " GPU.");
    }

    public MemoryCalculation calculateForGpuCount(MemoryCalculationInput input, int gpuCount) {
        if (!GPU_COUNTS.contains(gpuCount) || gpuCount > input.maxCardsInServer()) {
            throw new IllegalArgumentException("Количество GPU должно быть 1, 2, 4 или 8 и не превышать число карт в сервере");
        }
        String divisionError = getDivisionError(input.attentionHeads(), input.kvHeads(), gpuCount);
        if (divisionError != null) return new MemoryCalculation(gpuCount, false, divisionError,
                null, null, null, null, null, null, false, "Модель нельзя поделить на " + gpuCount + " карт: " + divisionError);
        validatePrecision(input);

        BigDecimal weightBytes = input.parametersCount()
                .multiply(bytesPerElement(input.weightsPrecision()), MC)
                .multiply(input.weightsReserve(), MC);

        // When there are more GPU than KV heads, each GPU receives a copy of KV heads.
        int effectiveKvHeads = Math.max(input.kvHeads(), gpuCount);
        BigDecimal kvBytesPerToken = BigDecimal.valueOf(2L)
                .multiply(BigDecimal.valueOf(input.layersCount()))
                .multiply(BigDecimal.valueOf(effectiveKvHeads))
                .multiply(BigDecimal.valueOf(input.headSize()))
                .multiply(bytesPerElement(input.kvPrecision()), MC);

        BigDecimal totalKvBytes = kvBytesPerToken
                .multiply(BigDecimal.valueOf(input.sessions()))
                .multiply(BigDecimal.valueOf((long) input.inputTokens() + input.outputTokens()), MC);
        BigDecimal requiredBytes = weightBytes.add(totalKvBytes, MC);
        BigDecimal availableBytes = BigDecimal.valueOf(input.vramGbPerCard())
                .multiply(BILLION)
                .multiply(BigDecimal.valueOf(gpuCount))
                .multiply(input.gpuMemoryUtilization(), MC);
        BigDecimal freeBytes = availableBytes.subtract(requiredBytes, MC);
        boolean fits = requiredBytes.compareTo(availableBytes) <= 0;
        return new MemoryCalculation(gpuCount, true, null, weightBytes, kvBytesPerToken,
                totalKvBytes, requiredBytes, availableBytes, freeBytes, fits,
                fits ? "Помещается" : "Не помещается");
    }

    private String getDivisionError(int attentionHeads, int kvHeads, int gpuCount) {
        if (attentionHeads % gpuCount != 0) {
            return attentionHeads + " голов внимания не делятся на " + gpuCount + " карт нацело";
        }
        if (kvHeads % gpuCount != 0 && gpuCount % kvHeads != 0) {
            return kvHeads + " KV-голов и " + gpuCount + " карт не делятся друг на друга нацело";
        }
        return null;
    }

    private void validatePrecision(MemoryCalculationInput input) {
        Set<String> gpuPrecisions = normalizePrecisionSet(input.gpuSupportedPrecisions());
        String weights = normalizePrecision(input.weightsPrecision());
        String kv = normalizePrecision(input.kvPrecision());
        if (!gpuPrecisions.contains(weights)) throw new IllegalArgumentException("Карта не поддерживает точность весов " + input.weightsPrecision());
        if (!gpuPrecisions.contains(kv)) throw new IllegalArgumentException("Карта не поддерживает точность KV-кэша " + input.kvPrecision());
        if ("FP4".equals(kv)) throw new IllegalArgumentException("Для KV-кэша точность FP4 не поддерживается методикой");
    }

    private Set<String> normalizePrecisionSet(String value) {
        if (value == null || value.isBlank()) throw new IllegalArgumentException("В каталоге GPU не указаны поддерживаемые точности");
        return java.util.Arrays.stream(value.toUpperCase(Locale.ROOT).split("[,;/]+"))
                .filter(s -> !s.isBlank())
                .map(this::normalizePrecision)
                .collect(java.util.stream.Collectors.toSet());
    }

    private String normalizePrecision(String value) {
        String normalized = value.trim().toUpperCase(Locale.ROOT).replace("16 БИТ", "FP16").replace("16BIT", "FP16")
                .replace("8 БИТ", "FP8").replace("BF 16", "BF16");
        return normalized;
    }

    private BigDecimal bytesPerElement(String precision) {
        return switch (normalizePrecision(precision)) {
            case "FP16", "BF16" -> new BigDecimal("2");
            case "FP8", "INT8" -> BigDecimal.ONE;
            case "FP4" -> new BigDecimal("0.5");
            default -> throw new IllegalArgumentException("Неизвестная точность: " + precision);
        };
    }

    public record PlacementCalculation(boolean fits, Integer selectedGpuCount,
                                       MemoryCalculation selectedCalculation,
                                       List<MemoryCalculation> attempts,
                                       List<Integer> allowedGpuCounts,
                                       String message) {}
}
