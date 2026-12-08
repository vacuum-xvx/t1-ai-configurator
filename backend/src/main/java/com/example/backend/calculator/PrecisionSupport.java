package com.example.backend.calculator;

import java.util.Set;

/**
 * Подходит ли карта для точности весов или KV-кэша.
 * Карта должна уметь либо саму точность, либо ту, в которой реально идут вычисления:
 * <ul>
 *   <li>INT4 (AWQ, GPTQ) – веса распаковываются и умножаются в FP16 (W4A16);</li>
 *   <li>NVFP4 – вариант FP4;</li>
 *   <li>BF16 – на картах без BF16 (Volta, Turing) движок считает в FP16: те же 2 байта и та же скорость.</li>
 * </ul>
 */
public final class PrecisionSupport {

    private PrecisionSupport() {
    }

    /** Точность, на которой считает карта. Ожидает нормализованное значение (FP16, BF16, INT4…). */
    public static String computePrecision(String precision) {
        return switch (precision) {
            case "INT4", "BF16" -> "FP16";
            case "NVFP4" -> "FP4";
            default -> precision;
        };
    }

    /** gpuPrecisions и precision – нормализованные (верхний регистр, без пробелов). */
    public static boolean supports(Set<String> gpuPrecisions, String precision) {
        return gpuPrecisions.contains(precision) || gpuPrecisions.contains(computePrecision(precision));
    }
}
