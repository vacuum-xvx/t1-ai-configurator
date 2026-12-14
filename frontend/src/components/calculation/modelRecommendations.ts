import type { AiModel } from '@/api-types';
import { parseWeightVariants } from '@/lib/weightVariants';
import type { workloadPresets } from './workloads';

export type Task = (typeof workloadPresets)[number]['task'];
export type TierGrade = 'S' | 'A' | 'B' | 'C';

export interface RankedModel {
  model: AiModel;
  tier: TierGrade;
  score: number;
  summary: string;
  factors: string[];
  isMoE: boolean;
  isMultimodal: boolean;
  estimatedMinVramGb: number | null;
  bestPrecision: string | null;
  kvPer1kTokensMb: number | null;
  contextFits: boolean;
  fitsVram: boolean | null;
}

const BYTES_PER_PARAM: Record<string, number> = {
  NVFP4: 0.5,
  FP4: 0.5,
  INT4: 0.5,
  FP8: 1.0,
  INT8: 1.0,
  BF16: 2.0,
  FP16: 2.0,
};

const PRECISION_ORDER = ['NVFP4', 'FP4', 'INT4', 'FP8', 'INT8', 'BF16', 'FP16'];
const WEIGHTS_RESERVE = 1.2;

type ModelFeatures = {
  params: number | null;
  activeParams: number | null;
  isMoE: boolean;
  isMultimodal: boolean;
  bestPrecision: string | null;
  hasCompactQuant: boolean;
  estimatedMinVramGb: number | null;
  kvPer1kTokensMb: number | null;
  maxContext: number | null;
  isCoder: boolean;
  isFlagshipFamily: boolean;
};

function clampScore(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)));
}

function extractFeatures(model: AiModel): ModelFeatures {
  const params = model.paramsMrd != null && model.paramsMrd > 0 ? model.paramsMrd : null;
  const rawActive =
    model.activeParamsMrd != null && model.activeParamsMrd > 0 ? model.activeParamsMrd : params;
  const activeParams =
    params != null && rawActive != null ? Math.min(params, rawActive) : rawActive;
  const isMoE = params != null && activeParams != null && activeParams < params * 0.85;

  const variants = parseWeightVariants(model.precisions, model.quantizationMethod);
  const precisions = variants.map((v) => v.precision.toUpperCase());
  const bestPrecision =
    PRECISION_ORDER.find((p) => precisions.includes(p)) ??
    (precisions[0] || (params != null ? 'BF16' : null));
  const hasCompactQuant = precisions.some((p) =>
    ['NVFP4', 'FP4', 'INT4', 'FP8', 'INT8'].includes(p)
  );

  const bytesPerParam = bestPrecision ? (BYTES_PER_PARAM[bestPrecision] ?? 2.0) : 2.0;
  const estimatedMinVramGb =
    params != null ? Math.round(params * bytesPerParam * WEIGHTS_RESERVE * 10) / 10 : null;

  const kvPer1kTokensMb =
    model.layersCount && model.kvHeads && model.headSize
      ? Math.round(
          ((2 * model.layersCount * model.kvHeads * model.headSize * 2) / (1024 * 1024)) *
            1000 *
            10
        ) / 10
      : null;

  const modality = (model.modality ?? '').toLowerCase();
  const isMultimodal =
    modality.includes('изображ') ||
    modality.includes('image') ||
    modality.includes('vision') ||
    modality.includes('видео') ||
    modality.includes('video') ||
    /-vl\b/i.test(model.name);

  const nameId = `${model.name} ${model.hfId ?? ''}`;
  const isCoder = /coder|code|starcoder|codestral|devstral/i.test(nameId);
  const isFlagshipFamily = /deepseek|glm-5|qwen3|gemma-4|llama-3\.3|r1/i.test(nameId);

  return {
    params,
    activeParams,
    isMoE,
    isMultimodal,
    bestPrecision,
    hasCompactQuant,
    estimatedMinVramGb,
    kvPer1kTokensMb,
    maxContext: model.maxContextTokens ?? null,
    isCoder,
    isFlagshipFamily,
  };
}

