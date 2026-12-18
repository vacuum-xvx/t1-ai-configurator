-- Краткие поля для списка расчётов. Раньше список читал и разбирал весь result
-- (до 15 МБ JSON на расчёт) ради трёх значений – страница истории грузилась секундами.
ALTER TABLE calculations
    ADD COLUMN model_name VARCHAR(255),
    ADD COLUMN gpu_name VARCHAR(255),
    ADD COLUMN total_tco_rub NUMERIC(20, 2);

-- Заполняем у сохранённых расчётов: выбранный вариант, если его нет – первый кандидат
UPDATE calculations
SET model_name = catalog_snapshot -> 'model' ->> 'name',
    gpu_name = COALESCE(
        NULLIF(result -> 'selected', 'null'::jsonb),
        result -> 'candidates' -> 0
    ) ->> 'gpuName',
    total_tco_rub = (COALESCE(
        NULLIF(result -> 'selected', 'null'::jsonb),
        result -> 'candidates' -> 0
    ) ->> 'totalTcoRub')::numeric;
