# Релиз раздела «Стенды»: бэкенд, маршрутизация агентов и фронтенд

**Дата:** 2026-12-06
**Область:** Java/Spring Boot бэкенд (`backend/`), агент стенда (`tools/stand-agent/`), боевой фронтенд (`frontend/src/`).

---

## 1. Цель и границы релиза

Реализовать полноценный production-раздел **«Стенды»** в боевом приложении (`frontend/src/App.tsx`, маршрут `/stands`) вместе с полной серверной логикой управления стендами, справочником Docker Registry / образов движков, персональными токенами агентов, heartbeat-мониторингом и умной маршрутизацией заявок на тестирование (`stand_jobs`).

**Ключевой приоритет:** реальные GPU-стенды являются основным рабочим режимом; стенд-симулятор поддерживается как опциональный флаг (`isSimulator = true`) для демонстрации принципа работы и всегда имеет более низкий приоритет относительно живого подходящего реального GPU-стенда.

### Входит в релиз
- Хранение стендов, их моделей, Docker Registry и образов движков в PostgreSQL (Flyway `V14`).
- Персональные токены агентов (хранение SHA-256 хэша) с мягким fallback на существующий глобальный `stand.agent.token`.
- Pull-маршрутизация заявок в `GET /api/stand/jobs/next` с фильтрацией по адресности, модели, GPU, количеству карт, приоритетом реальных GPU над симуляторами и балансировкой по текущей нагрузке.
- Диагностика маршрутизации (`GET /api/stand/jobs/{id}/routing`) и фильтрация заявок по стенду (`GET /api/stand/jobs?standId=...`).
- Heartbeat агента (`POST /api/stands/agent/heartbeat`) + обновление `tools/stand-agent/agent.py` с поддержкой прямого подключения к реальному инференс-движку (`ENGINE_URL`) и автообнаружением моделей через `/v1/models`.
- Боевой UI на маршруте `/stands` с 3 вкладками: **«Активные стенды»**, **«Подключить стенд»**, **«Образы и Registry»**, а также доработка списка заявок в `StandJobsList.tsx`.

### Вне границ этого релиза
- Авторизация пользователей, роли User/Admin и разделение стендов на личные/общие (на текущем бэкенде отсутствует таблица пользователей и auth).
- Автоматическая установка по SSH и прямые SSH-бенчмарки через `tools/stand-installer`.
- Изменения в интерактивном макете `frontend/src/mockup/`.

---

## 2. Схема базы данных (Flyway `V14__create_stands.sql`)

### 2.1. `stand_registries`
| Колонка | Тип | Ограничения | Описание |
|---|---|---|---|
| `id` | `BIGSERIAL` | `PRIMARY KEY` | Идентификатор Registry |
| `name` | `VARCHAR(255)` | `NOT NULL` | Отображаемое имя |
| `domain` | `VARCHAR(255)` | `NOT NULL UNIQUE` | Домен Registry (например, `docker.io`) |
| `username` | `VARCHAR(255)` | nullable | Логин (опционально) |
| `password` | `TEXT` | nullable | Пароль / deploy-token (никогда не отдаётся в API) |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Дата создания |

### 2.2. `stand_engine_images`
| Колонка | Тип | Ограничения | Описание |
|---|---|---|---|
| `id` | `BIGSERIAL` | `PRIMARY KEY` | Идентификатор образа |
| `registry_id` | `BIGINT` | `NOT NULL REFERENCES stand_registries(id) ON DELETE RESTRICT` | Привязка к Registry |
| `name` | `VARCHAR(255)` | `NOT NULL` | Имя репозитория (например, `vllm/vllm-openai`) |
| `tag` | `VARCHAR(100)` | `NOT NULL DEFAULT 'latest'` | Тег образа |
| `kind` | `VARCHAR(20)` | `NOT NULL CHECK (kind IN ('GPU', 'SIMULATOR', 'AGENT'))` | Тип образа |
| `arch` | `VARCHAR(100)` | nullable | Архитектура (например, `CUDA 12.x (NVIDIA)`) |
| `summary` | `TEXT` | nullable | Краткое описание |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Дата создания |