function kvEfficiencyScore(kvPer1kMb: number | null, maxBonus: number): number {
  if (kvPer1kMb == null) return Math.round(maxBonus * 0.45);
  if (kvPer1kMb <= 40) return maxBonus;
  if (kvPer1kMb <= 90) return Math.round(maxBonus * 0.78);
  if (kvPer1kMb <= 160) return Math.round(maxBonus * 0.52);
  if (kvPer1kMb <= 280) return Math.round(maxBonus * 0.25);
  return 0;
}

function contextBonus(maxContext: number | null, task: Task): number {
  if (maxContext == null) return 8;
  if (task === 'rag') {
    if (maxContext >= 256_000) return 34;
    if (maxContext >= 128_000) return 24;
    if (maxContext >= 64_000) return 16;
    if (maxContext >= 32_000) return 10;
    return 0;
  }
  if (maxContext >= 128_000) return 14;
  if (maxContext >= 32_000) return 10;
  if (maxContext >= 8_192) return 5;
  return 0;
}

function scoreModelForTask(
  f: ModelFeatures,
  task: Task,
  contextFits: boolean
): { score: number; summary: string; factors: string[] } {
  const params = f.params ?? 0;
  const active = f.activeParams ?? params;
  const factors: string[] = [];
  let score = 20;

  if (task === 'assistant') {
    // Баланс качества (20–100B или MoE) и экономичности для 100 одновременных сессий.
    if (f.isMoE && active <= 25 && params >= 25) {
      score += 36;
      factors.push(`MoE-архитектура: ${params}B знаний при ${active}B активных на токен`);
    } else if (params >= 25 && params <= 90) {
      score += 34;
      factors.push(`Оптимальный класс ${params}B для корпоративного ассистента`);
    } else if (params >= 7 && params < 25) {
      score += 24;
      factors.push(`Компактная модель ${params}B – невысокая стоимость кластера`);
    } else if (params > 90) {
      score += 26;
      factors.push(`Флагманский масштаб ${params}B для сложных рассуждений`);
    }

    const kvPts = kvEfficiencyScore(f.kvPer1kTokensMb, 20);
    score += kvPts;
    if (f.kvPer1kTokensMb != null) {
      factors.push(
        `KV-кэш ${f.kvPer1kTokensMb} МБ на 1K токенов (важно при 100 сессиях)`
      );
    }

    score += contextBonus(f.maxContext, task);
    if (f.hasCompactQuant) {
      score += 8;
      factors.push(`Поддержка компактных форматов (${f.bestPrecision})`);
    }
    if (f.isMultimodal) {
      score += 4;
      factors.push('Мультимодальность: работает с изображениями и документами');
    }

    const summary = f.isMoE
      ? `Быстрый MoE (${active}B акт. из ${params}B) – сильный баланс качества и стоимости`
      : params >= 25
        ? 'Сбалансированный класс для инструкций, RAG и вызова инструментов'
        : 'Компактный вариант с минимальными требованиями к VRAM';
    return {
      score: clampScore(contextFits ? score : Math.min(score - 45, 35)),
      summary,
      factors,
    };
  }

  if (task === 'chat') {
    // Приоритет: минимальная задержка (TTFT/TPOT) и компактность при 10 RPS.
    if (active > 0 && active <= 9) {
      score += 42;
      factors.push(
        f.isMoE
          ? `Всего ${active}B активных параметров (MoE) – высокая скорость отклика`
          : `Компактные ${active}B параметров – низкие TTFT и TPOT`
      );
    } else if (active <= 24) {
      score += 30;
      factors.push(`${active}B активных параметров – хороший баланс скорости и качества`);
    } else if (active <= 40) {
      score += 20;
      factors.push(`${active}B активных параметров – выше задержка, но богаче ответы`);
    } else {
      score += 8;
      factors.push(`Тяжёлая модель (${active}B акт.) избыточна для короткого чата`);
    }

    if (f.estimatedMinVramGb != null) {
      if (f.estimatedMinVramGb <= 24) {
        score += 18;
        factors.push(`От ~${f.estimatedMinVramGb} ГБ VRAM – помещается на 1 GPU`);
      } else if (f.estimatedMinVramGb <= 60) {
        score += 11;
        factors.push(`От ~${f.estimatedMinVramGb} ГБ VRAM – компактное размещение`);
      } else {
        factors.push(`Требует от ~${f.estimatedMinVramGb} ГБ VRAM под веса`);
      }
    }

    score += kvEfficiencyScore(f.kvPer1kTokensMb, 10);
    if (f.hasCompactQuant) {
      score += 10;
      factors.push(`Есть квантование ${f.bestPrecision} для ускорения генерации`);
    }

    const summary =
      active <= 9
        ? 'Минимальная задержка и низкая цена за токен для живых диалогов'
        : active <= 35
          ? 'Уверенные диалоги и сложные уточнения без кратного роста кластера'
          : 'Тяжёлый флагман – оправдан только для сложных экспертных консультаций';
    return {
      score: clampScore(contextFits ? score : Math.min(score - 45, 35)),
      summary,
      factors,
    };
  }

  if (task === 'rag') {
    // Приоритет: длинный контекст, компактный KV-кэш на длинных документах и мультимодальность.
    const ctxPts = contextBonus(f.maxContext, 'rag');
    score += ctxPts;
    if (f.maxContext != null) {
      factors.push(`Контекст ${Math.round(f.maxContext / 1024)}K токенов для длинных документов`);
    }

    const kvPts = kvEfficiencyScore(f.kvPer1kTokensMb, 24);
    score += kvPts;
    if (f.kvPer1kTokensMb != null) {
      factors.push(`GQA KV-кэш ${f.kvPer1kTokensMb} МБ / 1K ток. – экономит память на контексте`);
    }

    if (f.isMultimodal) {
      score += 12;
      factors.push('Поддержка изображений – распознаёт сканы, схемы и таблицы');
    }

    if (params >= 25) {
      score += 12;
      factors.push(`Объём ${params}B помогает точнее сопоставлять факты из фрагментов`);
    } else if (params >= 7) {
      score += 6;
    }

    const summary = f.isMultimodal
      ? 'Длинный контекст и зрение для PDF, сканов и таблиц'
      : (f.maxContext ?? 0) >= 128_000
        ? 'Длинное окно контекста и экономный KV-кэш для больших баз знаний'
        : 'Подходит для коротких выдержек при ограниченной длине фрагментов';
    return {
      score: clampScore(contextFits ? score : Math.min(score - 45, 35)),
      summary,
      factors,
    };
  }

  if (task === 'code') {
    // Приоритет: специализация на коде и высокая глубина рассуждений (крупные модели / флагманские MoE).
    if (f.isCoder) {
      score += 34;
      factors.push('Специализированная модель для генерации и рефакторинга кода');
    } else if (f.isMoE && params >= 100) {
      score += 38;
      factors.push(`Крупный MoE ${params}B (${active}B акт.) – высокий уровень логики и кода`);
    } else if (params >= 65) {
      score += 34;
      factors.push(`Крупная модель ${params}B для сложных архитектурных задач`);
    } else if (params >= 27) {
      score += 30;
      factors.push(`Класс ${params}B – уверенная генерация кода и анализ ошибок`);
    } else if (params >= 7) {
      score += 18;
      factors.push(`Компактная модель ${params}B для простых подсказок и сниппетов`);
    }

    if (f.isFlagshipFamily) {
      score += 12;
      factors.push('Актуальное поколение с сильными навыками рассуждения');
    }
    score += contextBonus(f.maxContext, 'code');
    if (f.hasCompactQuant) {
      score += 6;
      factors.push(`Поддержка ${f.bestPrecision} снижает порог по VRAM`);
    }
    if (f.maxContext != null) {
      factors.push(`Окно ${Math.round(f.maxContext / 1024)}K токенов вмещает файлы и диффы`);
    }

    const summary = f.isCoder
      ? 'Специализация на коде, исправлении ошибок и тестах'
      : params >= 100
        ? 'Максимальное качество рассуждений для сложного кода и архитектуры'
        : params >= 27
          ? 'Сильный баланс интеллекта и затрат для code review и генерации'
          : 'Компактная модель для локальных подсказок и коротких фрагментов';
    return {
      score: clampScore(contextFits ? score : Math.min(score - 45, 35)),
      summary,
      factors,
    };
  }

  // batch: максимальный throughput и минимальная цена при 128 одновременных сессиях.
  if (active > 0 && active <= 9) {
    score += 34;
    factors.push(`${active}B активных параметров – максимальная пропускная способность`);
  } else if (active <= 25) {
    score += 24;
    factors.push(`${active}B активных параметров – умеренный бюджет вычислений`);
  } else {
    score += 10;
    factors.push(`${active}B активных параметров – ниже throughput на 128 сессиях`);
  }

  const kvPts = kvEfficiencyScore(f.kvPer1kTokensMb, 24);
  score += kvPts;
  if (f.kvPer1kTokensMb != null) {
    factors.push(`KV-кэш ${f.kvPer1kTokensMb} МБ / 1K ток. критичен при батче в 128 сессий`);
  }

  if (f.estimatedMinVramGb != null && f.estimatedMinVramGb <= 45) {
    score += 12;
    factors.push(`Компактные веса (~${f.estimatedMinVramGb} ГБ) – больше реплик на сервер`);
  }
  if (f.hasCompactQuant) {
    score += 10;
    factors.push(`Поддержка ${f.bestPrecision} увеличивает batch-throughput`);
  }

  const summary =
    active <= 9 && (f.kvPer1kTokensMb == null || f.kvPer1kTokensMb <= 140)
      ? 'Высокий throughput и экономный KV-кэш при 128 параллельных сессиях'
      : 'Подходит для потокового извлечения данных при повышенных требованиях к точности';
  return {
    score: clampScore(contextFits ? score : Math.min(score - 45, 35)),
    summary,
    factors,
  };
}

