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

    /**
     * Можно ли запустить модель с весами в этой точности. Кроме готовых вариантов из каталога –
     * FP8 из 16- или 32-битных весов: движок (vLLM, SGLang) квантует их сам при запуске
     * ({@code --quantization fp8}), готовый FP8-чекпойнт не нужен. Так же запускает и бенч стенда.
     * INT4 и INT8 так не получить: им нужна калибровка, то есть готовые веса (AWQ, GPTQ).
     * Обе стороны – нормализованные значения. Умеет ли FP8 карта, проверяется отдельно.
     */
    public static boolean modelOffers(Set<String> modelPrecisions, String precision) {
        return modelPrecisions.contains(precision)
                || ("FP4".equals(precision) && modelPrecisions.contains("NVFP4"))
                || ("FP8".equals(precision) && quantizableToFp8(modelPrecisions));
    }

    /** Есть веса, из которых движок сделает FP8 при запуске. */
    public static boolean quantizableToFp8(Set<String> modelPrecisions) {
        return modelPrecisions.contains("BF16") || modelPrecisions.contains("FP16") || modelPrecisions.contains("FP32");
    }

    /** gpuPrecisions и precision – нормализованные (верхний регистр, без пробелов). */
    public static boolean supports(Set<String> gpuPrecisions, String precision) {
        return gpuPrecisions.contains(precision) || gpuPrecisions.contains(computePrecision(precision));
    }
}
