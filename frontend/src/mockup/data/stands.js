// Стартовые данные раздела «Стенды»:
// - Подключённые реестры образов (наш корпоративный GitLab Registry Т1 + внешние / пользовательские)
// - Каталог образов движков инференса и агента стенда
// - Подключённые стенды (k3s симулятор, физический GPU-кластер по SSH, тестовый узел)

export const initialRegistries = [
  {
    id: 'reg-t1',
    name: 'GitLab Container Registry Т1 (наш)',
    domain: 'it-camp.innoca.local:5050/ai-configurator-t1',
    username: 'deploy-token-t1',
    secretName: 'registry',
    builtIn: true,
    status: 'online',
    latencyMs: 11,
    note: 'Основной реестр команды: образы stand-agent и проверенные сборки движков инференса',
  },
  {
    id: 'reg-ghcr',
    name: 'GitHub Container Registry (зеркало llm-d)',
    domain: 'ghcr.io/llm-d',
    username: 'anonymous',
    secretName: 'public',
    builtIn: true,
    status: 'online',
    latencyMs: 38,
    note: 'Публичные образы симулятора llm-d-inference-sim с фиксацией по sha256-дайджесту',
  },
];

export const initialEngineImages = [
  {
    id: 'eng-sim-120',
    name: 'llm-d-inference-sim',
    tag: 'v1.2.0',
    registryId: 'reg-t1',
    registryDomain: 'it-camp.innoca.local:5050/ai-configurator-t1',
    fullImage: 'it-camp.innoca.local:5050/ai-configurator-t1/engines/llm-d-inference-sim:v1.2.0',
    digest: 'sha256:9992453829c0dea8d120b8e0322bb0e4',
    kind: 'sim',
    arch: 'CPU · x86_64 (без GPU)',
    size: '340 МБ',
    summary: 'OpenAI-совместимый симулятор инференса с расчётом TTFT / TPOT / ITL под нагрузкой',
  },
  {
    id: 'eng-vllm-cuda',
    name: 'vllm-openai',
    tag: 'v0.11.2-cuda12.4',
    registryId: 'reg-t1',
    registryDomain: 'it-camp.innoca.local:5050/ai-configurator-t1',
    fullImage: 'it-camp.innoca.local:5050/ai-configurator-t1/engines/vllm-openai:v0.11.2-cuda12.4',
    digest: 'sha256:4a81f02d17be901c7c4190ab23ef8102',
    kind: 'gpu',
    arch: 'NVIDIA H200 / H100 / A100 / L40S',
    size: '6,4 ГБ',
    summary: 'Промышленный движок vLLM (PagedAttention, FP8 / BF16 / INT4, Tensor Parallelism)',
  },
  {
    id: 'eng-sglang',
    name: 'sglang-runtime',
    tag: 'v0.4.3-cu124',
    registryId: 'reg-t1',
    registryDomain: 'it-camp.innoca.local:5050/ai-configurator-t1',
    fullImage: 'it-camp.innoca.local:5050/ai-configurator-t1/engines/sglang-runtime:v0.4.3-cu124',
    digest: 'sha256:7c19b83e05fd114a9930be7124ad5519',
    kind: 'gpu',
    arch: 'NVIDIA H200 / H100 / B200',
    size: '5,8 ГБ',
    summary:
      'Высокопроизводительный рантайм SGLang с RadixAttention для MoE-моделей (Qwen3, DeepSeek)',
  },
  {
    id: 'eng-metax',
    name: 'vllm-metax-maca',
    tag: 'v0.9.4-maca2.26',
    registryId: 'reg-t1',
    registryDomain: 'it-camp.innoca.local:5050/ai-configurator-t1',
    fullImage:
      'it-camp.innoca.local:5050/ai-configurator-t1/engines/vllm-metax-maca:v0.9.4-maca2.26',
    digest: 'sha256:1e90d44a88bc320f62d10a44fe89120c',
    kind: 'gpu',
    arch: 'MetaX C500 64 ГБ (MACA SDK)',
    size: '7,1 ГБ',
    summary: 'Адаптированный образ движка vLLM под ускорители MetaX C500 с поддержкой BF16 / INT8',
  },
  {
    id: 'eng-mindie',
    name: 'mindie-service',
    tag: 'v1.0.RC3-cann8',
    registryId: 'reg-t1',
    registryDomain: 'it-camp.innoca.local:5050/ai-configurator-t1',
    fullImage: 'it-camp.innoca.local:5050/ai-configurator-t1/engines/mindie-service:v1.0.RC3-cann8',
    digest: 'sha256:8f22c61b90ae771dc0394ab118fa309e',
    kind: 'gpu',
    arch: 'Huawei Ascend 910B 64 ГБ',
    size: '8,2 ГБ',
    summary:
      'Сервер инференса Huawei MindIE со стеком CANN 8.0 и совместимым эндпоинтом /v1/chat/completions',
  },
  {
    id: 'eng-vllm-cpu',
    name: 'vllm-openai-cpu',
    tag: 'v0.33.0',
    registryId: 'reg-t1',
    registryDomain: 'it-camp.innoca.local:5050/ai-configurator-t1',
    fullImage: 'it-camp.innoca.local:5050/ai-configurator-t1/ai-configurator/stand-agent:9f3c2ab',
    digest: 'sha256:5b77e12c33fa9801d4402a9bc1170e4a',
    kind: 'agent',
    arch: 'x86_64 · встроен в stand-agent',
    size: '1,7 ГБ',
    summary:
      'Базовый образ агента стенда: Python 3.12 + клиент нагрузочного тестирования vllm bench serve',
  },
];

