CREATE TABLE IF NOT EXISTS gpus (
    id BIGSERIAL PRIMARY KEY,
    name VARCHAR(255) NOT NULL UNIQUE,
    vram_gb INT NOT NULL CHECK (vram_gb > 0),
    memory_bandwidth_tb_s DOUBLE PRECISION NOT NULL CHECK (memory_bandwidth_tb_s > 0),
    tflops_fp16 DOUBLE PRECISION NOT NULL CHECK (tflops_fp16 > 0),
    tflops_fp8 DOUBLE PRECISION CHECK (tflops_fp8 IS NULL OR tflops_fp8 > 0),
    tflops_fp4 DOUBLE PRECISION CHECK (tflops_fp4 IS NULL OR tflops_fp4 > 0),
    power_w INT NOT NULL CHECK (power_w > 0),
    form_factor VARCHAR(50) NOT NULL,
    price_rub DECIMAL(15, 2) NOT NULL CHECK (price_rub > 0),
    supported_precisions VARCHAR(100) NOT NULL,
    source TEXT NOT NULL,
    source_date DATE NOT NULL,
    price_source TEXT NOT NULL,
    price_date DATE NOT NULL
);

CREATE TABLE IF NOT EXISTS models (
    id BIGSERIAL PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    developer VARCHAR(255) NOT NULL,
    params_mrd DOUBLE PRECISION NOT NULL CHECK (params_mrd > 0),
    max_context_tokens INT NOT NULL CHECK (max_context_tokens > 0),
    modality VARCHAR(100) NOT NULL,
    precisions VARCHAR(100) NOT NULL,
    layers_count INT CHECK (layers_count IS NULL OR layers_count > 0),
    attention_heads INT CHECK (attention_heads IS NULL OR attention_heads > 0),
    kv_heads INT CHECK (kv_heads IS NULL OR kv_heads > 0),
    head_size INT CHECK (head_size IS NULL OR head_size > 0),
    source TEXT NOT NULL,
    source_date DATE NOT NULL
);

CREATE TABLE IF NOT EXISTS gpu_configurations (
    id BIGSERIAL PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    load_type VARCHAR(100) NOT NULL,
    gpu VARCHAR(255) NOT NULL,
    cards_per_server INT NOT NULL CHECK (cards_per_server > 0),
    servers INT NOT NULL CHECK (servers > 0),
    rack_limit_kw DOUBLE PRECISION NOT NULL CHECK (rack_limit_kw BETWEEN 8 AND 20),
    source TEXT NOT NULL,
    source_date DATE NOT NULL, 
    CONSTRAINT fk_gpu_configuration_gpu
        FOREIGN KEY (gpu)
        REFERENCES gpus(name)
        ON UPDATE CASCADE
        ON DELETE RESTRICT
);

CREATE TABLE settings (
    setting_key VARCHAR(100) PRIMARY KEY,
    setting_value DECIMAL(10, 4) NOT NULL,
    description VARCHAR(500)
);