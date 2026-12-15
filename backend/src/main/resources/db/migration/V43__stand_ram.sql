-- ОЗУ SSH-стенда из проверки (/proc/meminfo): сколько всего и сколько свободно –
-- для выгрузки весов в ОЗУ (сколько можно вынести) и проверки перед таким тестом.
ALTER TABLE stands ADD COLUMN ssh_ram_total_gb double precision;
ALTER TABLE stands ADD COLUMN ssh_ram_available_gb double precision;
