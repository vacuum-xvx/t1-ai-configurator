-- Черновик стенда: мастер настройки не завершён, заявки на стенд не идут
ALTER TABLE stands
    ADD COLUMN draft BOOLEAN NOT NULL DEFAULT FALSE;