Уникальный индекс: `UNIQUE (registry_id, name, tag)`.

Стартовые записи в миграции:
- Registry `Docker Hub` (`domain = 'docker.io'`).
- Образы: `vllm/vllm-openai:latest` (`GPU`, `CUDA 12.x (NVIDIA)`), `lmsysorg/sglang:latest` (`GPU`, `CUDA 12.x (NVIDIA)`).

### 2.3. `stands`
| Колонка | Тип | Ограничения | Описание |
|---|---|---|---|
| `id` | `BIGSERIAL` | `PRIMARY KEY` | Идентификатор стенда |
| `name` | `VARCHAR(255)` | `NOT NULL UNIQUE` | Название стенда |
| `host` | `VARCHAR(255)` | `NOT NULL` | IP или hostname сервера |
| `gpu_id` | `BIGINT` | `REFERENCES gpus(id) ON DELETE RESTRICT` | Модель GPU (обязательна при `is_simulator = FALSE`) |
| `gpu_count` | `INTEGER` | `NOT NULL DEFAULT 1 CHECK (gpu_count >= 0)` | Количество GPU (≥ 1 при `is_simulator = FALSE`) |
| `platform_id` | `BIGINT` | `REFERENCES server_platforms(id) ON DELETE RESTRICT` | Серверная платформа (опционально) |
| `hardware_description` | `VARCHAR(255)` | nullable | Краткое описание железа |
| `is_simulator` | `BOOLEAN` | `NOT NULL DEFAULT FALSE` | Признак демо-симулятора |
| `accepting_jobs` | `BOOLEAN` | `NOT NULL DEFAULT TRUE` | Принимает ли заявки |
| `max_concurrent_jobs` | `INTEGER` | `NOT NULL DEFAULT 1 CHECK (max_concurrent_jobs >= 1)` | Лимит параллельных заявок |
| `supports_all_models` | `BOOLEAN` | `NOT NULL DEFAULT FALSE` | Если `TRUE`, берёт любые модели каталога |
| `engine_image_id` | `BIGINT` | `REFERENCES stand_engine_images(id) ON DELETE SET NULL` | Выбранный образ из каталога |
| `engine_image_ref` | `VARCHAR(500)` | nullable | Произвольная строка образа |
| `runtime` | `VARCHAR(100)` | nullable | Имя рантайма (обновляется агентом) |
| `runtime_version` | `VARCHAR(100)` | nullable | Версия рантайма (обновляется агентом) |
| `agent_version` | `VARCHAR(100)` | nullable | Версия агента (обновляется агентом) |
| `token_hash` | `VARCHAR(64)` | `NOT NULL UNIQUE` | Hex SHA-256 от персонального токена |
| `token_prefix` | `VARCHAR(16)` | `NOT NULL` | Первые 10 символов токена для отображения в UI |
| `last_seen_at` | `TIMESTAMPTZ` | nullable | Время последнего heartbeat или `GET /next` |
| `comment` | `TEXT` | nullable | Комментарий |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()` | Дата регистрации |

Ограничение таблицы:
`CONSTRAINT chk_stands_gpu CHECK (is_simulator = TRUE OR (gpu_id IS NOT NULL AND gpu_count >= 1))`

### 2.4. `stand_models`
- `stand_id BIGINT NOT NULL REFERENCES stands(id) ON DELETE CASCADE`
- `model_id BIGINT NOT NULL REFERENCES models(id) ON DELETE CASCADE`
- `PRIMARY KEY (stand_id, model_id)`

### 2.5. Изменения в `stand_jobs`
- `ALTER TABLE stand_jobs ALTER COLUMN calculation_id DROP NOT NULL;`
- `ALTER TABLE stand_jobs ADD COLUMN stand_id BIGINT REFERENCES stands(id) ON DELETE SET NULL;`
- `ALTER TABLE stand_jobs ADD COLUMN target_stand_id BIGINT REFERENCES stands(id) ON DELETE SET NULL;`
- `CREATE INDEX idx_stand_jobs_stand_status ON stand_jobs(stand_id, status);`
- `CREATE INDEX idx_stand_jobs_target_stand ON stand_jobs(target_stand_id);`

---

## 3. Вычисление статуса и правила маршрутизации заявок

### 3.1. Статус стенда
Константа порога свежести: `ONLINE_THRESHOLD_SECONDS = 30`.
- `CONNECTING` — `lastSeenAt == null` (агент ещё ни разу не обращался к бэкенду).
- `ONLINE` — `lastSeenAt != null && lastSeenAt.isAfter(now.minusSeconds(30))`.
- `OFFLINE` — `lastSeenAt != null && !lastSeenAt.isAfter(now.minusSeconds(30))`.

### 3.2. Авторизация агента (`StandAgentAuthService`)
Для всех агентских эндпоинтов (`/stand/jobs/next`, `/stand/jobs/{id}/result`, `/stand/jobs/{id}/fail`, `/stands/agent/heartbeat`):
1. Извлекается `Bearer <token>` из заголовка `Authorization`. Если отсутствует — `401 Unauthorized`.
2. Вычисляется `SHA-256(token)` в lowercase hex и выполняется поиск `standRepository.findByTokenHash(hash)`.
3. Если стенд найден — возвращается контекст `AgentPrincipal.ofStand(stand)`.
4. Если не найден — проверяется совпадение в constant-time с `stand.agent.token` (если он задан и не пустой) → `AgentPrincipal.legacy()`.
5. Иначе — `401 Unauthorized`.

### 3.3. Алгоритм выбора заявки (`StandJobService.getNext`)
**Ветка 1 — зарегистрированный стенд (`stand != null`):**
1. Обновить `stand.lastSeenAt = now` (в отдельной короткой транзакции или сразу в начале, чтобы даже при возврате `204` heartbeat сохранялся в БД!).
2. Если `!stand.acceptingJobs` → вернуть `null` (`204 No Content`).
3. Подсчитать текущую загрузку всех `ONLINE` и `acceptingJobs = true` стендов (`COUNT(*)` по `stand_jobs WHERE status = 'RUNNING' GROUP BY stand_id`).
4. Если `runningCount(stand) >= stand.maxConcurrentJobs` → вернуть `null` (`204 No Content`).
5. Получить список `QUEUED` заявок в порядке `(created_at ASC, id ASC)` (без блокировки всей очереди, до 100 штук) и в цикле проверять `evaluateStand(stand, job)` для каждой заявки:
   - **Адресность:** если `job.targetStandId != null && !job.targetStandId.equals(stand.id)` → не подходит (`назначена на другой стенд`).
   - **Модель:** если `!stand.supportsAllModels` и `job.model.id` отсутствует в `stand.models` → не подходит (`модель не развёрнута на стенде`).
   - **Оборудование (для реальных стендов `!stand.isSimulator`):**
     - `stand.gpu.id.equals(job.gpu.id)` — иначе не подходит (`другой GPU`);
     - `stand.gpuCount >= job.gpuCount` — иначе не подходит (`недостаточно карт GPU`).
   - **Приоритет реального GPU над симулятором:** если `stand.isSimulator == true` И `job.targetStandId == null`, проверяем все другие живые (`ONLINE && acceptingJobs`) реальные стенды (`!other.isSimulator`): если хотя бы один подходит по `evaluateStand(other, job)`, симулятор **пропускает** эту заявку (`есть подходящий реальный GPU-стенд`).
   - **Балансировка нагрузки (least-loaded):** среди всех живых (`ONLINE && acceptingJobs`) подходящих стендов того же класса (`other.isSimulator == stand.isSimulator`), у которых есть свободный слот (`runningCount(other) < other.maxConcurrentJobs`), находим `minRunning = min(runningCount(other))`. Если `runningCount(stand) > minRunning`, текущий стенд **уступает** заявку (пропускает её), чтобы менее загруженный сосед забрал её на своём тике.
6. Для первой подходящей заявки пытаемся атомарно захватить **только её одну** запросом `SELECT * FROM stand_jobs WHERE id = :id AND status = 'QUEUED' FOR UPDATE SKIP LOCKED`. Если её уже успел забрать другой стенд — переходим к следующей подходящей заявке.
7. Захваченную заявку переводим в `RUNNING`, проставляем `job.stand = stand`, `job.startedAt = now`, сохраняем и возвращаем `StandAgentJobResponseDto`.
8. Если ни одна заявка не подошла → `204 No Content`.

**Ветка 2 — legacy-токен (`stand == null`):**
1. Забирает первую `QUEUED` заявку с `target_stand_id IS NULL` (`FOR UPDATE SKIP LOCKED`), переводит в `RUNNING` (`stand = null`).

### 3.4. Завершение и ошибка заявки (`complete` / `fail`)
- Если у заявки `job.stand != null`:
  - при обращении с персональным токеном проверяем `principal.stand().getId().equals(job.stand.getId())`, иначе `403 Forbidden`;
  - `TestSourceType` для создаваемого `BenchmarkTest`: `job.stand.isSimulator() ? TestSourceType.SIMULATOR : TestSourceType.OUR_SERVICE`.
- Если `job.stand == null` (legacy-режим): `TestSourceType.SIMULATOR`.

---

## 4. REST API контракты (context-path `/api`)

### 4.1. Стенды (`/api/stands`)
- `GET /api/stands` → `List<StandResponseDto>`:
  - `id`, `name`, `host`, `status` (`ONLINE | OFFLINE | CONNECTING`), `isSimulator`, `acceptingJobs`, `maxConcurrentJobs`, `supportsAllModels`, `gpu` (`{ id, name } | null`), `gpuCount`, `platform` (`{ id, name } | null`), `hardwareDescription`, `engineImage` (`StandEngineImageResponseDto | null`), `engineImageRef`, `runtime`, `runtimeVersion`, `agentVersion`, `models` (`[{ id, name, hfId }]`), `tokenPrefix`, `lastSeenAt`, `runningJobsCount`, `completedJobsCount`, `comment`, `createdAt`.
- `GET /api/stands/{id}` → `StandResponseDto`.
- `POST /api/stands` → `201 Created` (`StandCreatedResponseDto`: все поля `StandResponseDto` + одноразовое поле `agentToken`).
- `PUT /api/stands/{id}` → `200 OK` (`StandResponseDto`).
- `PATCH /api/stands/{id}/accepting` (`{ "acceptingJobs": boolean }`) → `200 OK` (`StandResponseDto`).
- `POST /api/stands/{id}/rotate-token` → `200 OK` (`{ "standId": Long, "tokenPrefix": String, "agentToken": String }`).
- `DELETE /api/stands/{id}` → `204 No Content` (или `409 Conflict`, если есть `RUNNING` заявки).

### 4.2. Heartbeat агента (`/api/stands/agent/heartbeat`)
- `POST /api/stands/agent/heartbeat` (заголовок `Authorization: Bearer <token>`)
  - Request: `{ "runtime": "vLLM", "runtimeVersion": "0.11.0", "agentVersion": "1.1.0", "modelHfIds": ["meta-llama/Llama-3.3-70B-Instruct"], "syncModels": true }` (все поля опциональны).
  - Поведение: обновляет `lastSeenAt`, непустые `runtime`/`runtimeVersion`/`agentVersion`; если `syncModels == true` и передан список `modelHfIds` — находит соответствующие записи в `models` (по `LOWER(hf_id)`) и обновляет `stand.models`.
  - Response: `200 OK` (`{ "standId": Long, "status": "ONLINE", "acceptingJobs": boolean, "syncedModelsCount": int }`). Для legacy-токена возвращает `200 OK` с `standId: null`.

### 4.3. Registry и образы (`/api/stands/registries`, `/api/stands/images`)
- `GET /api/stands/registries` → `List<StandRegistryResponseDto>` (`id`, `name`, `domain`, `username`, `hasPassword`, `createdAt`).
- `POST /api/stands/registries` → `201 Created`.
- `DELETE /api/stands/registries/{id}` → `204 No Content` (`409 Conflict` если есть связанные образы).
- `GET /api/stands/images` → `List<StandEngineImageResponseDto>` (`id`, `registryId`, `registryName`, `registryDomain`, `name`, `tag`, `fullImage`, `kind`, `arch`, `summary`, `createdAt`).
- `POST /api/stands/images` → `201 Created`.
- `DELETE /api/stands/images/{id}` → `204 No Content`.

### 4.4. Заявки стенда (`/api/stand/jobs`)
- `POST /api/stand/jobs`: `calculationId` опциональный (`@NotNull` убирается), добавляется опциональное поле `targetStandId`.
- `GET /api/stand/jobs`: опциональный `@RequestParam(required = false) Long standId` (возвращает заявки, где `stand_id = standId OR target_stand_id = standId`).
- В `StandJobResponseDto` добавляются `stand` (`{ id, name } | null`), `targetStand` (`{ id, name } | null`), `sourceType` (`OUR_SERVICE | SIMULATOR | null` — из связанного теста или стенда).
- `GET /api/stand/jobs/{id}/routing` → `StandJobRoutingResponseDto`:
  - `jobId`, `status`, `stands`: список `[{ standId, standName, status, isSimulator, acceptingJobs, runningJobsCount, maxConcurrentJobs, eligible, reason }]`, отсортированный: сначала подходящие (реальные GPU → симуляторы → по загрузке), затем неподходящие.

---

## 5. Обновление `tools/stand-agent/agent.py`

Сохраняем полную обратную совместимость с `SIMULATORS_FILE` и добавляем простой режим для реальных GPU-серверов:
- Новая переменная окружения **`ENGINE_URL`** (например, `http://127.0.0.1:8000`) и опциональные **`TOKENIZER`** (по умолчанию совпадает с `hfId` модели из заявки), **`SYNC_MODELS`** (по умолчанию `true` при использовании `ENGINE_URL`), **`AGENT_VERSION`** (`1.1.0`).
- При старте и перед каждым циклом опроса (раз в `HEARTBEAT_SECONDS`, по умолчанию 10 с):
  - Если задан `ENGINE_URL` — опрашивает `GET {ENGINE_URL}/v1/models`, извлекает список `id` развёрнутых моделей.
  - Если задан `SIMULATORS_FILE` — берёт список ключей `hfId` из JSON.
  - Отправляет `POST /stands/agent/heartbeat` с `runtime`, `runtimeVersion`, `agentVersion`, `modelHfIds`, `syncModels`.
