-- Сборки расчёта дописываются в calculation_candidates в фоне после ответа «Подобрать».
-- candidates_ready = false – ещё пишутся: чтение всех сборок ждёт, пока флаг не станет true.
-- Сколько сборок будет всего, известно сразу – храним, чтобы показать до окончания записи.
ALTER TABLE calculations
    ADD COLUMN candidates_ready BOOLEAN NOT NULL DEFAULT TRUE,
    ADD COLUMN total_candidates INTEGER,
    ADD COLUMN total_rejected INTEGER;
