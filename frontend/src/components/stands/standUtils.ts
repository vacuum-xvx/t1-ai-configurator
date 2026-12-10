import type { Stand } from '@/api-types';

const DEFAULT_AGENT_IMAGE =
  'it-camp.innoca.local:5050/ai-configurator-t1/ai-configurator/stand-agent:latest';

function shellQuote(value: string): string {
  return `'${value.replace(/'/g, "'\\''")}'`;
}

export interface StandStatusMeta {
  label: string;
  className: string;
  dotClassName: string;
}

/**
 * Стенд подключён только по адресу движка: сервис не может скачать и запустить другую модель,
 * тест идёт только на той, что уже запущена. Возвращает её (их) или null, если ограничения нет.
 * Пока движок не ответил списком моделей – не знаем, ограничивать нечем.
 */
export function engineOnlyModels(stand: Stand): string[] | null {
  if (stand.isSimulator || !stand.api?.enabled || stand.ssh?.enabled || stand.agentEnabled) {
    return null;
  }
  const running = stand.api.discoveredModels ?? [];
  return running.length > 0 ? running : null;
}

export function defaultApiUrl(): string {
  if (typeof window === 'undefined') return 'http://localhost:8080/api';
  return `${window.location.origin}/api`;
}

export function formatRelativeSeen(iso: string | null | undefined): string {
  if (!iso) return 'никогда';
  const timestamp = Date.parse(iso);
  if (!Number.isFinite(timestamp)) return 'никогда';

  const diffSeconds = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSeconds < 5) return 'только что';
  if (diffSeconds < 60) return `${diffSeconds} сек назад`;

  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) return `${diffMinutes} мин назад`;

  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `${diffHours} ч назад`;

  const diffDays = Math.floor(diffHours / 24);
  return `${diffDays} дн назад`;
}

export function standStatusMeta(
  stand: Pick<Stand, 'status' | 'acceptingJobs' | 'cleanupRequired' | 'gpuBusyReason'>
): StandStatusMeta {
  if (stand.gpuBusyReason) {
    return {
      label: 'Карта занята другой задачей',
      className: 'border-amber-200 bg-amber-50 text-amber-800',
      dotClassName: 'bg-amber-500',
    };
  }
  if (stand.cleanupRequired) {
    return {
      label: 'Восстанавливается после сбоя',
      className: 'border-amber-200 bg-amber-50 text-amber-800',
      dotClassName: 'bg-amber-500 animate-pulse',
    };
  }
  if (stand.status === 'CONNECTING') {
    return {
      label: 'Ожидает подключения',
      className: 'border-sky-200 bg-sky-50 text-sky-800',
      dotClassName: 'bg-sky-500 animate-pulse',
    };
  }
  if (stand.status === 'ONLINE') {
    if (stand.acceptingJobs) {
      return {
        label: 'Онлайн',
        className: 'border-emerald-200 bg-emerald-50 text-emerald-800',
        dotClassName: 'bg-emerald-500',
      };
    }
    return {
      label: 'На паузе',
      className: 'border-amber-200 bg-amber-50 text-amber-800',
      dotClassName: 'bg-amber-500',
    };
  }
  return {
    label: 'Офлайн',
    className: 'border-rose-200 bg-rose-50 text-rose-800',
    dotClassName: 'bg-rose-500',
  };
}

export function buildDockerCommand(
  apiUrl: string,
  token: string,
  engineUrl: string,
  runtime?: string | null,
  agentImage = DEFAULT_AGENT_IMAGE
): string {
  const lines = [
    'docker run -d --name stand-agent --restart unless-stopped --network host',
    `  -e API_URL=${shellQuote(apiUrl.trim())}`,
    `  -e AGENT_TOKEN=${shellQuote(token.trim())}`,
    `  -e HF_HUB_OFFLINE='0'`,
  ];
  if (engineUrl.trim()) {
    lines.push(`  -e ENGINE_URL=${shellQuote(engineUrl.trim())}`);
  }
  if (runtime?.trim()) {
    lines.push(`  -e RUNTIME=${shellQuote(runtime.trim())}`);
  }
  const image = agentImage.trim() || DEFAULT_AGENT_IMAGE;
  lines.push(`  ${/[\s"'\\$`]/.test(image) ? shellQuote(image) : image}`);
  return lines.join(' \\\n');
}

export function buildComposeCommand(
  token: string,
  engineUrl: string,
  runtime?: string | null
): string {
  const env = [`STAND_AGENT_TOKEN=${shellQuote(token.trim())}`];
  const resolvedEngine = engineUrl.trim() || 'http://host.docker.internal:8000';
  env.push(`ENGINE_URL=${shellQuote(resolvedEngine)}`);
  if (runtime?.trim()) {
    env.push(`STAND_RUNTIME=${shellQuote(runtime.trim())}`);
  }
  return `${env.join(' \\\n  ')} \\\n  docker compose --profile stand up -d --build stand-agent`;
}

export function buildK3sCommand(
  apiUrl: string,
  token: string,
  engineUrl: string,
  runtime?: string | null,
  agentImage = DEFAULT_AGENT_IMAGE,
  namespace = 'stand'
): string {
  const image = agentImage.trim() || DEFAULT_AGENT_IMAGE;
  const safeImage = /[\s"'\\$`]/.test(image) ? shellQuote(image) : image;
  const envArgs = [
    `  --env=${shellQuote(`API_URL=${apiUrl.trim()}`)}`,
    `  --env=${shellQuote(`AGENT_TOKEN=${token.trim()}`)}`,
    `  --env='HF_HUB_OFFLINE=0'`,
  ];
  if (engineUrl.trim()) {
    envArgs.push(`  --env=${shellQuote(`ENGINE_URL=${engineUrl.trim()}`)}`);
  }
  if (runtime?.trim()) {
    envArgs.push(`  --env=${shellQuote(`RUNTIME=${runtime.trim()}`)}`);
  }
  return [
    `sudo k3s kubectl -n ${namespace} delete pod stand-agent --ignore-not-found`,
    `sudo k3s kubectl -n ${namespace} run stand-agent --restart=Always \\`,
    `  --image=${safeImage} \\`,
    ...envArgs.map((line, index) => (index < envArgs.length - 1 ? `${line} \\` : line)),
  ].join('\n');
}

