# Helm: приложение в k3s

Чарт `configurator` ставит:

| Шаблон | Что | Копий |
|---|---|---|
| `backend.yaml` | API, порт 8080; метрики и пробы - 8081 | 2 |
| `frontend.yaml` | интерфейс (nginx), порт 8080 | 2 |
| `benchmark-worker.yaml` | воркер тестов: сам ходит к стендам по HTTP или SSH, на стенды ничего не ставит | `worker.replicas` |
| `price-feed.yaml` | сервис цен: раз в `priceFeed.intervalHours` часов обновляет цены GPU и платформ ([tools/price-feed](../../tools/price-feed/README.md)) | 1 |
| `ingress.yaml` | Traefik: `/api` → бэкенд, `/api/price-feed` → сервис цен, `/` → фронтенд; HTTPS от нашего CA (issuer `ca`) | - |
| `servicemonitor.yaml` | Prometheus собирает метрики бэкенда | - |
| `prometheusrule.yaml` | алерты: бэкенд недоступен, OOMKilled, перезапуски, память у лимита, 5xx, медленный расчёт | - |

| Окружение | namespace | Хост | База | values |
|---|---|---|---|---|
| prod | `prod` | `it-camp-5` | `configurator` | `values.yaml` |
| dev | `dev` | `dev.it-camp-5` | `configurator_dev` | `values.yaml` + `values-dev.yaml` |

Перед первым деплоем нужны namespace и секреты - [deploy/README.md](../README.md#секреты-приложения).

## Деплой

Делает CI: dev - при мерже в `main`, prod - по тегу `vX.Y.Z` ([как выпустить версию](../README.md#как-выпустить-версию)).
Тег образа - короткий хеш коммита `main`, для которого CI собрал образы.

Настройки в `values.yaml`:
- `worker.maxConcurrentJobs` - сколько тестов один воркер гонит параллельно (на разных стендах);
- `priceFeed.apply: false` - цены только считаются и видны в каталоге, но не записываются;
- `alerts.enabled: false` - не ставить алерты (например, для временного окружения).

Алерты с меткой `service: configurator` Alertmanager шлёт на почту - [ansible/README.md](../ansible/README.md#алерты-на-почту).

## Проверка

```bash
sudo k3s kubectl -n prod get pods          # 6 подов 1/1 Running
sudo k3s kubectl -n prod get certificate   # tls True
```
