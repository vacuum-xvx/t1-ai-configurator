# ИИ-конфигуратор — контекст для ИИ-ассистента

Подбор GPU-кластера под инференс LLM и расчёт TCO. Кейс 3 лагеря Т1, команда «5 Указателей».

## Стек
- backend: Java 25, Spring Boot 4, Gradle — папка `backend/`. API на порту 8080 (`/api`), actuator на 8081.
- frontend: React 19 + Vite на JavaScript (не TypeScript), Node 24 — папка `frontend/`.
- БД: PostgreSQL 18.

## Кто что правит
Код приложения (`backend/src`, `frontend/src`, `build.gradle`, `package.json`) пишут бэкенд и фронтенд.
Ассистент DevOps правит только инфраструктуру: Dockerfile, compose, CI, Helm, Ansible, `docs/`.
Если для деплоя нужно менять код приложения — сначала спросить DevOps.

## Инфраструктура
- Репозиторий в корпоративном GitLab Т1, доступ только через VPN. `main` защищена, всё через ветки и MR.
- Сервер: одна VM в закрытом контуре Т1, без публичного IP. Вход: OpenVPN + SSH по логину и паролю.
- Целевая схема: k3s + Traefik (не nginx как ingress), приложение — Helm-чарт,
  PostgreSQL на той же VM вне k3s, GitLab Runner на VM, образы в GitLab Container Registry.
- Окружения, у каждого своя БД в одном инстансе Postgres:
  - prod — деплой по тегу или из `main`;
  - dev — автодеплой при мерже в `main`;
  - review — на каждый MR: namespace `review-<slug>`, GitLab environment с `on_stop` и `auto_stop_in` ~2 дня.
- DNS пока нет: доступ по hostname VM. prod и dev различаются по host, review — по path `/review-<slug>/`.
  Позже будет wildcard DNS.
- TLS самоподписанный через cert-manager: selfSigned ClusterIssuer → свой корневой CA → ca ClusterIssuer.
  В SAN — hostname и IP VM. Позже issuer меняем на корпоративный CA Т1 без правки чартов.

## Нельзя
- Менять схему доступа к серверу: не отключать пароли SSH, не трогать `sshd_config` и OpenVPN.
- Отключать проверку TLS и ключей: никаких `insecure-skip-tls-verify`, `-k`, `verify: false`.
  В Ansible `host_key_checking` включён, `known_hosts` проверенный.
- Класть секреты в git. Сейчас — `.env` (в `.gitignore`), в репо только `.env.example`. Позже — Vault.
- Выполнять что-либо на сервере или пушить в GitLab без явного подтверждения DevOps.

## Как работаем
- Ветки `task-<номер карточки YouGile>-<кратко>`, правила — в `CONTRIBUTING.md`.
- Архитектурные решения — ADR в `docs/adr/NNNN-название.md` (Контекст / Решение / Последствия).
  Принятые ADR не редактируем: новое решение — новый ADR, который заменяет старый.
- Сначала план, потом файлы. Если не хватает версий, путей, портов — спросить, не выдумывать.
- DevOps учится: объяснять построчно, файлы он создаёт сам, если не попросил иначе.
- Отвечать на русском.
