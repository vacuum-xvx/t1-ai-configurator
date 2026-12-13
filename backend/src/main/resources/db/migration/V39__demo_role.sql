-- Роль DEMO: для жюри и показа заказчику – расчёты, каталог на чтение, сравнения и КП,
-- без стендов, настроек, пользователей и правки каталога.
ALTER TABLE app_users DROP CONSTRAINT chk_app_users_role;
ALTER TABLE app_users ADD CONSTRAINT chk_app_users_role CHECK (role IN ('USER', 'ADMIN', 'DEMO'));