- При получении заявки из `GET /stand/jobs/next`:
  - В режиме `ENGINE_URL`: проверяет, что `job.variant.model.hfId` присутствует в `/v1/models` (если нет — отправляет `/fail` с понятным сообщением), запускает `vllm bench serve` против `ENGINE_URL` и отправляет результат в `/result`.
  - В режиме `SIMULATORS_FILE`: прежняя логика без изменений.

---

## 6. Фронтенд — страница `/stands` (`frontend/src/`)

### 6.1. Интеграция в приложение
- `frontend/src/App.tsx`: добавить маршрут `<Route path="stands" element={<StandsPage />} />`.
- `frontend/src/pages/index.ts`: добавить метаданные `/stands` (`section: 'Справочники'`, `title: 'Стенды'`).
- `frontend/src/components/ui/Layout.tsx`: добавить `NavLink` **«Стенды»** (`to="/stands"`, иконка `solar:server-minimalistic-linear`) сразу после «Тесты скорости».
- `frontend/src/api-types.ts`: добавить TypeScript-интерфейсы для стендов, registry, образов, routing и обновить `StandJob`.
- `frontend/src/components/tests/StandJobsList.tsx`:
  - добавить колонку **«Стенд»** (имя стенда-исполнителя или целевого стенда);
  - для `QUEUED`-заявок добавить кнопку **«Почему ждёт?»**, открывающую `StandRoutingDialog`;
  - для `DONE`-заявок показывать корректный бейдж источника (`OUR_SERVICE` / `SIMULATOR`).

