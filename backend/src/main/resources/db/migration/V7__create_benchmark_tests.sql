CREATE TABLE benchmark_tests (
    id BIGSERIAL PRIMARY KEY,

    model_id BIGINT NOT NULL,
    gpu_id BIGINT NOT NULL,
    platform_id BIGINT,

    gpu_count INTEGER NOT NULL CHECK (gpu_count > 0),
    tp INTEGER NOT NULL CHECK (tp > 0),

    runtime VARCHAR(255) NOT NULL,
    runtime_version VARCHAR(100) NOT NULL,

    weights_precision VARCHAR(20) NOT NULL
        CHECK (weights_precision IN ('FP16', 'BF16', 'FP8')),

    kv_precision VARCHAR(20) NOT NULL
        CHECK (kv_precision IN ('FP16', 'BF16', 'FP8')),

    input_tokens INTEGER NOT NULL CHECK (input_tokens > 0),
    output_tokens INTEGER NOT NULL CHECK (output_tokens > 0),
    concurrency INTEGER NOT NULL CHECK (concurrency > 0),

    request_rate DOUBLE PRECISION CHECK (
        request_rate IS NULL OR request_rate > 0
    ),

    num_requests INTEGER NOT NULL CHECK (num_requests > 0),
    num_warmups INTEGER NOT NULL CHECK (num_warmups >= 0),

    ttft_p50_ms DOUBLE PRECISION NOT NULL CHECK (ttft_p50_ms > 0),
    ttft_p90_ms DOUBLE PRECISION NOT NULL CHECK (ttft_p90_ms > 0),
    ttft_p99_ms DOUBLE PRECISION NOT NULL CHECK (ttft_p99_ms > 0),

    tpot_p50_ms DOUBLE PRECISION NOT NULL CHECK (tpot_p50_ms > 0),
    tpot_p90_ms DOUBLE PRECISION NOT NULL CHECK (tpot_p90_ms > 0),
    tpot_p99_ms DOUBLE PRECISION NOT NULL CHECK (tpot_p99_ms > 0),

    itl_p99_ms DOUBLE PRECISION CHECK (
        itl_p99_ms IS NULL OR itl_p99_ms > 0
    ),

    e2e_p99_ms DOUBLE PRECISION CHECK (
        e2e_p99_ms IS NULL OR e2e_p99_ms > 0
    ),

    output_throughput DOUBLE PRECISION NOT NULL
        CHECK (output_throughput > 0),

    request_throughput DOUBLE PRECISION NOT NULL
        CHECK (request_throughput > 0),

    peak_vram_gb DOUBLE PRECISION CHECK (
        peak_vram_gb IS NULL OR peak_vram_gb > 0
    ),

    source_type VARCHAR(30) NOT NULL
        CHECK (source_type IN (
            'OPEN_SOURCE',
            'OUR_SERVICE',
            'SIMULATOR'
        )),

    source_url TEXT NOT NULL,

    measured_at TIMESTAMP WITH TIME ZONE NOT NULL,

    raw_json JSONB,
    comment TEXT,

    CONSTRAINT fk_test_model
        FOREIGN KEY (model_id) REFERENCES models(id)
        ON DELETE RESTRICT,

    CONSTRAINT fk_test_gpu
        FOREIGN KEY (gpu_id) REFERENCES gpus(id)
        ON DELETE RESTRICT,

    CONSTRAINT fk_test_platform
        FOREIGN KEY (platform_id) REFERENCES server_platforms(id)
        ON DELETE RESTRICT
);

CREATE INDEX idx_benchmark_tests_model
    ON benchmark_tests(model_id);

CREATE INDEX idx_benchmark_tests_gpu
    ON benchmark_tests(gpu_id);

CREATE INDEX idx_benchmark_tests_source_type
    ON benchmark_tests(source_type);

CREATE INDEX idx_benchmark_tests_runtime
    ON benchmark_tests(runtime);

CREATE INDEX idx_benchmark_tests_measured_at
    ON benchmark_tests(measured_at DESC);


CREATE TABLE configuration_tests (
    configuration_id BIGINT NOT NULL,
    test_id BIGINT NOT NULL,

    PRIMARY KEY (configuration_id, test_id),

    CONSTRAINT fk_configuration_tests_configuration
        FOREIGN KEY (configuration_id)
        REFERENCES gpu_configurations(id)
        ON DELETE CASCADE,

    CONSTRAINT fk_configuration_tests_test
        FOREIGN KEY (test_id)
        REFERENCES benchmark_tests(id)
        ON DELETE RESTRICT
);

CREATE INDEX idx_configuration_tests_test
    ON configuration_tests(test_id);