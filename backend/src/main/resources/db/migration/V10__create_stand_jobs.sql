CREATE TABLE stand_jobs (
    id BIGSERIAL PRIMARY KEY,

    calculation_id BIGINT NOT NULL REFERENCES calculations(id) ON DELETE RESTRICT,

    model_id BIGINT NOT NULL REFERENCES models(id) ON DELETE RESTRICT,
    gpu_id BIGINT NOT NULL REFERENCES gpus(id) ON DELETE RESTRICT,
    platform_id BIGINT REFERENCES server_platforms(id) ON DELETE RESTRICT,

    gpu_count INTEGER NOT NULL CHECK (gpu_count > 0),
    tp INTEGER NOT NULL CHECK (tp > 0),
    weights_precision VARCHAR(20) NOT NULL,
    kv_precision VARCHAR(20) NOT NULL,

    input_tokens INTEGER,
    output_tokens INTEGER,
    concurrency INTEGER,
    request_rate DOUBLE PRECISION,

    status VARCHAR(20) NOT NULL DEFAULT 'QUEUED'
        CHECK (status IN ('QUEUED', 'RUNNING', 'DONE', 'FAILED', 'CANCELLED')),

    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    started_at TIMESTAMP WITH TIME ZONE,
    finished_at TIMESTAMP WITH TIME ZONE,

    error TEXT,
    log TEXT,

    result_json JSONB,
    test_id BIGINT REFERENCES benchmark_tests(id) ON DELETE RESTRICT,

    CONSTRAINT chk_stand_jobs_tp CHECK (tp <= gpu_count),
    CONSTRAINT chk_stand_jobs_load CHECK (
        (input_tokens IS NULL OR input_tokens > 0)
        AND (output_tokens IS NULL OR output_tokens > 0)
        AND (concurrency IS NULL OR concurrency > 0)
        AND (request_rate IS NULL OR request_rate > 0)
    )
);

CREATE INDEX idx_stand_jobs_queue
    ON stand_jobs(status, created_at, id);

CREATE INDEX idx_stand_jobs_timeout
    ON stand_jobs(status, started_at);

CREATE INDEX idx_stand_jobs_calculation
    ON stand_jobs(calculation_id);

CREATE INDEX idx_stand_jobs_test
    ON stand_jobs(test_id);