function assignTier(score: number, contextFits: boolean, sCount: number): TierGrade {
  if (!contextFits) return 'C';
  if (score >= 78 && sCount < 2) return 'S';
  if (score >= 66) return 'A';
  if (score >= 52) return 'B';
  return 'C';
}

export function rankCatalogModels(
  models: AiModel[],
  task: Task,
  options: { requiredContext: number; availableVramGb?: number }
): RankedModel[] {
  const { requiredContext, availableVramGb } = options;

  const preliminary = models.map((model) => {
    const f = extractFeatures(model);
    const contextFits =
      !Number.isFinite(requiredContext) ||
      requiredContext <= 0 ||
      f.maxContext == null ||
      f.maxContext >= requiredContext;
    const { score, summary, factors } = scoreModelForTask(f, task, contextFits);
    const fitsVram =
      availableVramGb != null && f.estimatedMinVramGb != null
        ? f.estimatedMinVramGb <= availableVramGb
        : null;

    if (!contextFits && f.maxContext != null) {
      factors.unshift(
        `Контекста модели (${f.maxContext.toLocaleString('ru-RU')}) меньше нагрузки (${requiredContext.toLocaleString('ru-RU')})`
      );
    }

    return {
      item: {
        model,
        score,
        summary,
        factors: factors.slice(0, 4),
        isMoE: f.isMoE,
        isMultimodal: f.isMultimodal,
        estimatedMinVramGb: f.estimatedMinVramGb,
        bestPrecision: f.bestPrecision,
        kvPer1kTokensMb: f.kvPer1kTokensMb,
        contextFits,
        fitsVram,
      },
      activeOrder: f.activeParams ?? f.params ?? Number.POSITIVE_INFINITY,
    };
  });

  preliminary.sort(
    (a, b) =>
      Number(b.item.contextFits) - Number(a.item.contextFits) ||
      b.item.score - a.item.score ||
      a.activeOrder - b.activeOrder
  );

  let sCount = 0;
  return preliminary.map(({ item }) => {
    const tier = assignTier(item.score, item.contextFits, sCount);
    if (tier === 'S') sCount += 1;
    return { ...item, tier };
  });
}

