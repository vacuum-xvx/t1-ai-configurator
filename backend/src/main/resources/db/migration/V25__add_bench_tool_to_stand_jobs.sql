-- Инструмент замера в заявке на тест: vllm bench serve (как было) или GuideLLM
ALTER TABLE stand_jobs
    ADD COLUMN bench_tool VARCHAR(20) NOT NULL DEFAULT 'VLLM_BENCH'
        CHECK (bench_tool IN ('VLLM_BENCH', 'GUIDELLM'));
