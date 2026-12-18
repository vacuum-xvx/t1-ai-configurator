# deploy

Всё для ВМ `it-camp-5`. Ведёт DevOps.

| Папка | Что внутри | Как применяется |
|---|---|---|
| `ansible/` | настройка ВМ: PostgreSQL 18, k3s, Helm, cert-manager, мониторинг, GitLab Runner | руками, одной командой - [ansible/README.md](ansible/README.md) |
| `helm/` | чарт приложения: бэкенд, фронтенд, воркер тестов, сервис цен, Ingress | CI при мерже в `main` и по тегу - [helm/README.md](helm/README.md) |
| `compose.yaml` | весь сервис на одной машине: база, бэкенд, фронтенд, воркер, сервис цен, симуляторы | руками, из корня репозитория |
| `stand/` | симуляторы vLLM для проверки тестов без GPU | руками - [docs/stand.md](../docs/stand.md), раздел 3 |

Dockerfile-ы лежат рядом с кодом: `backend/`, `frontend/`, `tools/benchmark-worker/` (собирается из `tools/`),
`tools/price-feed/`.

Локальный запуск - `compose.yaml` в этой папке. Запускать из корня репозитория: `docker compose up --build`
(корневой `compose.yaml` только подключает этот файл и берёт переменные из корневого `.env`).

## Как выпустить версию

- ставить тег можно, когда пайплайн `main` зелёный;
- тег `vX.Y.Z` ставится только на `main` (Code → Tags);
- в пайплайне тега вручную запустить `deploy-prod`;
- для отката повторно запустить `deploy-prod` у предыдущего тега.

Если после `helm upgrade` сайт или `/api` не отвечают, CI сам откатывает релиз (`helm rollback`).

## Секреты приложения

Создаются один раз в каждом namespace (`dev`, `prod`) **до** первого деплоя. Чарт их только читает:
без обязательного секрета поды не стартуют, и CI откатит релиз.

| Secret | Ключи | Кто читает | Зачем |
|---|---|---|---|
| `db` | `password` | backend | пароль PostgreSQL: `db_password_prod` или `db_password_dev` из `ansible/secrets.yml` |
| `registry` | - | все поды | скачивать образы из GitLab Registry (deploy token с правом `read_registry`) |
| `stands` | `worker-token`, `secrets-key`, `hf-token` (необязательно) | backend, воркер | тесты на стендах |
| `bootstrap-admin` | `username`, `password` | backend, сервис цен | первый администратор; под ним сервис цен меняет цены |
| `bootstrap-demo` | `username`, `password` | backend | необязательно: вход для жюри с ролью DEMO |

На ВМ, для каждого окружения (`NS=dev` или `NS=prod`):

```bash
NS=dev
sudo k3s kubectl create namespace "$NS"

read -rs DBPASS     # db_password_<окружение> из ansible/secrets.yml, без кавычек
sudo k3s kubectl -n "$NS" create secret generic db --from-literal=password="$DBPASS"

read -rs REGTOKEN   # deploy token GitLab
sudo k3s kubectl -n "$NS" create secret docker-registry registry --docker-server=it-camp.innoca.local:5050 \
  --docker-username=<имя deploy token> --docker-password="$REGTOKEN"

sudo k3s kubectl -n "$NS" create secret generic stands \
  --from-literal=worker-token="$(openssl rand -hex 32)" \
  --from-literal=secrets-key="$(openssl rand -hex 32)"

read -rs ADMINPASS  # пароль администратора этого окружения
sudo k3s kubectl -n "$NS" create secret generic bootstrap-admin \
  --from-literal=username=admin --from-literal=password="$ADMINPASS"

unset DBPASS REGTOKEN ADMINPASS
```

Вход для жюри (необязательно). Пользователь с ролью DEMO видит всё, но ничего не меняет:

```bash
read -rs DEMOPASS   # пароль для жюри
sudo k3s kubectl -n "$NS" create secret generic bootstrap-demo \
  --from-literal=username=jury --from-literal=password="$DEMOPASS"
unset DEMOPASS
```

Про ключи `stands`:
- `worker-token` - общий токен бэкенда и воркера: заявки на тест забирает только воркер с этим токеном;
- `secrets-key` - ключ шифрования SSH-ключей, паролей реестров и API-ключей стендов в БД.
  Если его сменить, сохранённые секреты стендов перестанут расшифровываться, их придётся ввести заново;
- `hf-token` - токен Hugging Face **только на чтение** для закрытых моделей (Llama, Gemma). Он виден на стенде
  в `docker inspect`, поэтому без прав на запись. Добавить позже и перезапустить воркер:
  ```bash
  sudo k3s kubectl -n "$NS" patch secret stands --type merge -p '{"stringData":{"hf-token":"hf_..."}}'
  sudo k3s kubectl -n "$NS" rollout restart deploy/benchmark-worker
  ```

Если поменять пароль администратора в интерфейсе, обновите и `bootstrap-admin`, иначе сервис цен
не сможет войти (ошибка видна в «Импорт по API» → «Цены»).
