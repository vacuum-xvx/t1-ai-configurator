-- Черновик стенда можно сохранить до выбора GPU: правило «у реального стенда есть GPU»
-- действует только для завершённых стендов
ALTER TABLE stands DROP CONSTRAINT chk_stands_gpu;
ALTER TABLE stands
    ADD CONSTRAINT chk_stands_gpu
        CHECK (is_simulator = TRUE OR draft = TRUE OR (gpu_id IS NOT NULL AND gpu_count >= 1));
