-- Сколько раз заявку уже запускали: при потере связи со стендом она возвращается в очередь,
-- но не бесконечно
ALTER TABLE stand_jobs
    ADD COLUMN attempts INTEGER NOT NULL DEFAULT 0;
