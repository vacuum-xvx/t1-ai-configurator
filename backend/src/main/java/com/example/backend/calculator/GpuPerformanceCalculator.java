package com.example.backend.calculator;

import java.math.BigDecimal;
import java.math.MathContext;

public class GpuPerformanceCalculator {

    private static final BigDecimal BILLION =
            new BigDecimal("1000000000");

    private static final BigDecimal TRILLION =
            new BigDecimal("1000000000000");

    private static final BigDecimal THOUSAND =
            new BigDecimal("1000");

    private static final MathContext MC = MathContext.DECIMAL128;

    public Result calculate(Input input) {

        if (input == null) {
            throw new IllegalArgumentException(
                    "Параметры производительности не заданы"
            );
        }

        if (input.gpuCount() <= 0
                || input.sessions() <= 0
                || input.inputTokens() <= 0) {
            throw new IllegalArgumentException(
                    "Количество GPU, сессий и длина запроса должны быть больше 0"
            );
        }

        if (!positive(input.activeParametersCount())
                || !positive(input.weightBytesPerElement())
                || input.kvCacheBytes() == null
                || input.kvCacheBytes().signum() < 0
                || !positive(input.ttftK())
                || !positive(input.tpotK())
                || input.cpuPowerW() == null
                || input.otherPowerKw() == null) {
            throw new IllegalArgumentException(
                    "Параметры производительности заданы некорректно"
            );
        }

        BigDecimal tp = BigDecimal.valueOf(input.gpuCount());

        // N_act * b_w + M_KV.
        BigDecimal memoryWork = input.activeParametersCount()
                .multiply(input.weightBytesPerElement(), MC)
                .add(input.kvCacheBytes(), MC);

        // B хранится в ГБ/с, переводим в байты/с.
        BigDecimal tpotSeconds = null;

        if (positive(input.memoryBandwidthGbS())) {
            BigDecimal bandwidthBytesPerSecond =
                    input.memoryBandwidthGbS().multiply(BILLION, MC);

            tpotSeconds = memoryWork.divide(
                    tp.multiply(bandwidthBytesPerSecond, MC),
                    MC
            ).multiply(input.tpotK(), MC);
        }

        // 2 * N_act * T_in / (TP * F).
        BigDecimal ttftSeconds = null;

        if (positive(input.tflops())) {
            BigDecimal flops = input.tflops().multiply(TRILLION, MC);

            ttftSeconds = BigDecimal.valueOf(2)
                    .multiply(input.activeParametersCount(), MC)
                    .multiply(
                            BigDecimal.valueOf(input.inputTokens()),
                            MC
                    )
                    .divide(tp.multiply(flops, MC), MC)
                    .multiply(input.ttftK(), MC);
        }

        BigDecimal outputTokensPerSecond = null;

        if (positive(tpotSeconds)) {
            outputTokensPerSecond =
                    BigDecimal.valueOf(input.sessions())
                            .divide(tpotSeconds, MC);
        }

        // Предварительная оценка мощности.
        BigDecimal serverPowerKw = null;

        if (input.gpuPowerW() != null) {
            serverPowerKw = tp.multiply(input.gpuPowerW(), MC)
                    .add(
                            input.cpuPowerW().multiply(
                                    BigDecimal.valueOf(2), MC
                            ),
                            MC
                    )
                    .divide(THOUSAND, MC)
                    .add(input.otherPowerKw(), MC);
        }

        return new Result(
                tpotSeconds,
                ttftSeconds,
                outputTokensPerSecond,
                serverPowerKw
        );
    }

    private boolean positive(BigDecimal value) {
        return value != null && value.signum() > 0;
    }

    public record Input(
            BigDecimal activeParametersCount,
            BigDecimal weightBytesPerElement,
            BigDecimal kvCacheBytes,
            int gpuCount,
            int sessions,
            int inputTokens,
            BigDecimal memoryBandwidthGbS,
            BigDecimal tflops,
            BigDecimal gpuPowerW,
            BigDecimal cpuPowerW,
            BigDecimal otherPowerKw,
            BigDecimal ttftK,
            BigDecimal tpotK
    ) {}

    public record Result(
            BigDecimal tpotSeconds,
            BigDecimal ttftSeconds,
            BigDecimal outputTokensPerSecond,
            BigDecimal serverPowerKw
    ) {}
}