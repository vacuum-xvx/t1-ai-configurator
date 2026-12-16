-- Копия модели может работать на нескольких серверах (TP внутри сервера, PP между ними).
-- Сеть между серверами добавляет задержку к TTFT и TPOT: её скорость и задержка в одну сторону –
-- в текущую версию настроек, чтобы их можно было поменять на странице настроек.
INSERT INTO setting_values (settings_version_id, setting_key, value, unit, source, comment)
SELECT v.id, s.setting_key, s.value, s.unit, 'по умолчанию', s.comment
FROM (SELECT id FROM settings_versions ORDER BY version_number DESC LIMIT 1) v
CROSS JOIN (VALUES
    ('cluster_network_gbps', 100.0, 'Гбит/с', 'Скорость сети между серверами одной копии модели'),
    ('cluster_network_latency_us', 10.0, 'мкс', 'Задержка сети между серверами в одну сторону')
) AS s(setting_key, value, unit, comment)
ON CONFLICT (settings_version_id, setting_key) DO NOTHING;