### 6.2. Модульная структура `frontend/src/components/stands/`
- `StandsPage.tsx` (в `pages/`) — загрузка стендов, каталогов (`models`, `gpus`, `platforms`), заявок, registry и образов; верхняя сводка (всего / онлайн / выполняются / в очереди); 3 вкладки (`Активные стенды`, `Подключить стенд`, `Образы и Registry`); поллинг раз в 8 с.
- `StandCard.tsx` — раскрываемая карточка стенда (статус-пилюля, GPU/образ/модели/счётчики, время последнего heartbeat, список моделей, последние заявки этого стенда, действия: «Запустить тест», «Пауза/Включить», «Настройки и агент», «Удалить»).
- `StandConnectWizard.tsx` — 3-шаговый мастер подключения:
  - Шаг 1: имя, хост, режим (Реальный GPU / Симулятор), GPU из каталога, количество карт, платформа, лимит параллельных заявок.
  - Шаг 2: выбор образа из каталога или вручную, выбор поддерживаемых моделей или флаг «Любые модели / автоопределение».
  - Шаг 3: создание (`POST /api/stands`), показ одноразового токена и копируемых команд `docker run` / `python3 agent.py` с подставленным `API_URL`, `AGENT_TOKEN`, `ENGINE_URL`, живой индикатор ожидания выхода агента в `ONLINE` (поллинг каждые 3 с).
