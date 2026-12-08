package com.example.backend.service;

import static org.junit.jupiter.api.Assertions.assertEquals;

import java.util.List;

import org.junit.jupiter.api.Test;

/** Размеры батча, которые перебирает автоподбор: все сессии, половины до одной и степени двойки. */
class BatchSizesTest {

    @Test
    void hundredSessions() {
        assertEquals(List.of(100, 64, 50, 32, 25, 16, 13, 8, 7, 4, 2, 1),
                CalculationExecutionService.batchSizes(100));
    }

    @Test
    void oneSession() {
        assertEquals(List.of(1), CalculationExecutionService.batchSizes(1));
    }

    @Test
    void powerOfTwoIsNotDuplicated() {
        assertEquals(List.of(8, 4, 2, 1), CalculationExecutionService.batchSizes(8));
    }
}
