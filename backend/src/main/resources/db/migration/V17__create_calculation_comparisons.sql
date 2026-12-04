CREATE TABLE calculation_comparisons (
    id BIGSERIAL PRIMARY KEY,
    name VARCHAR(200) NOT NULL,
    author VARCHAR(255) NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    snapshot JSONB NOT NULL
);

CREATE INDEX idx_calculation_comparisons_created_at ON calculation_comparisons(created_at DESC);