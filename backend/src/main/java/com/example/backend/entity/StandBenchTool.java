package com.example.backend.entity;

/** Чем воркер даёт нагрузку на стенд. Результат приводится к одним метрикам, в тесте пишется инструмент. */
public enum StandBenchTool {
    VLLM_BENCH,
    GUIDELLM
}