- `StandEditDialog.tsx` — редактирование параметров стенда + секция перевыпуска токена (`POST /api/stands/{id}/rotate-token`) с генерацией новых команд запуска.
- `StandRunJobDialog.tsx` — форма запуска тестовой заявки (модель, GPU/кол-во/TP по умолчанию из стенда, точность весов/KV, нагрузка, переключатель «Только на этот стенд / В общий пул»).
- `StandRoutingDialog.tsx` — таблица вердиктов из `GET /api/stand/jobs/{id}/routing` (какие стенды подходят, кто первый в очереди, почему остальные отклонены).
- `StandRegistryTab.tsx` — управление Docker Registry и каталогом образов движков (списки + диалоги добавления и удаления).
- `standUtils.ts` — форматирование относительного времени heartbeat, бейджи статусов, генератор команд запуска агента.

---

## 7. Верификация и тестирование

### Бэкенд (JUnit + Mockito / Spring Boot Test)
1. **Юнит/интеграционные тесты `StandServiceTest` и `StandJobRoutingTest`:**
   - создание стенда генерирует уникальный токен, сохраняет SHA-256 хэш, не возвращает хэш наружу;
   - ротация токена аннулирует старый и активирует новый;
   - `GET /next` с персональным токеном обновляет `lastSeenAt` даже при `204`;
   - фильтрация по `targetStandId`, по `modelId` / `supportsAllModels`, по `gpuId` и `gpuCount`;
   - симулятор пропускает заявку, если есть живой подходящий реальный GPU-стенд, и забирает её, если реальный стенд офлайн или на паузе;
   - балансировка: более загруженный стенд уступает свободному живому подходящему соседу;
   - `complete()` создаёт `BenchmarkTest` с `OUR_SERVICE` для реального стенда и `SIMULATOR` для симулятора; чужой стенд получает `403`;
   - legacy `stand.agent.token` продолжает работать как fallback;
   - удаление стенда с `RUNNING` заявкой возвращает `409 Conflict`.
2. Сборка и прогон всех тестов бэкенда (`./mvnw test`).

### Агент (`tools/stand-agent/`)
- Юнит-тесты Python для режима `ENGINE_URL` (discovery `/v1/models`, heartbeat payload, построение команды `vllm bench serve`) и сохранения обратной совместимости `SIMULATORS_FILE`.

### Фронтенд (`frontend/`)
- `npm run typecheck`, `npm run lint`, `npm run build` без ошибок и предупреждений TypeScript/ESLint.
- Ручная проверка сценариев при поднятом бэке и фронте (если запущен локально): создание стенда → получение команды → запуск тестового агента/heartbeat → переход в `ONLINE` → отправка заявки → проверка маршрутизации → получение результата.