export const initialStands = [
  {
    id: 'stand-k3s-main',
    name: 'it-camp-5 · k3s stand',
    subtitle: 'Основной стенд симуляции кластера Т1',
    host: 'it-camp-5.innoca.local',
    mode: 'k3s',
    modeLabel: 'k3s · ns stand',
    env: 'dev',
    apiUrl: 'http://backend.dev:8080/api',
    hardware: 'Виртуальный узел 4 vCPU · 16 ГБ RAM',
    gpuShort: 'CPU Симулятор',
    status: 'active',
    acceptingJobs: true,
    agentVersion: 'stand-agent:9f3c2ab',
    engineImage: 'it-camp.innoca.local:5050/ai-configurator-t1/engines/llm-d-inference-sim:v1.2.0',
    engineShort: 'llm-d-inference-sim:v1.2.0',
    engines: [
      {
        fullImage:
          'it-camp.innoca.local:5050/ai-configurator-t1/engines/llm-d-inference-sim:v1.2.0',
        short: 'llm-d-inference-sim:v1.2.0',
      },
    ],
    registryDomain: 'it-camp.innoca.local:5050',
    registryUser: 'deploy-token-t1',
    models: ['Llama-3.1-8B-Instruct', 'Qwen3-30B-A3B'],
    latencyMs: 9,
    lastPoll: '4 с назад',
    jobsDone: 27,
    jobsFailed: 1,
    metricsPort: 9100,
    tokenPreview: 'stnd_t1_8f92••••••••4c1a',
    logs: [
      '19:38:12 агент запущен: API http://backend.dev:8080/api, модели ["meta-llama/Llama-3.1-8B-Instruct", "Qwen/Qwen3-30B-A3B"], метрики на :9100/metrics',
      '19:39:04 заявка 13: запускаю vllm bench serve --backend openai-chat --base-url http://sim-qwen3-30b.stand:8000 --max-concurrency 16',
      '19:39:38 заявка 13: TTFT p50 174.2 ms, TPOT p50 19.80 ms, сервер ответил 200 {"testId": 27}',
      '19:40:40 GET /api/stand/jobs/next → 204 No Content (ожидание новых заявок, опрос каждые 10 с)',
    ],
  },
  {
    id: 'stand-h200-lab',
    name: 'gpu-lab-h200 · Лаборатория Т1',
    subtitle: 'Физический GPU-стенд подтверждения перцентилей',
    host: '10.24.18.42',
    mode: 'ssh',
    modeLabel: 'SSH автоустановка · Docker',
    env: 'dev',
    apiUrl: 'https://dev.it-camp-5/api',
    hardware: '2× NVIDIA H200 SXM 141 ГБ · NVLink',
    gpuShort: '2× H200 141 ГБ',
    status: 'active',
    acceptingJobs: true,
    agentVersion: 'stand-agent:9f3c2ab',
    engineImage:
      'it-camp.innoca.local:5050/ai-configurator-t1/engines/vllm-openai:v0.11.2-cuda12.4',
    engineShort: 'vllm-openai:v0.11.2-cuda12.4',
    engines: [
      {
        fullImage:
          'it-camp.innoca.local:5050/ai-configurator-t1/engines/vllm-openai:v0.11.2-cuda12.4',
        short: 'vllm-openai:v0.11.2-cuda12.4',
      },
      {
        fullImage:
          'it-camp.innoca.local:5050/ai-configurator-t1/engines/sglang-runtime:v0.4.3-cu124',
        short: 'sglang-runtime:v0.4.3-cu124',
      },
    ],
    registryDomain: 'it-camp.innoca.local:5050',
    registryUser: 'deploy-token-t1',
    models: ['Llama 3.3 70B Instruct', 'Qwen 2.5 72B'],
    latencyMs: 16,
    lastPoll: '6 с назад',
    jobsDone: 14,
    jobsFailed: 0,
    metricsPort: 9100,
    tokenPreview: 'stnd_t1_3a10••••••••9e7b',
    logs: [
      '19:35:10 подключён через SSH-установщик: обнаружены 2× NVIDIA H200 (Driver 560.35, CUDA 12.4)',
      '19:35:29 docker pull it-camp.innoca.local:5050/ai-configurator-t1/engines/vllm-openai:v0.11.2-cuda12.4 → Ready (:8000)',
      '19:36:14 заявка 12: TTFT p50 162.4 ms, TPOT p50 18.10 ms, сервер ответил 200 {"testId": 26}',
      '19:40:42 GET /api/stand/jobs/next → 204 No Content (готов к приёму заявок)',
    ],
  },
  {
    id: 'stand-metax-node',
    name: 'metax-node-03 · Тестовый сегмент',
    subtitle: 'Партнёрский сервер для валидации альтернативных GPU',
    host: '10.24.21.109',
    mode: 'manual',
    modeLabel: 'Ручная установка · Docker',
    env: 'dev',
    apiUrl: 'https://dev.it-camp-5/api',
    hardware: '4× MetaX C500 64 ГБ · PCIe 5.0',
    gpuShort: '4× MetaX C500',
    status: 'offline',
    acceptingJobs: false,
    agentVersion: 'stand-agent:8a110cd',
    engineImage:
      'it-camp.innoca.local:5050/ai-configurator-t1/engines/vllm-metax-maca:v0.9.4-maca2.26',
    engineShort: 'vllm-metax-maca:v0.9.4-maca2.26',
    engines: [
      {
        fullImage:
          'it-camp.innoca.local:5050/ai-configurator-t1/engines/vllm-metax-maca:v0.9.4-maca2.26',
        short: 'vllm-metax-maca:v0.9.4-maca2.26',
      },
    ],
    registryDomain: 'it-camp.innoca.local:5050',
    registryUser: 'deploy-token-t1',
    models: ['Llama 3.3 70B Instruct'],
    latencyMs: null,
    lastPoll: '38 мин назад',
    jobsDone: 5,
    jobsFailed: 1,
    metricsPort: 9100,
    tokenPreview: 'stnd_t1_c471••••••••02df',
    logs: [
      '18:59:11 агент запущен: API https://dev.it-camp-5/api, модели ["Llama 3.3 70B Instruct"]',
      '19:02:45 получен сигнал SIGTERM на узле 10.24.21.109 (плановая перезагрузка драйвера MACA)',
      '19:02:46 контейнер stand-agent остановлен — стенд временно выведен из пула заявок',
    ],
  },
];

// Диагностика частых состояний агента (из реального эксплуатационного разбора Д2.7)
export const AGENT_DIAGNOSTICS = [
  {
    symptom: 'API ответил 401 в логах агента',
    cause: 'Различаются токены в Secret stand-agent-token у агента и бэкенда',
    fix: 'Сгенерировать новый токен в мастере ниже и обновить переменную AGENT_TOKEN',
  },
  {
    symptom: 'ImagePullBackOff / unauthorized',
    cause: 'Не создан секрет registry или истёк deploy-токен приватного реестра',
    fix: 'Проверить логин, пароль и домен Registry во вкладке «Образы движков и Registry»',
  },
  {
    symptom: 'модель не развёрнута на стенде: <hfId>',
    cause: 'В ConfigMap simulators.json нет маршрута до контейнера движка (:8000)',
    fix: 'Добавить модель в список обслуживаемых моделей стенда и перезапустить под',
  },
  {
    symptom: 'сервер ответил 409 при отправке отчёта',
    cause: 'Нагрузочный прогон vllm bench длился дольше лимита RUN_TIMEOUT (15 мин)',
    fix: 'Уменьшить число сессий (--max-concurrency) или проверить отклик движка :8000/health',
  },
];
