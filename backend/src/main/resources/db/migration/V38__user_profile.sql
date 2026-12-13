-- Профиль пользователя: избранное, свои SSH-ключи, личный токен Hugging Face и автор заявки на стенд.

-- Избранное: что угодно из каталога, расчёты и сравнения. Удалили запись – звёздочка просто пропадёт
-- из списка (сервис отфильтрует), поэтому внешнего ключа на сами записи нет.
CREATE TABLE user_favorites (
    id         BIGSERIAL PRIMARY KEY,
    user_id    BIGINT      NOT NULL REFERENCES app_users (id) ON DELETE CASCADE,
    kind       VARCHAR(20) NOT NULL
        CHECK (kind IN ('model', 'gpu', 'platform', 'config', 'calculation', 'comparison')),
    item_id    BIGINT      NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (user_id, kind, item_id)
);

-- Приватные SSH-ключи для подключения стендов: шифруются тем же ключом, что и секреты стендов,
-- в браузер не отдаются никогда. Мастер стенда передаёт id ключа, сервис сам кладёт его в стенд.
CREATE TABLE user_ssh_keys (
    id              BIGSERIAL PRIMARY KEY,
    user_id         BIGINT       NOT NULL REFERENCES app_users (id) ON DELETE CASCADE,
    name            VARCHAR(100) NOT NULL,
    key_type        VARCHAR(30)  NOT NULL,
    private_key_enc TEXT         NOT NULL,
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
    UNIQUE (user_id, name)
);

-- Личный токен Hugging Face: заявки автора качают закрытые модели с ним, а не с общим токеном.
ALTER TABLE app_users
    ADD COLUMN hf_token_enc        TEXT,
    ADD COLUMN hf_token_updated_at TIMESTAMPTZ;

-- Кто поставил заявку: для «Моих тестов» и личного токена. Старые заявки остаются без автора.
ALTER TABLE stand_jobs
    ADD COLUMN author_id BIGINT REFERENCES app_users (id) ON DELETE SET NULL;

CREATE INDEX idx_stand_jobs_author ON stand_jobs (author_id, created_at DESC);