// ---------- Мировой топ open-weights (OpenRouter + Artificial Analysis) ----------

const OPENROUTER_MODELS_URL = 'https://openrouter.ai/api/v1/models';

export interface GlobalOpenModel {
  hfId: string;
  hfShortName: string;
  displayName: string;
  provider: string;
  contextLength: number | null;
  isMultimodal: boolean;
  hasTools: boolean;
  hasStructuredOutputs: boolean;
  hasReasoning: boolean;
  mandatoryReasoning: boolean;
  pricePerMOutputUsd: number | null;
  intelligenceIndex: number;
  codingIndex: number | null;
  engineeringIndex: number | null;
  strategyIndex: number | null;
  legalIndex: number | null;
  opennessIndex: number | null;
  paramsHintB: number | null;
  activeHintB: number | null;
}

export interface RankedGlobalModel extends GlobalOpenModel {
  tier: TierGrade;
  score: number;
  summary: string;
  factors: string[];
  contextFits: boolean;
  catalogModel?: AiModel;
}

interface OpenRouterRawModel {
  id?: string;
  name?: string;
  hugging_face_id?: string | null;
  is_open_weight?: boolean;
  context_length?: number | null;
  architecture?: {
    input_modalities?: string[];
  };
  pricing?: {
    completion?: string;
  };
  supported_parameters?: string[];
  reasoning?: {
    mandatory?: boolean;
  };
  benchmarks?: {
    artificial_analysis?: {
      intelligence_index?: number | null;
      coding_index?: number | null;
      engineering_index?: number | null;
      strategy_and_ops_index?: number | null;
      legal_index?: number | null;
      openness_index?: number | null;
    };
  };
}

