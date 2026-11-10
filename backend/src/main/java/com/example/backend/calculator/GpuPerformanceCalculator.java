package com.example.backend.calculator;

import java.math.BigDecimal;
import java.math.MathContext;

public class GpuPerformanceCalculator {

    private static final BigDecimal TRILLION =
            new BigDecimal("1000000000000");

    private static final BigDecimal THOUSAND =
            new BigDecimal("1000");

    private static final MathContext MC = MathContext.DECIMAL128;

    public Result calculate(Input input) {
        if (input.gpuCount() <= 0
                || input.sessions() <= 0
                || input.inputTokens() <= 0) {
                throw new IllegalArgumentException(
                        "Количество GPU, сессий и длина запроса должны быть больше 0"
                );
        }

        if (input.parametersCount() == null
                || input.parametersCount().signum() <= 0
                || input.weightBytesPerElement() == null
                || input.weightBytesPerElement().signum() <= 0
                || input.kvCacheBytes() == null
                || input.kvCacheBytes().signum() < 0
                || input.cpuPowerW() == null
                || input.otherPowerKw() == null) {
                throw new IllegalArgumentException(
                        "Параметры производительности и питания заданы некорректно"
                );
        }

        BigDecimal weightsBytes = input.parametersCount()
                .multiply(input.weightBytesPerElement(), MC);

        // TPOT рассчитываем только при наличии пропускной способности.
        BigDecimal tpotSeconds = null;

        if (input.memoryBandwidthTbS() != null
                && input.memoryBandwidthTbS().signum() > 0) {

                BigDecimal bandwidthBytesPerSecond =
                        input.memoryBandwidthTbS().multiply(TRILLION, MC);

                tpotSeconds = weightsBytes
                        .add(input.kvCacheBytes(), MC)
                        .divide(
                                BigDecimal.valueOf(input.gpuCount())
                                        .multiply(bandwidthBytesPerSecond, MC),
                                MC
                        );
        }

        // TTFT рассчитываем только при наличии TFLOPS.
        BigDecimal ttftSeconds = null;

        if (input.tflops() != null && input.tflops().signum() > 0) {
                ttftSeconds = BigDecimal.valueOf(2)
                        .multiply(input.parametersCount(), MC)
                        .multiply(BigDecimal.valueOf(input.inputTokens()), MC)
                        .divide(
                                BigDecimal.valueOf(input.gpuCount())
                                        .multiply(
                                                input.tflops().multiply(TRILLION, MC),
                                                MC
                                        ),
                                MC
                        );
        }

        // Скорость генерации зависит от TPOT.
        BigDecimal outputTokensPerSecond = null;

        if (tpotSeconds != null) {
                outputTokensPerSecond = BigDecimal.valueOf(input.sessions())
                        .divide(tpotSeconds, MC);
        }

        // Мощность сервера рассчитываем только при наличии мощности GPU.
        BigDecimal serverPowerKw = null;

        if (input.gpuPowerW() != null) {
                serverPowerKw = BigDecimal.valueOf(input.gpuCount())
                        .multiply(input.gpuPowerW(), MC)
                        .add(
                                input.cpuPowerW().multiply(BigDecimal.valueOf(2), MC),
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

    public record Input(
            BigDecimal parametersCount,
            BigDecimal weightBytesPerElement,
            BigDecimal kvCacheBytes,
            int gpuCount,
            int sessions,
            int inputTokens,
            BigDecimal memoryBandwidthTbS,
            BigDecimal tflops,
            BigDecimal gpuPowerW,
            BigDecimal cpuPowerW,
            BigDecimal otherPowerKw
    ) {}

    public record Result(
            BigDecimal tpotSeconds,
            BigDecimal ttftSeconds,
            BigDecimal outputTokensPerSecond,
            BigDecimal serverPowerKw
    ) {}
}
