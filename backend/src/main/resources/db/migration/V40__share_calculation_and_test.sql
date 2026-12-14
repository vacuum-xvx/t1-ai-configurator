-- Публичные ссылки на результат расчёта и на бенчмарк (ТЗ 4.3) – как у сравнения:
-- случайный токен, открывается без входа только на чтение; NULL – доступа по ссылке нет.
ALTER TABLE calculations
    ADD COLUMN share_token VARCHAR(64) UNIQUE;

ALTER TABLE benchmark_tests
    ADD COLUMN share_token VARCHAR(64) UNIQUE;