let cachedGlobalModels: GlobalOpenModel[] | null = null;
let inflightGlobalFetch: Promise<GlobalOpenModel[]> | null = null;

function normalizeModelToken(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function parseGlobalModels(rawList: OpenRouterRawModel[]): GlobalOpenModel[] {
  const byHfId = new Map<string, GlobalOpenModel>();

  for (const raw of rawList) {
    if (!raw.is_open_weight) continue;
    const hfId = raw.hugging_face_id?.trim();
    if (!hfId || !hfId.includes('/')) continue;
    if (raw.id && /:(free|tee|exacto|nitro)$/i.test(raw.id)) continue;

    const aa = raw.benchmarks?.artificial_analysis;
    const intelligenceIndex = aa?.intelligence_index;
    if (intelligenceIndex == null || !Number.isFinite(intelligenceIndex)) continue;

    const hfShortName = hfId.split('/').slice(1).join('/');
    const provider = hfId.split('/')[0];
    const displayName = raw.name?.replace(/^[^:]+:\s*/, '').trim() || hfShortName;

    const paramsRaw = raw.pricing?.completion != null ? Number(raw.pricing.completion) : NaN;
    const pricePerMOutputUsd =
      Number.isFinite(paramsRaw) && paramsRaw >= 0 ? Math.round(paramsRaw * 1_000_000 * 100) / 100 : null;

    const sizeMatch = /(\d+(?:\.\d+)?)\s*[bB]\b/.exec(hfShortName);
    const activeMatch = /-A(\d+(?:\.\d+)?)B\b/i.exec(hfShortName);
    const inputModalities = raw.architecture?.input_modalities ?? [];
    const params = raw.supported_parameters ?? [];

    const item: GlobalOpenModel = {
      hfId,
      hfShortName,
      displayName,
      provider,
      contextLength: raw.context_length ?? null,
      isMultimodal: inputModalities.includes('image') || inputModalities.includes('video'),
      hasTools: params.includes('tools'),
      hasStructuredOutputs: params.includes('structured_outputs'),
      hasReasoning: params.includes('reasoning'),
      mandatoryReasoning: Boolean(raw.reasoning?.mandatory),
      pricePerMOutputUsd,
      intelligenceIndex,
      codingIndex: aa?.coding_index ?? null,
      engineeringIndex: aa?.engineering_index ?? null,
      strategyIndex: aa?.strategy_and_ops_index ?? null,
      legalIndex: aa?.legal_index ?? null,
      opennessIndex: aa?.openness_index ?? null,
      paramsHintB: sizeMatch ? Number(sizeMatch[1]) : null,
      activeHintB: activeMatch ? Number(activeMatch[1]) : null,
    };

    const key = hfId.toLowerCase();
    const prev = byHfId.get(key);
    if (
      !prev ||
      item.intelligenceIndex > prev.intelligenceIndex ||
      (item.intelligenceIndex === prev.intelligenceIndex &&
        (item.pricePerMOutputUsd ?? 999) < (prev.pricePerMOutputUsd ?? 999))
    ) {
      byHfId.set(key, item);
    }
  }

  return [...byHfId.values()].sort((a, b) => b.intelligenceIndex - a.intelligenceIndex);
}

export async function fetchGlobalOpenSourceModels(
  signal?: AbortSignal
): Promise<GlobalOpenModel[]> {
  if (cachedGlobalModels) return cachedGlobalModels;

  if (!inflightGlobalFetch) {
    inflightGlobalFetch = (async () => {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 12_000);
      const onParentAbort = () => controller.abort();
      signal?.addEventListener('abort', onParentAbort, { once: true });

      try {
        const response = await fetch(OPENROUTER_MODELS_URL, { signal: controller.signal });
        if (!response.ok) {
          throw new Error(`OpenRouter: HTTP ${response.status}`);
        }
        const payload = (await response.json()) as { data?: OpenRouterRawModel[] };
        const parsed = parseGlobalModels(payload.data ?? []);
        if (parsed.length) cachedGlobalModels = parsed;
        return parsed;
      } finally {
        clearTimeout(timeout);
        signal?.removeEventListener('abort', onParentAbort);
        inflightGlobalFetch = null;
      }
    })();
  }

  return inflightGlobalFetch;
}

