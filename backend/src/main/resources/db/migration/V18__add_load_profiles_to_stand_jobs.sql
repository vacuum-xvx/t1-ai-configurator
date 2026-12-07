ALTER TABLE stand_jobs
    ADD COLUMN load_profile VARCHAR(20),
    ADD COLUMN context_tokens INTEGER,
    ADD COLUMN sessions_per_copy INTEGER,
    ADD COLUMN total_sessions INTEGER,
    ADD COLUMN target_ttft_seconds NUMERIC(12, 4),
    ADD COLUMN target_tpot_ms NUMERIC(12, 4),
    ADD COLUMN target_rps NUMERIC(14, 4),
    ADD COLUMN rps_reserve_percent NUMERIC(7, 3);

ALTER TABLE stand_jobs
    ADD CONSTRAINT chk_stand_jobs_load_profile CHECK (load_profile IS NULL OR load_profile IN ('CHAT', 'RAG', 'BATCH', 'MANUAL')),
    ADD CONSTRAINT chk_stand_jobs_extended_load
        CHECK (
            (context_tokens IS NULL OR context_tokens > 0)
            AND (sessions_per_copy IS NULL OR sessions_per_copy > 0)
            AND (total_sessions IS NULL OR total_sessions > 0)
            AND (target_ttft_seconds IS NULL OR target_ttft_seconds >= 0.05)
            AND (target_tpot_ms IS NULL OR target_tpot_ms >= 5)
            AND (target_rps IS NULL OR target_rps >= 0)
            AND (rps_reserve_percent IS NULL OR rps_reserve_percent BETWEEN 0 AND 100)
        );