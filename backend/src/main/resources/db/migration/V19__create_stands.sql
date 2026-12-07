CREATE TABLE stand_registries (
    id BIGSERIAL PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    domain VARCHAR(255) NOT NULL UNIQUE,
    username VARCHAR(255),
    password TEXT,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

CREATE TABLE stand_engine_images (
    id BIGSERIAL PRIMARY KEY,
    registry_id BIGINT NOT NULL REFERENCES stand_registries(id) ON DELETE RESTRICT,
    name VARCHAR(255) NOT NULL,
    tag VARCHAR(100) NOT NULL DEFAULT 'latest',
    kind VARCHAR(20) NOT NULL CHECK (kind IN ('GPU', 'SIMULATOR', 'AGENT')),
    arch VARCHAR(100),
    summary TEXT,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_stand_engine_images_ref UNIQUE (registry_id, name, tag)
);

CREATE TABLE stands (
    id BIGSERIAL PRIMARY KEY,
    name VARCHAR(255) NOT NULL UNIQUE,
    host VARCHAR(255) NOT NULL,
    gpu_id BIGINT REFERENCES gpus(id) ON DELETE RESTRICT,
    gpu_count INTEGER NOT NULL DEFAULT 1 CHECK (gpu_count >= 0),
    platform_id BIGINT REFERENCES server_platforms(id) ON DELETE RESTRICT,
    hardware_description VARCHAR(255),
    is_simulator BOOLEAN NOT NULL DEFAULT FALSE,
    accepting_jobs BOOLEAN NOT NULL DEFAULT TRUE,
    max_concurrent_jobs INTEGER NOT NULL DEFAULT 1 CHECK (max_concurrent_jobs >= 1),
    supports_all_models BOOLEAN NOT NULL DEFAULT FALSE,
    engine_image_id BIGINT REFERENCES stand_engine_images(id) ON DELETE SET NULL,
    engine_image_ref VARCHAR(500),
    runtime VARCHAR(100),
    runtime_version VARCHAR(100),
    agent_version VARCHAR(100),
    token_hash VARCHAR(64) NOT NULL UNIQUE,
    token_prefix VARCHAR(16) NOT NULL,
    last_seen_at TIMESTAMP WITH TIME ZONE,
    comment TEXT,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_stands_gpu CHECK (is_simulator = TRUE OR (gpu_id IS NOT NULL AND gpu_count >= 1))
);

CREATE TABLE stand_models (
    stand_id BIGINT NOT NULL REFERENCES stands(id) ON DELETE CASCADE,
    model_id BIGINT NOT NULL REFERENCES models(id) ON DELETE CASCADE,
    PRIMARY KEY (stand_id, model_id)
);

ALTER TABLE stand_jobs
    ALTER COLUMN calculation_id DROP NOT NULL;

ALTER TABLE stand_jobs
    ADD COLUMN stand_id BIGINT REFERENCES stands(id) ON DELETE SET NULL,
    ADD COLUMN target_stand_id BIGINT REFERENCES stands(id) ON DELETE SET NULL;

CREATE INDEX idx_stand_jobs_stand_status
    ON stand_jobs(stand_id, status);

CREATE INDEX idx_stand_jobs_target_stand
    ON stand_jobs(target_stand_id);

-- Базовые записи Docker Hub и популярных движков
INSERT INTO stand_registries (name, domain)
VALUES ('Docker Hub', 'docker.io');

INSERT INTO stand_engine_images (registry_id, name, tag, kind, arch, summary)
SELECT r.id, v.name, v.tag, v.kind, v.arch, v.summary
FROM stand_registries r
JOIN (
    VALUES
        ('vllm/vllm-openai', 'latest', 'GPU', 'CUDA 12.x (NVIDIA)', 'Официальный OpenAI-совместимый сервер vLLM'),
        ('lmsysorg/sglang', 'latest', 'GPU', 'CUDA 12.x (NVIDIA)', 'Высокопроизводительный движок SGLang')
) AS v(name, tag, kind, arch, summary) ON TRUE
WHERE r.domain = 'docker.io';
