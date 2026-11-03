# Ansible: настройка ВМ

Одна команда ставит на ВМ стенда PostgreSQL 18, k3s и GitLab Runner.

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

## Файлы
- `ansible.cfg` — как подключаться;
- `inventory.yml` — куда: группа `virtual_machine`, ВМ `it-camp-5`;
- `secrets.yml` — токен раннера, зашифрован `ansible-vault`. Изменить: `ansible-vault edit secrets.yml`;
- `site.yml` — что ставим.

Фаервол ВМ (ufw) выключен и не трогаем. Если его включат, k3s нужны правила для 80/443 и сетей подов.
