// Пополнение каталога по запросу пользователя, а не массовым импортом.
// Источники (как в мокапе, src/mockup/data/externalApi.js):
//   модели ← Hugging Face Hub: /api/models + config.json репозитория;
//   GPU    ← gpu-specs (паспорта ускорителей со ссылками на даташиты).
// Значений, которых нет в источнике, не придумываем: оставляем null и помечаем позицию как неполную.
// Запросы идут из браузера пользователя: у сервера в закрытом контуре может не быть выхода в интернет.
import type { AiModel, AiModelInput, Gpu, GpuInput } from '@/api-types';

const HF_API = 'https://huggingface.co/api/models';
const GPU_SPECS_URL =
  'https://raw.githubusercontent.com/DarkStark9000/gpu-specs/v0.1.0/data/gpus.json';

const today = () => new Date().toISOString().slice(0, 10);

function num(value: unknown): number | null {
  if (value == null || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

const ru = (n: number | null, digits = 0) =>
  n == null ? 'нет данных' : n.toLocaleString('ru-RU', { maximumFractionDigits: digits });

export interface LookupItem<T> {
  key: string;
  title: string;
  summary: string;
  /** Чего нет в источнике (для пометки «неполные данные»). */
  missing: string[];
  /** Позицию нельзя сохранить: не хватает обязательных для каталога полей. */
  blocked?: string;
  gated?: boolean;
  /** Ссылка на источник (страница модели, даташит) – открывается из списка. */
  origin?: string;
  /** Цитаты из документа производителя (gpu-specs). */
  evidence?: string[];
  /** Производитель (для логотипа в списке). */
  vendor?: string;
  input: T;
}

/** fetch с ограничением по времени: без него зависший источник держал «Получаем данные…» бесконечно. */
async function fetchTimed(url: string, seconds: number, label: string): Promise<Response> {
  try {
    return await fetch(url, { signal: AbortSignal.timeout(seconds * 1000) });
  } catch (cause) {
    if (cause instanceof DOMException && cause.name === 'TimeoutError') {
      throw new Error(`${label} не ответил за ${seconds} с`);
    }
    throw cause;
  }
}

// ---------- Модели: Hugging Face ----------

type HfConfig = Record<string, unknown> & { text_config?: Record<string, unknown> };

/**
 * Закрытая ли модель на Hugging Face (Llama, Gemma: нужно принять условия и иметь токен).
 * null – не удалось узнать (нет интернета в контуре, нет модели): ничего не запрещаем.
 */
export async function isHfGated(repoId: string): Promise<boolean | null> {
  try {
    const response = await fetchTimed(`${HF_API}/${repoId}`, 10, 'Hugging Face');
    if (!response.ok) return null;
    const { gated } = (await response.json()) as { gated?: boolean | string };
    return Boolean(gated);
  } catch {
    return null;
  }
}

async function readHfConfig(repoId: string): Promise<{ cfg: HfConfig; gated: boolean }> {
  try {
    const response = await fetchTimed(
      `https://huggingface.co/${repoId}/raw/main/config.json`,
      15,
      'Hugging Face'
    );
    if (response.status === 401 || response.status === 403) return { cfg: {}, gated: true };
    if (!response.ok) return { cfg: {}, gated: false };
    return { cfg: (await response.json()) as HfConfig, gated: false };
  } catch {
    return { cfg: {}, gated: false };
  }
}

interface HfListItem {
  id: string;
  safetensors?: { total?: number };
}

async function modelItem(
  repoId: string,
  safetensorsTotal: number | null | undefined,
  contextFallback: number | null = null,
  keyPrefix = 'hf'
): Promise<LookupItem<AiModelInput>> {
  const { cfg, gated } = await readHfConfig(repoId);
  const t = (cfg.text_config ?? cfg) as Record<string, unknown>;
  const layers = num(t.num_hidden_layers);
  const heads = num(t.num_attention_heads);
  const kvHeads = num(t.num_key_value_heads) ?? heads;
  const hidden = num(t.hidden_size);
  const headSize = num(t.head_dim) ?? (hidden && heads ? Math.round(hidden / heads) : null);
  const context = num(t.max_position_embeddings) ?? contextFallback;
  const sizeMatch = /(\d+(?:\.\d+)?)\s*[bB]\b/.exec(repoId);
  const total =
    safetensorsTotal != null
      ? Math.round((safetensorsTotal / 1e9) * 10) / 10
      : sizeMatch
        ? Number(sizeMatch[1])
        : null;
  // Активные параметры MoE пишутся как «-A3B» / «-A22B»
  const activeMatch = /-A(\d+(?:\.\d+)?)B\b/i.exec(repoId);
  const active = activeMatch ? Number(activeMatch[1]) : null;
  const dtype = String(t.torch_dtype ?? cfg.torch_dtype ?? '').toLowerCase();

  const missing = [
    total == null && 'параметры',
    layers == null && 'слои',
    heads == null && 'головы внимания',
    kvHeads == null && 'KV-головы',
    headSize == null && 'размер головы',
    context == null && 'контекст',
  ].filter(Boolean) as string[];
  // Без архитектуры не посчитать KV-кэш – по такой модели расчёт невозможен
  const architectureMissing = [
    layers == null && 'слои',
    heads == null && 'головы внимания',
    kvHeads == null && 'KV-головы',
    headSize == null && 'размер головы',
  ].filter(Boolean) as string[];

  const [developer, shortName] = repoId.includes('/')
    ? repoId.split('/', 2)
    : ['нет данных', repoId];

  // Без параметров и контекста бэкенд модель не примет (и расчёт на «нет данных» не строим)
  const blocked =
    total == null || context == null
      ? gated
        ? 'Закрытый репозиторий – нужен доступ на Hugging Face'
        : 'В источнике нет числа параметров или контекста'
      : architectureMissing.length
        ? `В источнике нет: ${architectureMissing.join(', ')} – без них не посчитать память. Добавьте модель в каталоге вручную`
        : undefined;

  return {
    key: `${keyPrefix}:${repoId}`,
    title: repoId,
    gated,
    missing,
    blocked,
    origin: `https://huggingface.co/${repoId}`,
    summary: [
      total != null
        ? `${ru(total, 1)}B${active != null && active !== total ? ` (акт. ${ru(active, 1)}B)` : ''}`
        : 'размер: нет данных',
      `слоёв ${ru(layers)}`,
      `KV ${ru(kvHeads)}`,
      `контекст ${ru(context)}`,
    ].join(' · '),
    input: {
      name: shortName,
      developer,
      paramsMrd: total ?? 0,
      activeParamsMrd: active,
      maxContextTokens: context ?? 0,
      modality: 'Текст',
      precisions: dtype.includes('fp8') ? 'FP8, BF16' : 'BF16, FP8, INT4',
      layersCount: layers,
      attentionHeads: heads,
      kvHeads,
      headSize,
      hfId: repoId,
      source: `https://huggingface.co/${repoId}`,
      sourceDate: today(),
    },
  };
}

export async function searchHuggingFaceModels(
  query: string,
  limit = 5
): Promise<LookupItem<AiModelInput>[]> {
  const q = query.trim();
  // Пустой запрос – самые скачиваемые модели для генерации текста
  const search = q ? `search=${encodeURIComponent(q)}&` : '';
  const url = `${HF_API}?${search}filter=text-generation&sort=downloads&direction=-1&limit=${Math.max(10, limit * 2)}&expand[]=safetensors`;
  const response = await fetchTimed(url, 30, 'Hugging Face');
  if (!response.ok) throw new Error(`Hugging Face: HTTP ${response.status}`);
  // GGUF оставляем: стенд может быть любым OpenAI-совместимым сервером (llama.cpp, Ollama).
  // Не показываем MLX (формат для Apple, не для GPU-серверов), эмбеддинги и реранкеры (не генерация)
  const list = ((await response.json()) as HfListItem[])
    .filter((item) => !/mlx|embed|rerank/i.test(item.id))
    .slice(0, limit);
  return Promise.all(list.map((item) => modelItem(item.id, item.safetensors?.total)));
}

// ---------- Модели: популярные с OpenRouter ----------

const OPENROUTER_MODELS = 'https://openrouter.ai/api/v1/models';
let openRouterCache: {
  data?: { id: string; name: string; hugging_face_id?: string; context_length?: number }[];
} | null = null;

/**
 * Популярные открытые модели: OpenRouter даёт список и ссылку на Hugging Face,
 * а архитектуру всё равно читаем из config.json на HF.
 */
export async function searchOpenRouterModels(
  query: string,
  limit = 12
): Promise<LookupItem<AiModelInput>[]> {
  if (!openRouterCache) {
    // Список большой (около 1 МБ), отдаётся за 10–15 с
    const response = await fetchTimed(OPENROUTER_MODELS, 45, 'OpenRouter');
    if (!response.ok) throw new Error(`OpenRouter: HTTP ${response.status}`);
    openRouterCache = await response.json();
  }
  const q = query.trim().toLowerCase();
  const seen = new Set<string>();
  const list = (openRouterCache?.data ?? [])
    .filter((m) => m.hugging_face_id)
    .filter((m) => !q || `${m.name} ${m.id} ${m.hugging_face_id}`.toLowerCase().includes(q))
    .filter((m) => {
      const id = m.hugging_face_id!.toLowerCase();
      if (seen.has(id)) return false;
      seen.add(id);
      return true;
    })
    .slice(0, limit);
  return Promise.all(
    list.map((m) => modelItem(m.hugging_face_id!, null, m.context_length ?? null, 'or'))
  );
}

// ---------- GPU: gpu-specs ----------

interface SpecValue {
  value?: unknown;
  quote?: string;
}

interface GpuSpecsEntry {
  id: string;
  vendor?: string;
  segment?: string;
  name?: SpecValue;
  formFactor?: SpecValue;
  architecture?: SpecValue;
  maxPowerW?: SpecValue;
  memory?: { capacity?: SpecValue; bandwidth?: SpecValue; type?: SpecValue };
  compute?: {
    fp16Tensor?: SpecValue;
    bf16Tensor?: SpecValue;
    fp8Tensor?: SpecValue;
    fp4Tensor?: SpecValue;
    int8Tensor?: SpecValue;
  };
}

let gpuSpecsCache: { gpus?: GpuSpecsEntry[]; generated?: string } | null = null;

function cleanGpuName(raw: string): string {
  return raw
    .replace(/\s+Tensor Core GPU$/i, '')
    .replace(/Blackwell GPU \(HGX B200 \/ DGX B200\)/i, 'B200 SXM')
    .replace(/Blackwell Ultra GPU \(HGX B300 \/ DGX B300\)/i, 'B300 SXM')
    .trim();
}

/**
 * GPU из gpu-specs. Пустой запрос возвращает []; для окна импорта каталога browse=true
 * отдаёт весь список серверных карт и рабочих станций (настольные GeForce – только по запросу).
 */
export async function searchGpuSpecs(
  query: string,
  limit = 5,
  { browse = false }: { browse?: boolean } = {}
): Promise<LookupItem<GpuInput>[]> {
  const q = query.trim().toLowerCase();
  if (!q && !browse) return [];
  if (!gpuSpecsCache) {
    const response = await fetchTimed(GPU_SPECS_URL, 30, 'gpu-specs');
    if (!response.ok) throw new Error(`gpu-specs: HTTP ${response.status}`);
    gpuSpecsCache = await response.json();
  }
  // Ноутбучные карты на стенде не бывают – их не показываем
  const entries = (gpuSpecsCache?.gpus ?? [])
    .filter(
      (g) => !/laptop/i.test(g.segment ?? '') && !/laptop|mobile/i.test(String(g.name?.value ?? ''))
    )
    .filter((g) => q || g.segment === 'datacenter' || g.segment === 'workstation');

  return entries
    .map((g): LookupItem<GpuInput> => {
      const name = cleanGpuName(String(g.name?.value || g.id));
      const vram = num(g.memory?.capacity?.value);
      const bwGbs = num(g.memory?.bandwidth?.value);
      const bf16 = num(g.compute?.bf16Tensor?.value);
      const fp16 = bf16 ?? num(g.compute?.fp16Tensor?.value);
      // BF16 аппаратно – с Ampere; у Volta, Turing и старше (V100, T4) только FP16.
      // Даташиты рабочих станций и GeForce часто не пишут цифру BF16, поэтому смотрим на архитектуру
      const arch = String(g.architecture?.value ?? '').toLowerCase();
      const hasBf16 = arch ? !/volta|turing|pascal|maxwell|kepler/.test(arch) : bf16 != null;
      const fp8 = num(g.compute?.fp8Tensor?.value);
      const fp4 = num(g.compute?.fp4Tensor?.value);
      // INT8 – отдельная цифра: у A100 FP8 нет, а INT8 есть; у Blackwell Ultra INT8 в разы меньше FP8
      const int8 = num(g.compute?.int8Tensor?.value);
      const tdp = num(g.maxPowerW?.value);
      const rawForm = String(g.formFactor?.value || 'PCIe');
      const form = rawForm.includes('SXM') ? 'SXM' : rawForm.includes('OAM') ? 'OAM' : 'PCIe';
      const precisions = [
        'FP16',
        hasBf16 ? 'BF16' : null,
        fp8 ? 'FP8' : null,
        fp4 ? 'FP4' : null,
        int8 ? 'INT8' : null,
      ]
        .filter(Boolean)
        .join(';');
      const missing = [
        vram == null && 'память',
        bwGbs == null && 'пропускная способность',
        fp16 == null && 'TFLOPS',
        tdp == null && 'TDP',
      ].filter(Boolean) as string[];
      const sourceUrl = `${GPU_SPECS_URL}#${g.id}`;
      const evidence = [
        g.memory?.capacity?.quote && `Память: «${g.memory.capacity.quote}»`,
        g.memory?.bandwidth?.quote && `ПСП: «${g.memory.bandwidth.quote}»`,
        (g.compute?.bf16Tensor?.quote || g.compute?.fp16Tensor?.quote) &&
          `BF16: «${g.compute?.bf16Tensor?.quote || g.compute?.fp16Tensor?.quote}»`,
      ].filter(Boolean) as string[];

      return {
        key: `gpu:${g.id}`,
        title: name,
        vendor: g.vendor,
        missing,
        blocked: vram == null ? 'В источнике нет объёма памяти' : undefined,
        evidence,
        summary: [
          vram != null ? `${vram} ГБ` : 'память: нет данных',
          bwGbs != null ? `${ru(bwGbs / 1000, 2)} ТБ/с` : 'ПСП: нет данных',
          fp16 != null ? `${Math.round(fp16)} TFLOPS BF16` : 'TFLOPS: нет данных',
          form,
          tdp != null ? `${tdp} Вт` : 'TDP: нет данных',
        ].join(' · '),
        input: {
          name,
          vramGb: vram ?? 0,
          memoryBandwidthTbS: bwGbs != null ? Math.round((bwGbs / 1000) * 100) / 100 : null,
          tflopsFp16: fp16 && fp16 > 0 ? fp16 : null,
          tflopsFp8: fp8 && fp8 > 0 ? fp8 : null,
          tflopsFp4: fp4 && fp4 > 0 ? fp4 : null,
          topsInt8: int8 && int8 > 0 ? int8 : null,
          powerW: tdp && tdp > 0 ? Math.round(tdp) : null,
          formFactor: form,
          priceRub: null,
          supportedPrecisions: precisions,
          source: sourceUrl,
          sourceDate: today(),
          // Цены в gpu-specs нет – честно пишем это, цену заполнят в каталоге
          priceSource: 'нет данных (добавлено из gpu-specs)',
          priceDate: today(),
        },
      };
    })
    .filter((item) => {
      if (!q) return true;
      const hay = `${item.title} ${item.summary}`.toLowerCase();
      return q.split(/\s+/).every((word) => hay.includes(word));
    })
    .slice(0, limit);
}

// ---------- Свой источник: JSON по ссылке ----------

type Row = Record<string, unknown>;

function pick(row: Row, ...keys: string[]): unknown {
  for (const key of keys) {
    if (row[key] != null && row[key] !== '') return row[key];
  }
  return null;
}

/**
 * Свой JSON (выгрузка из CMDB, прайс-лист): массив объектов или { data | items | results: [...] }.
 * Поля – как в нашем API (vramGb, paramsMrd, maxContextTokens…) или короткие (memory, params, context).
 * Записи без обязательных для бэкенда полей видны, но выбрать их нельзя.
 */
export async function fetchCustomCatalogJson(
  url: string,
  target: 'gpus' | 'models'
): Promise<LookupItem<GpuInput | AiModelInput>[]> {
  const response = await fetchTimed(url, 30, 'Источник');
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const json = (await response.json()) as unknown;
  const list = Array.isArray(json)
    ? json
    : ((json as Row).data ??
      (json as Row).items ??
      (json as Row).results ??
      (json as Row)[target] ??
      []);
  if (!Array.isArray(list)) throw new Error('В ответе нет массива объектов');
  const host = new URL(url).host;

  return (list as Row[]).slice(0, 500).map((row, index) => {
    const name = String(pick(row, 'name', 'title', 'id') ?? `запись ${index + 1}`).trim();
    if (target === 'gpus') {
      const vram = num(pick(row, 'vramGb', 'memory', 'memoryGb', 'vram'));
      const fp8 = num(pick(row, 'tflopsFp8', 'fp8Tflops'));
      const fp4 = num(pick(row, 'tflopsFp4', 'fp4Tflops'));
      const int8 = num(pick(row, 'topsInt8', 'int8Tops'));
      const price = num(pick(row, 'priceRub', 'price'));
      // Форматов в выгрузке нет – берём те, для которых есть цифра производительности
      const derivedPrecisions = ['FP16', 'BF16', fp8 && 'FP8', int8 && 'INT8', fp4 && 'FP4']
        .filter(Boolean)
        .join(';');
      const input: GpuInput = {
        name,
        vramGb: vram ?? 0,
        memoryBandwidthTbS: num(pick(row, 'memoryBandwidthTbS', 'bandwidthTbs', 'bandwidth')),
        tflopsFp16: num(pick(row, 'tflopsFp16', 'fp16', 'tflops')),
        tflopsFp8: fp8,
        tflopsFp4: fp4,
        topsInt8: int8,
        powerW: num(pick(row, 'powerW', 'tdp')),
        formFactor: String(pick(row, 'formFactor', 'form') ?? 'PCIe'),
        priceRub: price,
        supportedPrecisions: String(
          pick(row, 'supportedPrecisions', 'precisions') ?? derivedPrecisions
        ),
        source: String(pick(row, 'source') ?? url),
        sourceDate: today(),
        // Цена из выгрузки – источник цены та же выгрузка
        priceSource: String(
          pick(row, 'priceSource') ?? (price != null ? url : `нет данных (импорт из ${host})`)
        ),
        priceDate: today(),
      };
      const missing = [vram == null && 'память'].filter(Boolean) as string[];
      return {
        key: `custom:${index}:${name}`,
        title: name,
        missing,
        blocked: missing.length ? 'Нет объёма памяти (vramGb или memory)' : undefined,
        origin: url,
        summary: [vram != null ? `${vram} ГБ` : 'память: нет данных', input.formFactor].join(' · '),
        input,
      };
    }
    const params = num(pick(row, 'paramsMrd', 'params', 'paramsB', 'n'));
    const context = num(pick(row, 'maxContextTokens', 'context', 'contextLength'));
    const hfId = (pick(row, 'hfId', 'hugging_face_id') as string | null) ?? null;
    const input: AiModelInput = {
      name,
      developer: String(pick(row, 'developer', 'vendor') ?? (hfId?.split('/')[0] || 'нет данных')),
      paramsMrd: params ?? 0,
      activeParamsMrd: num(pick(row, 'activeParamsMrd', 'activeParams', 'nAct')),
      maxContextTokens: context ?? 0,
      modality: String(pick(row, 'modality') ?? 'Текст'),
      precisions: String(pick(row, 'precisions') ?? 'BF16, FP8, INT4'),
      layersCount: num(pick(row, 'layersCount', 'layers')),
      attentionHeads: num(pick(row, 'attentionHeads', 'heads')),
      kvHeads: num(pick(row, 'kvHeads')),
      headSize: num(pick(row, 'headSize', 'headDim')),
      hfId,
      source: String(pick(row, 'source') ?? url),
      sourceDate: today(),
    };
    const missing = [params == null && 'параметры', context == null && 'контекст'].filter(
      Boolean
    ) as string[];
    return {
      key: `custom:${index}:${name}`,
      title: name,
      missing,
      blocked: missing.length ? `Нет обязательных полей: ${missing.join(', ')}` : undefined,
      origin: url,
      summary: [
        params != null ? `${params}B` : 'размер: нет данных',
        context != null ? `контекст ${ru(context)}` : 'контекст: нет данных',
      ].join(' · '),
      input,
    };
  });
}

/** Одно расхождение с источником: пустое поле, которое можно дописать, или значение, которое изменилось. */
export interface SourceChange {
  field: string;
  label: string;
  from: number | null;
  to: number;
  kind: 'fill' | 'change';
}

/** Поля карты для сверки и формат, который подтверждает цифра. */
const GPU_FIELDS = [
  ['vramGb', 'Память, ГБ', null],
  ['memoryBandwidthTbS', 'ПСП, ТБ/с', null],
  ['tflopsFp16', 'FP16, TFLOPS', null],
  ['tflopsFp8', 'FP8, TFLOPS', 'FP8'],
  ['topsInt8', 'INT8, TOPS', 'INT8'],
  ['tflopsFp4', 'FP4, TFLOPS', 'FP4'],
  ['powerW', 'TDP, Вт', null],
] as const;

const MODEL_FIELDS = [
  ['paramsMrd', 'Параметры, млрд'],
  ['activeParamsMrd', 'Активные параметры, млрд'],
  ['layersCount', 'Слоёв'],
  ['attentionHeads', 'Головы внимания'],
  ['kvHeads', 'KV-головы'],
  ['headSize', 'Размер головы'],
  ['maxContextTokens', 'Контекст, ток.'],
] as const;

/**
 * Расхождение меньше 3 % – округление в разных документах (2,04 и 2,0 ТБ/с), а не изменение.
 * Такие не показываем, чтобы не тянуть в каталог шум.
 */
const CHANGE_TOLERANCE = 0.03;

function sourceChanges(
  current: Record<string, unknown>,
  found: Record<string, unknown>,
  fields: readonly (readonly [string, string, ...unknown[]])[]
): SourceChange[] {
  const changes: SourceChange[] = [];
  for (const [field, label] of fields) {
    const to = num(found[field]);
    if (to == null || to <= 0) continue;
    const from = num(current[field]);
    if (from == null || from <= 0) {
      changes.push({ field, label, from: null, to, kind: 'fill' });
    } else if (Math.abs(to - from) / Math.max(Math.abs(from), 1e-9) > CHANGE_TOLERANCE) {
      changes.push({ field, label, from, to, kind: 'change' });
    }
  }
  return changes;
}

export const gpuSourceChanges = (current: Gpu, found: GpuInput) =>
  sourceChanges(
    current as unknown as Record<string, unknown>,
    found as unknown as Record<string, unknown>,
    GPU_FIELDS
  );

export const modelSourceChanges = (current: AiModel, found: AiModelInput) =>
  sourceChanges(
    current as unknown as Record<string, unknown>,
    found as unknown as Record<string, unknown>,
    MODEL_FIELDS
  );

function withSource(currentSource: string | null | undefined, foundSource: string | undefined) {
  const sources = (currentSource ?? '')
    .split(';')
    .map((source) => source.trim())
    .filter(Boolean);
  if (foundSource && !sources.includes(foundSource)) sources.push(foundSource);
  return sources.join('; ');
}

/**
 * Карта из каталога с принятыми изменениями. Меняются только отмеченные поля; источник
 * добавляется к списку источников, формат с новой цифрой – к поддерживаемым форматам.
 */
export function applyGpuChanges(current: Gpu, found: GpuInput, accepted: SourceChange[]): GpuInput {
  const formats = (current.supportedPrecisions ?? '')
    .split(/[;,/\s]+/)
    .map((format) => format.trim().toUpperCase())
    .filter(Boolean);
  const patch: Record<string, number> = {};
  for (const change of accepted) {
    patch[change.field] = change.to;
    const format = GPU_FIELDS.find(([field]) => field === change.field)?.[2];
    if (format && !formats.includes(format)) formats.push(format);
  }
  return {
    name: current.name,
    vramGb: current.vramGb ?? found.vramGb,
    memoryBandwidthTbS: current.memoryBandwidthTbS,
    tflopsFp16: current.tflopsFp16,
    tflopsFp8: current.tflopsFp8,
    tflopsFp4: current.tflopsFp4,
    topsInt8: current.topsInt8,
    powerW: current.powerW,
    formFactor: current.formFactor || found.formFactor,
    priceRub: current.priceRub,
    supportedPrecisions: formats.join(';'),
    source: withSource(current.source, found.source),
    // Дата сверки – сегодня: часть полей только что сверили с источником
    sourceDate: found.sourceDate,
    priceSource: current.priceSource ?? found.priceSource,
    priceDate: current.priceDate ?? found.priceDate,
    ...patch,
  };
}

export function applyModelChanges(
  current: AiModel,
  found: AiModelInput,
  accepted: SourceChange[]
): AiModelInput {
  const patch: Record<string, number> = {};
  for (const change of accepted) patch[change.field] = change.to;
  return {
    name: current.name,
    developer: current.developer ?? found.developer,
    paramsMrd: current.paramsMrd ?? found.paramsMrd,
    maxContextTokens: current.maxContextTokens ?? found.maxContextTokens,
    modality: current.modality ?? found.modality,
    // Варианты весов и метод квантования – ручные, источник их не трогает
    precisions: current.precisions ?? found.precisions,
    quantizationMethod: current.quantizationMethod,
    layersCount: current.layersCount,
    attentionHeads: current.attentionHeads,
    kvHeads: current.kvHeads,
    headSize: current.headSize,
    source: withSource(current.source, found.source),
    sourceDate: found.sourceDate,
    activeParamsMrd: current.activeParamsMrd,
    hfId: current.hfId ?? found.hfId,
    ...patch,
  };
}
