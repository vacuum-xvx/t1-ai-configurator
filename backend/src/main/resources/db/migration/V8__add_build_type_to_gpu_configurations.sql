ALTER TABLE gpu_configurations
    ADD COLUMN configuration_type VARCHAR(20) NOT NULL DEFAULT 'PRESET',

    ADD COLUMN model_id BIGINT,

    ADD COLUMN tp INTEGER,

    ADD COLUMN weights_precision VARCHAR(20),

    ADD COLUMN kv_precision VARCHAR(20);


ALTER TABLE gpu_configurations
    ADD CONSTRAINT fk_gpu_configuration_model
        FOREIGN KEY (model_id)
        REFERENCES models(id)
        ON DELETE RESTRICT;


ALTER TABLE gpu_configurations
    ADD CONSTRAINT chk_gpu_configuration_type
        CHECK (configuration_type IN ('PRESET', 'BUILD'));


ALTER TABLE gpu_configurations
    ADD CONSTRAINT chk_gpu_configuration_tp
        CHECK (tp IS NULL OR tp > 0);

ALTER TABLE gpu_configurations
    ADD CONSTRAINT chk_build_required_fields
        CHECK (
            configuration_type = 'PRESET'
            OR (
                model_id IS NOT NULL
                AND platform_id IS NOT NULL
                AND tp IS NOT NULL
                AND weights_precision IS NOT NULL
                AND kv_precision IS NOT NULL
            )
        );


CREATE INDEX idx_gpu_configurations_type
    ON gpu_configurations(configuration_type);

CREATE INDEX idx_gpu_configurations_model
    ON gpu_configurations(model_id);