function scoreGlobalModelForTask(
  m: GlobalOpenModel,
  task: Task,
  maxIntel: number,
  contextFits: boolean
): { score: number; summary: string; factors: string[] } {
  const normIntel = maxIntel > 0 ? (m.intelligenceIndex / maxIntel) * 55 : 0;
  const factors: string[] = [`Artificial Analysis Intelligence: ${m.intelligenceIndex}`];
  let score = 15 + normIntel;

  const isCompactTier =
    (m.pricePerMOutputUsd != null && m.pricePerMOutputUsd <= 0.6) ||
    /flash|mini|nano|small|8b|9b|14b|27b|30b|35b/i.test(m.hfShortName);

  if (task === 'assistant') {
    if (m.strategyIndex != null) {
      score += Math.min(12, m.strategyIndex * 0.22);
      factors.push(`Strategy & Ops: ${m.strategyIndex}`);
    }
    if (m.hasTools) {
      score += 8;
      factors.push('Вызов инструментов (tools / function calling)');
    }
    if (m.hasStructuredOutputs) score += 5;
    if (m.isMultimodal) {
      score += 5;
      factors.push('Мультимодальный ввод (изображения/видео)');
    }
    if ((m.contextLength ?? 0) >= 128_000) score += 5;

    const summary = m.hasTools
      ? `Интеллект AA ${m.intelligenceIndex}, поддержка tools и длинного контекста`
      : `Универсальный open-weights лидер с индексом AA ${m.intelligenceIndex}`;
    return {
      score: clampScore(contextFits ? score : Math.min(score - 45, 35)),
      summary,
      factors,
    };
  }

  if (task === 'chat') {
    const costPts =
      m.pricePerMOutputUsd == null
        ? 8
        : m.pricePerMOutputUsd <= 0.35
          ? 24
          : m.pricePerMOutputUsd <= 1.0
            ? 16
            : m.pricePerMOutputUsd <= 3.0
              ? 8
              : 0;
    score += costPts;
    if (!m.mandatoryReasoning) {
      score += 8;
      factors.push('Быстрый ответ без обязательного chain-of-thought');
    }
    if (m.pricePerMOutputUsd != null) {
      factors.push(`Класс стоимости: ~$${m.pricePerMOutputUsd}/1M вых. токенов`);
    }
    if (m.isMultimodal) score += 3;

    const summary = isCompactTier
      ? `Быстрая и экономичная модель для диалогов (AA ${m.intelligenceIndex})`
      : `Максимальное качество диалога (AA ${m.intelligenceIndex}), но более тяжёлый кластер`;
    return {
      score: clampScore(contextFits ? score : Math.min(score - 45, 35)),
      summary,
      factors,
    };
  }

  if (task === 'rag') {
    const ctx = m.contextLength ?? 0;
    if (ctx >= 1_000_000) {
      score += 18;
      factors.push(`Огромное окно: ${Math.round(ctx / 1024)}K токенов`);
    } else if (ctx >= 256_000) {
      score += 13;
      factors.push(`Длинный контекст: ${Math.round(ctx / 1024)}K токенов`);
    } else if (ctx >= 128_000) {
      score += 8;
      factors.push(`Контекст: ${Math.round(ctx / 1024)}K токенов`);
    }
    if (m.isMultimodal) {
      score += 10;
      factors.push('Распознавание изображений, таблиц и PDF-сканов');
    }
    if (m.legalIndex != null) {
      score += Math.min(8, m.legalIndex * 0.16);
      factors.push(`Legal / работа с документами: ${m.legalIndex}`);
    }

    const summary = m.isMultimodal
      ? `Длинный контекст и зрение для анализа документов и таблиц (AA ${m.intelligenceIndex})`
      : `Большое окно контекста для точного поиска по базе знаний (AA ${m.intelligenceIndex})`;
    return {
      score: clampScore(contextFits ? score : Math.min(score - 45, 35)),
      summary,
      factors,
    };
  }

  if (task === 'code') {
    const codeMetric = m.codingIndex ?? m.engineeringIndex;
    if (codeMetric != null) {
      score += Math.min(20, codeMetric * 0.42);
      factors.push(
        m.codingIndex != null
          ? `Coding Index: ${m.codingIndex}`
          : `Engineering Index: ${m.engineeringIndex}`
      );
    }
    if (/coder|code|devstral/i.test(m.hfShortName)) score += 8;
    if (m.hasReasoning) {
      score += 6;
      factors.push('Режим рассуждения для сложной логики и отладки');
    }
    if (m.hasTools) {
      score += 5;
      factors.push('Агентная работа с инструментами и репозиторием');
    }

    const summary = m.hasReasoning
      ? `Сильные рассуждения и код-агенты (AA ${m.intelligenceIndex})`
      : `Высокая точность генерации и анализа кода (AA ${m.intelligenceIndex})`;
    return {
      score: clampScore(contextFits ? score : Math.min(score - 45, 35)),
      summary,
      factors,
    };
  }

  // batch: throughput + structured JSON + низкая цена
  const batchCostPts =
    m.pricePerMOutputUsd == null
      ? 6
      : m.pricePerMOutputUsd <= 0.25
        ? 28
        : m.pricePerMOutputUsd <= 0.8
          ? 20
          : m.pricePerMOutputUsd <= 2.0
            ? 10
            : 0;
  score += batchCostPts;
  if (m.hasStructuredOutputs) {
    score += 10;
    factors.push('Гарантированный JSON / Structured Outputs');
  }
  if (!m.mandatoryReasoning) score += 5;
  if (m.pricePerMOutputUsd != null) {
    factors.push(`Низкая стоимость прогона: ~$${m.pricePerMOutputUsd}/1M вых.`);
  }

  const summary =
    isCompactTier && m.hasStructuredOutputs
      ? `Выгодный batch-throughput и строгий JSON (AA ${m.intelligenceIndex})`
      : `Высокая точность извлечения на сложных документах (AA ${m.intelligenceIndex})`;
  return {
    score: clampScore(contextFits ? score : Math.min(score - 45, 35)),
    summary,
    factors,
  };
}

