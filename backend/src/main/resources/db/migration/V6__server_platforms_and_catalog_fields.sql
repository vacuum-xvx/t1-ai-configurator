-- Серверные платформы
CREATE TABLE server_platforms (
    id BIGSERIAL PRIMARY KEY,
    name VARCHAR(255) NOT NULL UNIQUE,
    manufacturer VARCHAR(255) NOT NULL,
    gpu_slots INT NOT NULL CHECK (gpu_slots BETWEEN 1 AND 8),
    gpu_form_factor VARCHAR(20) NOT NULL
        CHECK (gpu_form_factor IN ('SXM', 'PCIe', 'OAM')),
    nvlink BOOLEAN NOT NULL,
    cpu_count INT NOT NULL CHECK (cpu_count BETWEEN 1 AND 2),
    cpu_tdp_w INT NOT NULL CHECK (cpu_tdp_w > 0),
    other_power_w INT NOT NULL CHECK (other_power_w > 0),
    price_without_gpu_rub NUMERIC(15, 2) NOT NULL
        CHECK (price_without_gpu_rub > 0),
    source TEXT NOT NULL,
    source_date DATE NOT NULL,
    comment TEXT
);

-- Дополнительные сведения о моделях
ALTER TABLE models
    ADD COLUMN active_params_mrd DOUBLE PRECISION,
    ADD COLUMN hf_id VARCHAR(255);

ALTER TABLE models
    ADD CONSTRAINT chk_models_active_params
    CHECK (
        active_params_mrd IS NULL
        OR (
            active_params_mrd > 0
            AND active_params_mrd <= params_mrd
        )
    );

-- Пропускная способность GPU в Б2.3 указывается в ГБ/с.
UPDATE gpus
SET memory_bandwidth_tb_s = memory_bandwidth_tb_s * 1000
WHERE memory_bandwidth_tb_s IS NOT NULL;

ALTER TABLE gpus
    RENAME COLUMN memory_bandwidth_tb_s TO memory_bandwidth_gb_s;

ALTER TABLE gpu_configurations
    ADD COLUMN platform_id BIGINT;

ALTER TABLE gpu_configurations
    ADD CONSTRAINT fk_gpu_configuration_platform
    FOREIGN KEY (platform_id)
    REFERENCES server_platforms(id)
    ON DELETE RESTRICT;