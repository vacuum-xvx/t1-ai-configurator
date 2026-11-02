# deploy

Всё для стенда:
- `helm/` — Helm-чарт приложения: Deployment, Service, Ingress (Traefik), Secret (задачи 16, 24);
- `ansible/` — настройка VM одной командой: k3s, PostgreSQL, GitLab Runner (задачи 6а, 17).

Dockerfile-ы лежат рядом с кодом: `backend/Dockerfile`, `frontend/Dockerfile`.
`compose.yaml` для локального запуска — в корне репозитория.

Ведёт: DevOps.
