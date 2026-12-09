-- Видит ли образ движка сам стенд (проверка при SSH-инспекции): образ скачивает стенд, а не сервис
ALTER TABLE stands
    ADD COLUMN image_check_ref TEXT,
    ADD COLUMN image_check_status VARCHAR(20),
    ADD COLUMN image_check_message TEXT,
    ADD COLUMN image_check_at TIMESTAMPTZ;
