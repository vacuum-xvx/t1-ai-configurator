-- Почему стенд не удалось вернуть в работу после сбоя: показываем на карточке
ALTER TABLE stands
    ADD COLUMN cleanup_error TEXT;
