# deploy

Всё для стенда:
- `helm/` – Helm-чарт приложения: Deployment, Service, Ingress (Traefik), Secret (задачи 16, 24);
- `ansible/` – настройка VM одной командой: k3s, PostgreSQL, GitLab Runner (задачи 6а, 17).

Dockerfile-ы лежат рядом с кодом: `backend/Dockerfile`, `frontend/Dockerfile`,
`tools/benchmark-worker/Dockerfile` (собирается из каталога `tools/`), `tools/price-feed/Dockerfile`.

Сервис цен – `templates/price-feed.yaml` (как работает – `tools/price-feed/README.md`): раз в 6 часов берёт прайсы
поставщиков и обновляет цены GPU и платформ в каталоге. Чтобы цены только считались, но не записывались:
`priceFeed.apply: false` в `values.yaml`. Секретов сервису не нужно.
`compose.yaml` для локального запуска – в корне репозитория.

Ведёт: DevOps.

## Как выпустить версию

- ставить тег можно, когда пайплайн `main` зелёный;
- тег `vX.Y.Z` ставится только на `main` (Code → Tags);
- в пайплайне тега вручную запустить `deploy-prod`;
- для отката повторно запустить `deploy-prod` у предыдущего тега.

## Секреты (один раз в каждом namespace: `dev` и `prod`)

Чарт секреты не создаёт, только читает. Если секрета нет, поды не стартуют, и
`helm upgrade --rollback-on-failure` откатит релиз. Поэтому создать их нужно **до** деплоя.

| Secret | Ключи | Кто читает | Зачем |
|---|---|---|---|
| `db` | `password` | backend | пароль PostgreSQL (см. `helm/README.md`) |
| `registry` | – | все поды | скачивать образы из GitLab Registry (см. `helm/README.md`) |
| `stands` | `worker-token`, `secrets-key`, `hf-token` (необязательно) | backend, benchmark-worker | тесты на стендах |
| `bootstrap-admin` | `username`, `password` | backend, price-feed | первый администратор; под ним же сервис цен меняет цены в каталоге |

```bash
for ns in dev prod; do
  sudo k3s kubectl -n "$ns" create secret generic stands \
    --from-literal=worker-token="$(openssl rand -hex 32)" \
    --from-literal=secrets-key="$(openssl rand -hex 32)"

  read -rs ADMINPASS   # пароль администратора для этого окружения
  sudo k3s kubectl -n "$ns" create secret generic bootstrap-admin \
    --from-literal=username=admin \
    --from-literal=password="$ADMINPASS"
done
```

Про ключи `stands`:
- `worker-token` – общий токен бэкенда и воркера: заявки забирает только воркер с этим токеном;
- `secrets-key` – ключ шифрования SSH-ключей, паролей реестров и API-ключей стендов в БД.
  Если его сменить, сохранённые секреты стендов перестанут расшифровываться, их придётся ввести заново;
- `hf-token` (необязательно) – токен Hugging Face **только на чтение** для закрытых моделей (Llama, Gemma).
  Добавить позже: `kubectl -n <ns> patch secret stands --type merge -p '{"stringData":{"hf-token":"hf_..."}}'`
  и перезапустить воркер. Токен виден на стенде в `docker inspect`, поэтому без прав на запись.

Если поменять пароль администратора в интерфейсе, обновите и `bootstrap-admin`, иначе сервис цен
не сможет войти (ошибка будет видна в «Импорт по API» → «Цены»).

Воркер – `templates/benchmark-worker.yaml`: сам ходит к стендам по HTTP или SSH, на стенды ничего
не ставится. При остановке пода возвращает идущие тесты в очередь (`terminationGracePeriodSeconds: 60`).

