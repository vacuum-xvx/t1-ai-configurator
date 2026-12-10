-- Публичная ссылка на сравнение: случайный токен, по которому сравнение открывается без входа.
-- NULL – доступа по ссылке нет (не включали или автор закрыл).
ALTER TABLE calculation_comparisons
    ADD COLUMN share_token VARCHAR(64) UNIQUE;