export function rankGlobalOpenModels(
  globalModels: GlobalOpenModel[],
  catalogModels: AiModel[],
  task: Task,
  requiredContext: number
): RankedGlobalModel[] {
  const maxIntel = globalModels.reduce(
    (max, item) => Math.max(max, item.intelligenceIndex),
    0
  );

  const prelim = globalModels.map((item) => {
    const contextFits =
      !Number.isFinite(requiredContext) ||
      requiredContext <= 0 ||
      item.contextLength == null ||
      item.contextLength >= requiredContext;

    const { score, summary, factors } = scoreGlobalModelForTask(
      item,
      task,
      maxIntel,
      contextFits
    );

    if (!contextFits && item.contextLength != null) {
      factors.unshift(
        `Контекста (${item.contextLength.toLocaleString('ru-RU')}) меньше нагрузки (${requiredContext.toLocaleString('ru-RU')})`
      );
    }

    const shortNorm = normalizeModelToken(item.hfShortName);
    const catalogModel =
      catalogModels.find((m) => m.hfId?.toLowerCase() === item.hfId.toLowerCase()) ??
      catalogModels.find((m) => normalizeModelToken(m.name) === shortNorm);

    return {
      ...item,
      score,
      summary,
      factors: factors.slice(0, 4),
      contextFits,
      catalogModel,
    };
  });

  prelim.sort(
    (a, b) =>
      Number(b.contextFits) - Number(a.contextFits) ||
      b.score - a.score ||
      b.intelligenceIndex - a.intelligenceIndex
  );

  const topScore = prelim.find((m) => m.contextFits)?.score ?? 100;
  return prelim.map((item, idx) => {
    let tier: TierGrade = 'C';
    if (item.contextFits) {
      if (idx < 3 && item.score >= topScore * 0.85) tier = 'S';
      else if (item.score >= topScore * 0.72) tier = 'A';
      else if (item.score >= topScore * 0.56) tier = 'B';
    }
    return { ...item, tier };
  });
}
