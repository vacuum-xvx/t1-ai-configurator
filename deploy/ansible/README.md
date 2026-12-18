# Ansible: настройка ВМ

Одна команда настраивает ВМ `it-camp-5`. Повторный запуск ничего не меняет (`changed=0`).

| Что | Подробности |
|---|---|
| PostgreSQL 18 | базы `configurator` (prod) и `configurator_dev` (dev), у каждой свой пользователь; подключиться можно только из подов k3s (`10.42.0.0/16`) и только к своей базе |
| Бэкапы | каждую ночь в 03:00 (МСК) `pg_dump` каждой базы, хранится 7 дней |
| k3s и Helm | кластер на одной ВМ, Ingress - Traefik из k3s |
| cert-manager | наш корневой CA (`root-ca`, 10 лет) и ClusterIssuer `ca`, которым подписываются сертификаты сайтов |
| Мониторинг | Prometheus, Grafana (`https://grafana.it-camp-5`), Loki и Alloy (логи подов), экспортер PostgreSQL |
| Алерты | Alertmanager шлёт на почту алерты приложения, памяти и диска ВМ и критичные алерты k3s |
| GitLab Runner | docker-executor, собирает образы и деплоит |

Приложение ставится Helm-чартом - [deploy/helm](../helm/README.md).

## Что нужно на ноутбуке
- включённый VPN Т1;
- `ansible` и `sshpass` (`sudo apt install ansible sshpass`);
- ключ ВМ в `~/.ssh/known_hosts`: один раз `ssh team_user@10.10.144.105`, перед `yes` сверить отпечаток
  с выводом `ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub` на ВМ;
- пароль от `secrets.yml` - у DevOps.

## Запуск
```bash
cd deploy/ansible
ansible-playbook site.yml --ask-pass --ask-vault-pass
```

Обновить только мониторинг (Prometheus, Grafana, Loki, Alloy, экспортер и его доступ к PostgreSQL):
```bash
ansible-playbook site.yml --ask-pass --ask-vault-pass --tags monitoring
```

## Секреты мониторинга

Плейбук их не создаёт - один раз на ВМ, до первого запуска с мониторингом:
```bash
sudo k3s kubectl create namespace monitoring

read -rs GRAFANAPASS   # пароль администратора Grafana
sudo k3s kubectl -n monitoring create secret generic grafana-admin \
  --from-literal=admin-user=admin --from-literal=admin-password="$GRAFANAPASS"

read -rs EXPORTERPASS  # postgres_exporter_password из secrets.yml
sudo k3s kubectl -n monitoring create secret generic postgres-exporter-db --from-literal=password="$EXPORTERPASS"

read -rs SMTPPASS      # пароль приложения ящика для алертов (Яндекс ID → Безопасность → Пароли приложений)
sudo k3s kubectl -n monitoring create secret generic alertmanager-smtp --from-literal=password="$SMTPPASS"

unset GRAFANAPASS EXPORTERPASS SMTPPASS
```

Без секрета `alertmanager-smtp` под Alertmanager не стартует.

## Алерты на почту

Письма уходят с ящика `alert_email_from` на адреса из `alert_email_to` (оба - в `site.yml`) через `smtp.yandex.ru:587`.
На почту попадают:
- алерты приложения из чарта ([deploy/helm](../helm/README.md)) - с меткой `service: configurator`;
- нехватка памяти или места на диске ВМ - правила `configurator-vm` в `site.yml`;
- критичные алерты из стандартных правил стека.

Остальное видно только в Grafana (Alerting), чтобы почту не засыпало.

Перед первым запуском проверить, что ВМ выпускает SMTP наружу:
```bash
nc -vz smtp.yandex.ru 587
```

Проверить отправку - тестовый алерт, письмо придёт примерно через минуту:
```bash
AM=$(sudo k3s kubectl -n monitoring get pod -l app.kubernetes.io/name=alertmanager -o name)
sudo k3s kubectl -n monitoring exec "$AM" -- amtool alert add TestAlert service=configurator severity=warning \
  --alertmanager.url=http://localhost:9093
```

## Файлы
- `ansible.cfg` - как подключаться;
- `inventory.yml` - куда: группа `virtual_machine`, ВМ `it-camp-5`;
- `secrets.yml` - зашифрован `ansible-vault`: токен раннера (`runner_token`), пароли баз (`db_password_prod`,
  `db_password_dev`) и экспортера (`postgres_exporter_password`). Изменить: `ansible-vault edit secrets.yml`;
- `site.yml` - что ставим, адреса для алертов (`alert_email_from`, `alert_email_to`);
- `files/loki.yaml`, `files/alloy.yaml` - чарты Loki и Alloy.

## Восстановление базы из бэкапа

Файлы - `/var/backups/postgresql/<база>-<день недели>.dump`, через неделю перезаписываются. На ВМ:
```bash
sudo -u postgres pg_restore --clean -d configurator /var/backups/postgresql/configurator-Thu.dump
```

Фаервол ВМ (ufw) выключен и не трогаем. Если его включат, k3s нужны правила для 80/443 и сетей подов.
