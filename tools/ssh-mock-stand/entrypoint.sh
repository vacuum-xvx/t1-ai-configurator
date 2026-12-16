#!/bin/sh
# Ключ, которым сервис заходит на стенд, – из переменной AUTHORIZED_KEY (публичная часть)
set -e
[ -n "$AUTHORIZED_KEY" ] || { echo "AUTHORIZED_KEY не задан" >&2; exit 1; }
echo "$AUTHORIZED_KEY" > /root/.ssh/authorized_keys
chmod 600 /root/.ssh/authorized_keys
ssh-keygen -A >/dev/null
exec /usr/sbin/sshd -D -e
