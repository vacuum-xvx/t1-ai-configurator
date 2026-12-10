import type { AiModel } from '@/api-types';

/**
 * Запустится ли движок на стенде под заявку – грубо, но так же, как считает сам vLLM.
 *
 * Это не расчёт кластера (там на веса закладывается запас ×1,2 из настроек), а проверка
 * «влезет ли тест»: веса без запаса, плюс служебная память движка, против доли памяти,
 * которую движок берёт по умолчанию (--gpu-memory-utilization 0.9). Остаток – KV-кэш.
 */

const MEMORY_SHARE = 0.9;
/** Активации, CUDA-графы и прочее служебное движка на одну карту, ГБ. */
const OVERHEAD_GB_PER_CARD = 1.5;

const BYTES: Record<string, number> = {
  BF16: 2,
  FP16: 2,
  FP8: 1,
  INT8: 1,
  INT4: 0.5,
  FP4: 0.5,
};

/** Длина контекста, с которой воркер запускает движок (engine_sizing_args в ssh_executor.py). */
export function engineMaxModelLen(inputTokens: number, outputTokens: number) {
  const need = inputTokens + outputTokens + 512;
  return Math.max(4096, Math.ceil(need / 1024) * 1024);
}

export type EngineMemoryCheck =
  | { kind: 'no-fit'; weightsGb: number; overheadGb: number; availableGb: number }
  | { kind: 'no-start'; kvGb: number; oneRequestGb: number; maxModelLen: number }
  | { kind: 'tight'; kvGb: number; fitRequests: number; concurrency: number };

export function checkEngineMemory(params: {
  model?: AiModel;
  vramGb?: number | null;
  gpuCount: number;
  weightsPrecision: string;
  kvPrecision: string;
  inputTokens: number;
  outputTokens: number;
  concurrency: number;
}): EngineMemoryCheck | null {
  const { model, vramGb, gpuCount, inputTokens, outputTokens, concurrency } = params;
  const weightBytes = BYTES[params.weightsPrecision];
  if (!model?.paramsMrd || !vramGb || !weightBytes || gpuCount < 1) return null;

  const weightsGb = model.paramsMrd * weightBytes;
  const overheadGb = OVERHEAD_GB_PER_CARD * gpuCount;
  const availableGb = vramGb * gpuCount * MEMORY_SHARE;
  if (weightsGb + overheadGb > availableGb) {
    return { kind: 'no-fit', weightsGb, overheadGb, availableGb };
  }

  // Без архитектуры модели KV-кэш не посчитать – проверяем только веса
  const { layersCount, kvHeads, headSize } = model;
  const kvBytes = BYTES[params.kvPrecision];
  if (!layersCount || !kvHeads || !headSize || !kvBytes) return null;

  // При TP больше числа KV-голов головы дублируются на картах – как в расчёте на бэкенде
  const kvGbPerToken = (2 * layersCount * Math.max(kvHeads, gpuCount) * headSize * kvBytes) / 1e9;
  const kvGb = availableGb - weightsGb - overheadGb;
  const maxModelLen = engineMaxModelLen(inputTokens, outputTokens);
  // vLLM не стартует, если KV-кэш не вмещает хотя бы один запрос максимальной длины
  const oneRequestGb = kvGbPerToken * maxModelLen;
  if (kvGb < oneRequestGb) {
    return { kind: 'no-start', kvGb, oneRequestGb, maxModelLen };
  }

  const fitRequests = Math.floor(kvGb / (kvGbPerToken * (inputTokens + outputTokens)));
  if (fitRequests < concurrency) {
    return { kind: 'tight', kvGb, fitRequests, concurrency };
  }
  return null;
}

export function formatGb(value: number) {
  return value.toLocaleString('ru-RU', { maximumFractionDigits: value < 10 ? 1 : 0 });
}
