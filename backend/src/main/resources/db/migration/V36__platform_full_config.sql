-- Полная конфигурация сервера, с которой приходит заказчик: подобрать к ней нужно только GPU.
-- Все поля необязательные: для платформ из прайсов их может не быть.
ALTER TABLE server_platforms
    ADD COLUMN cpu_model    VARCHAR(255),
    ADD COLUMN ram_gb       INTEGER CHECK (ram_gb > 0),
    ADD COLUMN storage      VARCHAR(255),
    ADD COLUMN storage_tb   NUMERIC(10, 2) CHECK (storage_tb > 0),
    ADD COLUMN network      VARCHAR(255),
    ADD COLUMN interconnect VARCHAR(100),
    ADD COLUMN customer     VARCHAR(255);