export function buildReverseTunnelCommand(
  standHost: string,
  sshUser = 'root',
  sshPort = 22,
  localBackendPort = 8080,
  remotePort = 18080
): string {
  const host = standHost.trim() || '<STAND_HOST>';
  const user = sshUser.trim() || 'root';
  return [
    `# 1. На вашем ПК (за NAT) откройте обратный SSH-туннель к стенду:`,
    `ssh -N -R 127.0.0.1:${remotePort}:127.0.0.1:${localBackendPort} -o ExitOnForwardFailure=yes -p ${sshPort} ${user}@${host}`,
    `# 2. На стенде укажите API_URL=http://127.0.0.1:${remotePort}/api при запуске stand-agent`,
  ].join('\n');
}

const MODEL_PLACEHOLDER = '<HF_MODEL_ID>';

/**
 * Образ по умолчанию – та же версия vLLM, что у бенчмарка в воркере и у движка, который сервис
 * поднимает по SSH. Не latest: иначе стенды в разные дни работают на разных версиях.
 */
export const DEFAULT_ENGINE_IMAGE = 'vllm/vllm-openai:v0.33.0';

function isSglangImage(image: string): boolean {
  return image.toLowerCase().includes('sglang');
}

function isRocmImage(image: string): boolean {
  return image.toLowerCase().includes('rocm');
}

/**
 * Порт движка открыт в сеть, поэтому ключ API: без него GPU стенда может пользоваться кто угодно.
 * Тот же ключ вписывают в поле «API-ключ» стенда – воркер шлёт его в Authorization.
 * vLLM читает ключ из VLLM_API_KEY (в командной строке и ps его не видно), SGLang – из --api-key.
 */
const API_KEY_VAR = '$ENGINE_API_KEY';

/** Команда старта сервера внутри уже запущенного контейнера (арендованный GPU-контейнер без Docker). */
export function buildEngineServeCommand(
  image: string,
  modelHfId?: string | null,
  port = 8000
): string {
  const model = modelHfId?.trim() || MODEL_PLACEHOLDER;
  if (isSglangImage(image)) {
    return `python3 -m sglang.launch_server --model-path ${model} --host 0.0.0.0 --port ${port} --api-key ${API_KEY_VAR}`;
  }
  return `VLLM_API_KEY=${API_KEY_VAR} vllm serve ${model} --host 0.0.0.0 --port ${port}`;
}

/** docker run движка на сервере с GPU и Docker. */
export function buildEngineDockerCommand(
  image: string,
  modelHfId?: string | null,
  port = 8000
): string {
  const model = modelHfId?.trim() || MODEL_PLACEHOLDER;
  const resolvedImage = image.trim() || DEFAULT_ENGINE_IMAGE;
  const sglang = isSglangImage(resolvedImage);
  // AMD (ROCm): устройства ядра напрямую, NVIDIA – через Container Toolkit
  const gpuArgs = isRocmImage(resolvedImage)
    ? '--device=/dev/kfd --device=/dev/dri --group-add video'
    : '--gpus all';
  const lines = [
    `docker run -d --name llm-engine ${gpuArgs} --ipc=host`,
    `  -p ${port}:${port}`,
    '  -v ~/.cache/huggingface:/root/.cache/huggingface',
    '  -e HF_TOKEN=$HF_TOKEN',
    ...(sglang ? [] : [`  -e VLLM_API_KEY=${API_KEY_VAR}`]),
    `  ${resolvedImage}`,
  ];
  if (sglang) {
    lines.push(
      `  python3 -m sglang.launch_server --model-path ${model} --host 0.0.0.0 --port ${port} --api-key ${API_KEY_VAR}`
    );
  } else {
    // Точка входа образа vLLM – «vllm serve»: модель передаётся первым аргументом
    lines.push(`  ${model} --port ${port}`);
  }
  return lines.join(' \\\n');
}
