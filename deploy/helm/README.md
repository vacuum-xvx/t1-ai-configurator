# Helm: приложение в k3s

Чарт `configurator` ставит бэкенд и фронтенд (по 2 копии) и Ingress для Traefik:
`/api` → бэкенд, `/` → фронтенд. HTTPS — сертификат от нашего корня через cert-manager
(issuer `ca`, его ставит Ansible). Как открыть стенд — [docs/stand.md](../../docs/stand.md).

| Окружение | namespace | Хост | База | values |
|---|---|---|---|---|
| prod | `prod` | `it-camp-5` | `configurator` | `values.yaml` |
| dev | `dev` | `dev.it-camp-5` | `configurator_dev` | `values.yaml` + `values-dev.yaml` |

## Один раз на окружение: namespace и Secret'ы

На ВМ (пример для prod; для dev — `-n dev` и пароль `db_password_dev`):
```bash
sudo k3s kubectl create namespace prod

read -rs DBPASS   # вставить db_password_prod из deploy/ansible/secrets.yml, без кавычек
sudo k3s kubectl -n prod create secret generic db --from-literal=password="$DBPASS"

read -rs REGTOKEN # deploy token GitLab с правом read_registry
sudo k3s kubectl -n prod create secret docker-registry registry --docker-server=it-camp.innoca.local:5050 --docker-username=<имя deploy token> --docker-password="$REGTOKEN"
```

## Установка и обновление

Тег образа — короткий хеш коммита `main`, для которого CI собрал образы (Deploy → Container Registry).

```bash
# на ноутбуке, из корня репо
scp -r deploy/helm/configurator team_user@10.10.144.105:~/

# на ВМ
sudo helm --kubeconfig /etc/rancher/k3s/k3s.yaml upgrade --install configurator ~/configurator -n prod --set image.tag=<тег>
sudo helm --kubeconfig /etc/rancher/k3s/k3s.yaml upgrade --install configurator ~/configurator -n dev -f ~/configurator/values-dev.yaml --set image.tag=<тег>
```

## Проверка

```bash
sudo k3s kubectl -n prod get pods          # 4 пода 1/1 Running
sudo k3s kubectl -n prod get certificate   # tls True
```

Бэкенд в коде настроен на H2 — в чарте его переопределяют переменные `SPRING_DATASOURCE_*`,
поэтому в кластере он работает с PostgreSQL на ВМ.
