-- Карта стенда занята чужой задачей: до этого времени заявки на стенд не идут
ALTER TABLE stands
    ADD COLUMN gpu_busy_until TIMESTAMPTZ,
    ADD COLUMN gpu_busy_reason TEXT;
