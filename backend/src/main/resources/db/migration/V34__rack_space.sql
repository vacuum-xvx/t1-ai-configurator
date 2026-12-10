-- Стойка ограничена не только питанием, но и местом: высота сервера в юнитах.
-- Не заполнена – расчёт оценивает её по числу слотов и форм-фактору GPU.
ALTER TABLE server_platforms
    ADD COLUMN height_u INTEGER CHECK (height_u BETWEEN 1 AND 20);

-- Высота стойки и место под коммутатор, патч-панель и PDU – в текущую версию настроек,
-- чтобы они появились на странице настроек и сохранялись в следующих версиях
INSERT INTO setting_values (settings_version_id, setting_key, value, unit, source, comment)
SELECT v.id, s.setting_key, s.value, 'U', 'по умолчанию', s.comment
FROM (SELECT id FROM settings_versions ORDER BY version_number DESC LIMIT 1) v
CROSS JOIN (VALUES
    ('rack_units', 42.0, 'Высота стойки: стандартная 42U'),
    ('rack_reserved_units', 2.0, 'Место в стойке под коммутатор, патч-панель и PDU')
) AS s(setting_key, value, comment)
ON CONFLICT (settings_version_id, setting_key) DO NOTHING;
