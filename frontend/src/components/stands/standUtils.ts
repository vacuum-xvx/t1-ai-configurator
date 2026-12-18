import type { Stand } from '@/api-types';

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
  if (stand.isSimulator || !stand.api?.enabled || stand.ssh?.enabled) {
    return null;
  }
  const running = stand.api.discoveredModels ?? [];
  return running.length > 0 ? running : null;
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
