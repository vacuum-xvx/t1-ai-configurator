-- Сервер заказчика может прийти уже с картами: GPU, сколько их в сервере и сколько таких серверов.
-- Если GPU указан, к платформе автоматически ведётся сборка (пресет) в «Сборках»:
-- её выбирают в «Своём оборудовании», чтобы посмотреть, что можно сделать на имеющемся железе.
ALTER TABLE server_platforms
    ADD COLUMN gpu_id       BIGINT REFERENCES gpus(id) ON DELETE SET NULL,
    ADD COLUMN gpu_count    INTEGER CHECK (gpu_count BETWEEN 1 AND 8),
    ADD COLUMN server_count INTEGER CHECK (server_count > 0);

ALTER TABLE gpu_configurations
    ADD COLUMN from_platform_id BIGINT UNIQUE REFERENCES server_platforms(id) ON DELETE CASCADE;
