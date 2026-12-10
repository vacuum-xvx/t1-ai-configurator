-- Диск стенда: свободное место там, куда качаются веса, и уже скачанные модели (JSON от воркера)
ALTER TABLE stands
    ADD COLUMN storage_json TEXT,
    ADD COLUMN storage_checked_at TIMESTAMPTZ;

-- Новый тип задачи воркеру: удалить скачанную модель со стенда
DO $$
DECLARE
    constraint_name TEXT;
BEGIN
    SELECT conname INTO constraint_name
    FROM pg_constraint
    WHERE conrelid = 'stand_tasks'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%task_type%';
    IF constraint_name IS NOT NULL THEN
        EXECUTE format('ALTER TABLE stand_tasks DROP CONSTRAINT %I', constraint_name);
    END IF;
END $$;

ALTER TABLE stand_tasks
    ADD CONSTRAINT stand_tasks_task_type_check
        CHECK (task_type IN ('INSPECT_SSH', 'PROVISION_SSH', 'CHECK_TUNNEL_API', 'CLEANUP_BENCH', 'CHECK_IMAGE',
                             'DELETE_MODEL'));
