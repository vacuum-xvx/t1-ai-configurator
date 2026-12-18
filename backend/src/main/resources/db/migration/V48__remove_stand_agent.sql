-- Агента на стендах больше нет: тесты гоняет воркер сервиса по адресу движка или по SSH.

-- Незавершённые заявки агента закрываем, у завершённых просто забываем исполнителя
UPDATE stand_jobs
SET status = 'FAILED',
    error = 'Агент стенда больше не поддерживается – отправьте тест заново',
    progress_stage = 'Ошибка',
    finished_at = NOW()
WHERE assigned_executor = 'AGENT'
  AND status IN ('ASSIGNED', 'RUNNING', 'CANCELLING');

UPDATE stand_jobs SET assigned_executor = NULL WHERE assigned_executor = 'AGENT';

ALTER TABLE stand_jobs DROP CONSTRAINT IF EXISTS stand_jobs_assigned_executor_check;
ALTER TABLE stand_jobs ADD CONSTRAINT stand_jobs_assigned_executor_check
    CHECK (assigned_executor IS NULL OR assigned_executor IN ('SSH', 'HTTP_API'));

-- Образ самого агента в каталоге образов больше не нужен
UPDATE stands SET engine_image_id = NULL
WHERE engine_image_id IN (SELECT id FROM stand_engine_images WHERE kind = 'AGENT');
DELETE FROM stand_engine_images WHERE kind = 'AGENT';

ALTER TABLE stand_engine_images DROP CONSTRAINT IF EXISTS stand_engine_images_kind_check;
ALTER TABLE stand_engine_images ADD CONSTRAINT stand_engine_images_kind_check
    CHECK (kind IN ('GPU', 'SIMULATOR'));

-- Поля стенда, которые заполнял только агент
ALTER TABLE stands
    DROP COLUMN agent_enabled,
    DROP COLUMN agent_version,
    DROP COLUMN token_hash,
    DROP COLUMN token_prefix,
    DROP COLUMN last_seen_at,
    DROP COLUMN ssh_install_agent;
