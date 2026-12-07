-- Расширение модели стендов, очереди заявок, задач воркера и телеметрии бенчмарков

-- 1. Таблица stands: разделение онбординга и способов исполнения (Agent / SSH / HTTP API)
ALTER TABLE stands
    ALTER COLUMN token_hash DROP NOT NULL,
    ALTER COLUMN token_prefix DROP NOT NULL;

ALTER TABLE stands
    ADD COLUMN onboarding_mode VARCHAR(30) NOT NULL DEFAULT 'MANUAL'
        CHECK (onboarding_mode IN ('SSH_HOST', 'SSH_CONTAINER', 'INFERENCE_API', 'MANUAL')),
    ADD COLUMN verification_level VARCHAR(30) NOT NULL DEFAULT 'VERIFIED_GPU'
        CHECK (verification_level IN ('VERIFIED_GPU', 'UNVERIFIED_API', 'SIMULATOR')),
    ADD COLUMN agent_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    ADD COLUMN ssh_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN ssh_host VARCHAR(255),
    ADD COLUMN ssh_port INTEGER NOT NULL DEFAULT 22 CHECK (ssh_port BETWEEN 1 AND 65535),
    ADD COLUMN ssh_user VARCHAR(128),
    ADD COLUMN ssh_auth_type VARCHAR(20)
        CHECK (ssh_auth_type IS NULL OR ssh_auth_type IN ('KEY', 'PASSWORD')),
    ADD COLUMN ssh_secret_enc TEXT,
    ADD COLUMN ssh_known_host_key TEXT,
    ADD COLUMN ssh_host_fingerprint VARCHAR(255),
    ADD COLUMN ssh_is_container BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN ssh_has_docker BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN ssh_auto_manage BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN ssh_install_agent BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN ssh_work_dir VARCHAR(500),
    ADD COLUMN ssh_hf_cache_dir VARCHAR(500),
    ADD COLUMN ssh_engine_container VARCHAR(255),
    ADD COLUMN ssh_engine_port INTEGER NOT NULL DEFAULT 8000 CHECK (ssh_engine_port BETWEEN 1 AND 65535),
    ADD COLUMN ssh_status VARCHAR(20) NOT NULL DEFAULT 'UNCONFIGURED'
        CHECK (ssh_status IN ('UNCONFIGURED', 'CHECKING', 'READY', 'ERROR')),
    ADD COLUMN ssh_checked_at TIMESTAMP WITH TIME ZONE,
    ADD COLUMN ssh_last_error TEXT,
    ADD COLUMN api_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN api_url VARCHAR(1000),
    ADD COLUMN api_key_enc TEXT,
    ADD COLUMN api_via_ssh_tunnel BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN api_remote_port INTEGER NOT NULL DEFAULT 8000 CHECK (api_remote_port BETWEEN 1 AND 65535),
    ADD COLUMN api_discovered_models JSONB,
    ADD COLUMN api_status VARCHAR(20) NOT NULL DEFAULT 'UNCONFIGURED'
        CHECK (api_status IN ('UNCONFIGURED', 'CHECKING', 'READY', 'ERROR')),
    ADD COLUMN api_checked_at TIMESTAMP WITH TIME ZONE,
    ADD COLUMN api_last_error TEXT,
    ADD COLUMN cleanup_required BOOLEAN NOT NULL DEFAULT FALSE;

UPDATE stands
SET verification_level = 'SIMULATOR'
WHERE is_simulator = TRUE;

-- 2. Таблица stand_tasks: асинхронные задачи для Benchmark Worker (инспекция SSH, настройка, проверка туннеля, очистка)
CREATE TABLE stand_tasks (
    id BIGSERIAL PRIMARY KEY,
    stand_id BIGINT NOT NULL REFERENCES stands(id) ON DELETE CASCADE,
    task_type VARCHAR(30) NOT NULL
        CHECK (task_type IN ('INSPECT_SSH', 'PROVISION_SSH', 'CHECK_TUNNEL_API', 'CLEANUP_BENCH')),
    status VARCHAR(20) NOT NULL DEFAULT 'PENDING'
        CHECK (status IN ('PENDING', 'RUNNING', 'DONE', 'FAILED')),
    worker_id VARCHAR(128),
    payload_json JSONB,
    result_json JSONB,
    logs_text TEXT,
    error TEXT,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    started_at TIMESTAMP WITH TIME ZONE,
    finished_at TIMESTAMP WITH TIME ZONE
);

CREATE INDEX idx_stand_tasks_pending
    ON stand_tasks(status, created_at, id);

CREATE INDEX idx_stand_tasks_stand
    ON stand_tasks(stand_id, created_at DESC);

