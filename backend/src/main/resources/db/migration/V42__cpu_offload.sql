-- Выгрузка части весов в ОЗУ (vLLM --cpu-offload-gb, ГБ на одну карту) – только для ручного теста
-- на SSH-стенде. Такие замеры не идут в калибровку и расчёт: подбор считает модель целиком в VRAM.
ALTER TABLE stand_jobs ADD COLUMN cpu_offload_gb double precision;
ALTER TABLE benchmark_tests ADD COLUMN cpu_offload_gb double precision;
