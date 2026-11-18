package com.example.backend.calculator;

import java.math.BigDecimal;

import static org.junit.jupiter.api.Assertions.assertEquals;
import org.junit.jupiter.api.Test;

class GpuPerformanceCalculatorTest {

    private final GpuPerformanceCalculator calculator =
            new GpuPerformanceCalculator();

    @Test
    void calculatesTpotUsingGbPerSecond() {

        var result = calculator.calculate(input(
                new BigDecimal("1000000000"),
                new BigDecimal("100"),
                null,
                BigDecimal.ONE,
                BigDecimal.ONE
        ));

        // (1 млрд * 2 байта) / (100 ГБ/с) = 0.02 секунды.
        assertEquals(
                0,
                new BigDecimal("0.02").compareTo(result.tpotSeconds())
        );
    }

    @Test
    void appliesTpotCoefficient() {

        var result = calculator.calculate(input(
                new BigDecimal("1000000000"),
                new BigDecimal("100"),
                null,
                BigDecimal.ONE,
                new BigDecimal("2")
        ));

        assertEquals(
                0,
                new BigDecimal("0.04").compareTo(result.tpotSeconds())
        );
    }

    @Test
    void appliesTtftCoefficient() {

        var result = calculator.calculate(input(
                new BigDecimal("1000000000"),
                new BigDecimal("100"),
                new BigDecimal("100"),
                new BigDecimal("2"),
                BigDecimal.ONE
        ));

        // 2 * 1 млрд * 1000 / (1 * 100 TFLOPS) * 2.
        assertEquals(
                0,
                new BigDecimal("0.04").compareTo(result.ttftSeconds())
        );
    }

    private GpuPerformanceCalculator.Input input(
            BigDecimal activeParameters,
            BigDecimal bandwidth,
            BigDecimal tflops,
            BigDecimal ttftK,
            BigDecimal tpotK
    ) {
        return new GpuPerformanceCalculator.Input(
                activeParameters,
                new BigDecimal("2"),
                BigDecimal.ZERO,
                1,
                1,
                1000,
                bandwidth,
                tflops,
                new BigDecimal("300"),
                new BigDecimal("270"),
                new BigDecimal("0.36"),
                ttftK,
                tpotK
        );
    }
}