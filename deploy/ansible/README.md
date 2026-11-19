# Ansible: настройка ВМ

Одна команда ставит на ВМ стенда PostgreSQL 18, k3s, helm, cert-manager и GitLab Runner.

cert-manager: наш корневой CA (`root-ca`, 10 лет) и ClusterIssuer `ca`, которым подписываются
сертификаты сайтов. Приложение ставится Helm-чартом — [deploy/helm](../helm/README.md).

PostgreSQL: базы `configurator` (prod) и `configurator_dev` (dev), у каждой свой пользователь.
Подключиться можно только из подов k3s (`10.42.0.0/16`) и только к своей базе.

## Что нужно на ноутбуке
- включённый VPN Т1;
- `ansible` и `sshpass` (`sudo apt install ansible sshpass`);
- ключ ВМ в `~/.ssh/known_hosts`: один раз `ssh team_user@10.10.144.105`, перед `yes` сверить отпечаток
  с выводом `ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub` на ВМ;
- пароль от `secrets.yml` — у DevOps.

## Запуск
```bash
cd deploy/ansible
ansible-playbook site.yml --ask-pass --ask-vault-pass
```
Повторный запуск ничего не меняет (`changed=0`).

На уже настроенной ВМ обновить стек мониторинга, экспортер и его доступ к PostgreSQL можно отдельно:

```bash
ansible-playbook site.yml --ask-pass --ask-vault-pass --tags monitoring
```

## Файлы
- `ansible.cfg` — как подключаться;
- `inventory.yml` — куда: группа `virtual_machine`, ВМ `it-camp-5`;
- `secrets.yml` — токен раннера и пароли БД (`db_password_prod`, `db_password_dev`), зашифрован `ansible-vault`. Изменить: `ansible-vault edit secrets.yml`;
- `site.yml` — что ставим.

## Бэкапы
Каждую ночь в 03:00 (МСК) cron пользователя `postgres` снимает `pg_dump` каждой базы
в `/var/backups/postgresql/<база>-<день недели>.dump`. Хранится 7 дней: через неделю файл перезаписывается.

Восстановить (на ВМ):
```bash
sudo -u postgres pg_restore --clean -d configurator /var/backups/postgresql/configurator-Thu.dump
```

Фаервол ВМ (ufw) выключен и не трогаем. Если его включат, k3s нужны правила для 80/443 и сетей подов.
