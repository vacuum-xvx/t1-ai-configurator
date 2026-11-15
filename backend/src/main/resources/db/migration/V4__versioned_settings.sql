CREATE TABLE settings_versions (
    id BIGSERIAL PRIMARY KEY,
    version_number INTEGER NOT NULL UNIQUE CHECK (version_number > 0),
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    author VARCHAR(255) NOT NULL,
    comment TEXT
);

CREATE TABLE setting_values (
    id BIGSERIAL PRIMARY KEY,
    settings_version_id BIGINT NOT NULL REFERENCES settings_versions(id),
    setting_key VARCHAR(100) NOT NULL,
    value DECIMAL(19, 6) NOT NULL,
    unit VARCHAR(50) NOT NULL,
    source TEXT,
    source_date DATE,
    comment TEXT,
    CONSTRAINT uq_setting_version_key UNIQUE (settings_version_id, setting_key)
);

CREATE TABLE cost_items (
    id BIGSERIAL PRIMARY KEY,
    settings_version_id BIGINT NOT NULL REFERENCES settings_versions(id),
    name VARCHAR(255) NOT NULL,
    calculation_type VARCHAR(50) NOT NULL
        CHECK (
            calculation_type IN (
                'FIXED_PER_YEAR',
                'PER_SERVER_PER_YEAR',
                'PER_RACK_PER_YEAR',
                'CAPEX_PERCENT_PER_YEAR'
            )
        ),

    value DECIMAL(19, 6) NOT NULL CHECK (value >= 0),
    enabled BOOLEAN NOT NULL,
    CONSTRAINT uq_cost_item_version_name UNIQUE (settings_version_id, name)
);

CREATE INDEX idx_setting_values_version ON setting_values(settings_version_id);

CREATE INDEX idx_cost_items_version ON cost_items(settings_version_id);

INSERT INTO settings_versions (
    version_number,
    created_at,
    author,
    comment
)
VALUES (
    1,
    CURRENT_TIMESTAMP,
    'system',
    'Начальная версия настроек'
);

INSERT INTO setting_values (
    settings_version_id,
    setting_key,
    value,
    unit,
    source,
    source_date,
    comment
)
SELECT
    1,
    data.setting_key,
    data.value,
    data.unit,
    data.source,
    data.source_date,
    data.comment
FROM (
    VALUES
    (
        'card_memory_share',
        0.9,
        'доля',
        NULL::TEXT,
        NULL::DATE,
        'Доля видеопамяти, доступная для размещения модели'
    ),
    (
        'activation_runtime_reserve',
        1.2,
        'коэффициент',
        NULL::TEXT,
        NULL::DATE,
        'Запас на активации и рантайм'
    ),
    (
        'rps_reserve',
        20,
        '%',
        NULL::TEXT,
        NULL::DATE,
        'Резерв по RPS'
    ),
    (
        'n_plus_one',
        0,
        'boolean',
        NULL::TEXT,
        NULL::DATE,
        'Режим N+1 выключен'
    ),
    (
        'rack_power_limit_kw',
        8,
        'кВт',
        NULL::TEXT,
        NULL::DATE,
        'Допустимый диапазон: 8–20 кВт'
    ),
    (
        'pue',
        1.56,
        'коэффициент',
        NULL::TEXT,
        NULL::DATE,
        'Power Usage Effectiveness'
    ),
    (
        'warranty_rate',
        0.1,
        'коэффициент',
        NULL::TEXT,
        NULL::DATE,
        'Коэффициент затрат на гарантию'
    ),
    (
        'horizon_years',
        5,
        'лет',
        NULL::TEXT,
        NULL::DATE,
        'Горизонт расчёта TCO'
    ),
    (
        'ttft_k',
        1.0,
        'коэффициент',
        NULL::TEXT,
        NULL::DATE,
        'Коэффициент корректировки TTFT по умолчанию'
    ),
    (
        'tpot_k',
        1.0,
        'коэффициент',
        NULL::TEXT,
        NULL::DATE,
        'Коэффициент корректировки TPOT по умолчанию'
    ),
    (
        'electricity_tariff',
        9.14,
        'руб/кВт·ч',
        NULL::TEXT,
        NULL::DATE,
        'Временно, заменит Лиза по А2.5'
    )
) AS data(
    setting_key,
    value,
    unit,
    source,
    source_date,
    comment
);

INSERT INTO cost_items (
    settings_version_id,
    name,
    calculation_type,
    value,
    enabled
)
VALUES (
    1,
    'Аренда стойки',
    'PER_RACK_PER_YEAR',
    0,
    FALSE
);

UPDATE settings
SET setting_value = 0.9,
    description = 'Доля памяти карты под модель'
WHERE setting_key = 'card_memory_share';

CREATE OR REPLACE FUNCTION prevent_settings_history_change()
RETURNS TRIGGER AS $$
BEGIN
    RAISE EXCEPTION
        'Исторические версии настроек нельзя изменять или удалять';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_settings_versions_immutable
BEFORE UPDATE OR DELETE ON settings_versions
FOR EACH ROW
EXECUTE FUNCTION prevent_settings_history_change();

CREATE TRIGGER trg_setting_values_immutable
BEFORE UPDATE OR DELETE ON setting_values
FOR EACH ROW
EXECUTE FUNCTION prevent_settings_history_change();

CREATE TRIGGER trg_cost_items_immutable
BEFORE UPDATE OR DELETE ON cost_items
FOR EACH ROW
EXECUTE FUNCTION prevent_settings_history_change();