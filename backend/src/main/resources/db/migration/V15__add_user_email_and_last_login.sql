ALTER TABLE app_users
    ADD COLUMN email VARCHAR(255),
    ADD COLUMN last_login_at TIMESTAMPTZ;

CREATE UNIQUE INDEX uq_app_users_email_lower
    ON app_users (LOWER(email))
    WHERE email IS NOT NULL AND BTRIM(email) <> '';