-- 3. Таблица stand_jobs: планировщик, статусы ASSIGNED/CANCELLING, снимок параметров и ограничение 1 активный тест на стенд
DO $$
DECLARE
    constraint_name TEXT;
BEGIN
    SELECT c.conname INTO constraint_name
    FROM pg_constraint c
    JOIN pg_class t ON c.conrelid = t.oid
    WHERE t.relname = 'stand_jobs'
      AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) LIKE '%QUEUED%'
      AND pg_get_constraintdef(c.oid) LIKE '%RUNNING%';

    IF constraint_name IS NOT NULL THEN
        EXECUTE format('ALTER TABLE stand_jobs DROP CONSTRAINT %I', constraint_name);
    END IF;
END $$;

ALTER TABLE stand_jobs
    ADD CONSTRAINT stand_jobs_status_check
        CHECK (status IN ('QUEUED', 'ASSIGNED', 'RUNNING', 'CANCELLING', 'DONE', 'FAILED', 'CANCELLED'));

ALTER TABLE stand_jobs
    ADD COLUMN assigned_executor VARCHAR(20)
        CHECK (assigned_executor IS NULL OR assigned_executor IN ('AGENT', 'SSH', 'HTTP_API')),
    ADD COLUMN assigned_at TIMESTAMP WITH TIME ZONE,
    ADD COLUMN worker_id VARCHAR(128),
    ADD COLUMN worker_heartbeat_at TIMESTAMP WITH TIME ZONE,
    ADD COLUMN cancel_requested_at TIMESTAMP WITH TIME ZONE,
    ADD COLUMN progress_stage VARCHAR(120),
    ADD COLUMN progress_pct INTEGER CHECK (progress_pct IS NULL OR (progress_pct >= 0 AND progress_pct <= 100)),
    ADD COLUMN routing_reason TEXT,
    ADD COLUMN snapshot_json JSONB,
    ADD COLUMN network_rtt_ms DOUBLE PRECISION;

CREATE INDEX idx_stand_jobs_assigned_executor
    ON stand_jobs(status, assigned_executor, assigned_at, id);

CREATE UNIQUE INDEX uq_stand_jobs_one_active_per_stand
    ON stand_jobs(stand_id)
    WHERE stand_id IS NOT NULL AND status IN ('ASSIGNED', 'RUNNING', 'CANCELLING');

-- 4. Таблица benchmark_tests: источник UNVERIFIED_API и опциональные метрики качества/телеметрии
DO $$
DECLARE
    constraint_name TEXT;
BEGIN
    SELECT c.conname INTO constraint_name
    FROM pg_constraint c
    JOIN pg_class t ON c.conrelid = t.oid
    WHERE t.relname = 'benchmark_tests'
      AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) LIKE '%OPEN_SOURCE%'
      AND pg_get_constraintdef(c.oid) LIKE '%SIMULATOR%';

    IF constraint_name IS NOT NULL THEN
        EXECUTE format('ALTER TABLE benchmark_tests DROP CONSTRAINT %I', constraint_name);
    END IF;
END $$;

ALTER TABLE benchmark_tests
    ADD CONSTRAINT benchmark_tests_source_type_check
        CHECK (source_type IN ('OPEN_SOURCE', 'OUR_SERVICE', 'UNVERIFIED_API', 'SIMULATOR'));

ALTER TABLE benchmark_tests
    ADD COLUMN itl_p50_ms DOUBLE PRECISION CHECK (itl_p50_ms IS NULL OR itl_p50_ms > 0),
    ADD COLUMN itl_p90_ms DOUBLE PRECISION CHECK (itl_p90_ms IS NULL OR itl_p90_ms > 0),
    ADD COLUMN e2e_p50_ms DOUBLE PRECISION CHECK (e2e_p50_ms IS NULL OR e2e_p50_ms > 0),
    ADD COLUMN e2e_p90_ms DOUBLE PRECISION CHECK (e2e_p90_ms IS NULL OR e2e_p90_ms > 0),
    ADD COLUMN success_rate DOUBLE PRECISION CHECK (success_rate IS NULL OR (success_rate >= 0 AND success_rate <= 100)),
    ADD COLUMN network_rtt_ms DOUBLE PRECISION CHECK (network_rtt_ms IS NULL OR network_rtt_ms >= 0),
    ADD COLUMN gpu_utilization_pct DOUBLE PRECISION CHECK (gpu_utilization_pct IS NULL OR (gpu_utilization_pct >= 0 AND gpu_utilization_pct <= 100)),
    ADD COLUMN gpu_power_watts DOUBLE PRECISION CHECK (gpu_power_watts IS NULL OR gpu_power_watts > 0),
    ADD COLUMN execution_mode VARCHAR(20);
