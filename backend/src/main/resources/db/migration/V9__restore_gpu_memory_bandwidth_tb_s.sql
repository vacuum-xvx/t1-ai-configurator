-- Возвращаем единицу пропускной способности GPU к ТБ/с.
-- V6 умножал исходные значения из ТБ/с на 1000 и переименовывал колонку в *_gb_s.
-- После V6 CSV мог импортироваться напрямую со значениями в ТБ/с, поэтому
-- в существующей БД могут одновременно встречаться оба масштаба:
-- значения >= 100 считаем старыми значениями в ГБ/с, меньшие значения
-- оставляем как уже импортированные значения в ТБ/с.

ALTER TABLE gpus
    RENAME COLUMN memory_bandwidth_gb_s TO memory_bandwidth_tb_s;

UPDATE gpus
SET memory_bandwidth_tb_s = CASE
    WHEN memory_bandwidth_tb_s >= 100
        THEN memory_bandwidth_tb_s / 1000.0
    ELSE memory_bandwidth_tb_s
END
WHERE memory_bandwidth_tb_s IS NOT NULL;