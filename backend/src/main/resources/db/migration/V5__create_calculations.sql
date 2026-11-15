CREATE TABLE calculations (
    id BIGSERIAL PRIMARY KEY,

    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,

    author VARCHAR(255) NOT NULL,

    scenario VARCHAR(50) NOT NULL
        CHECK (scenario IN ('NEW_SELECTION', 'OWN_EQUIPMENT')),

    input_data JSONB NOT NULL,

    catalog_snapshot JSONB NOT NULL,

    settings_version_id BIGINT NOT NULL,

    application_version VARCHAR(50) NOT NULL,

    result JSONB NOT NULL,

    CONSTRAINT fk_calculations_settings_version
        FOREIGN KEY (settings_version_id)
        REFERENCES settings_versions(id)
        ON DELETE RESTRICT
);

CREATE INDEX idx_calculations_created_at
    ON calculations(created_at DESC);

CREATE INDEX idx_calculations_settings_version
    ON calculations(settings_version_id);