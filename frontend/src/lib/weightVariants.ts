// Варианты весов модели: разрядность (что влияет на память и скорость) + метод квантования (чем сжато).
// В базе это две колонки-списка одинаковой длины, по одному значению на вариант:
//   precisions          «BF16;FP16;INT4;INT4»
//   quantization_method «none;none;AWQ;GPTQ»
// Так старые данные и CSV-импорт остаются совместимыми, а в интерфейсе это одно поле с чипами.

import { displayText } from './utils';

export interface WeightVariant {
  precision: string;
  /** null – веса не квантованы или метод не указан. */
  method: string | null;
}

/** Методы квантования, которые имеют смысл для разрядности. Пустой список – выбирать нечего. */
export const methodsByPrecision: Record<string, string[]> = {
  INT4: ['AWQ', 'GPTQ', 'GGUF'],
  INT8: ['GPTQ', 'GGUF'],
  FP4: ['NVFP4', 'MXFP4'],
};

const split = (value?: string | null) =>
  (value ?? '')
    .split(/[,;/|\s]+/)
    .map((part) => part.trim().toUpperCase())
    .filter(Boolean);

const noMethod = (method: string) => !displayText(method) || ['NO', 'НЕТ'].includes(method);

/**
 * Пары «разрядность + метод» из двух колонок. Несовпадение длины списков бывает в старых данных:
 * лишние методы относятся к последней разрядности (INT4: AWQ, GPTQ), а единственный метод
 * на несколько разрядностей – к первой сжатой (не 16-битной).
 */
export function parseWeightVariants(
  precisions?: string | null,
  methods?: string | null
): WeightVariant[] {
  // Комментарий после тире («BF16, FP8 – официальные веса») не разрядность
  const formats = split((precisions ?? '').split(/\s+[—–-]\s+/, 1)[0]);
  const methodList = methods?.includes(';')
    ? methods.split(';').flatMap((entry) => {
        const options = split(entry);
        return options.length ? options : [''];
      })
    : split(methods);
  if (!formats.length) return [];

  const pairs: WeightVariant[] = formats.map((precision) => ({ precision, method: null }));
  if (methodList.length === 1 && formats.length > 1) {
    const target = pairs.find(({ precision }) => !['FP16', 'BF16', 'FP32'].includes(precision));
    if (target && !noMethod(methodList[0])) target.method = methodList[0];
  } else {
    methodList.forEach((method, index) => {
      const pair = index < pairs.length ? pairs[index] : null;
      if (pair) {
        pair.method = noMethod(method) ? null : method;
      } else if (!noMethod(method)) {
        pairs.push({ precision: formats[formats.length - 1], method });
      }
    });
  }

  return pairs.filter(
    (pair, index) =>
      pairs.findIndex(
        (other) => other.precision === pair.precision && other.method === pair.method
      ) === index
  );
}

/** Обратно в две колонки. Если ни у одного варианта нет метода – метод не храним. */
export function serializeWeightVariants(variants: WeightVariant[]): {
  precisions: string;
  quantizationMethod: string | null;
} {
  return {
    precisions: variants.map(({ precision }) => precision).join(';'),
    quantizationMethod: variants.some(({ method }) => method)
      ? variants.map(({ method }) => method ?? 'none').join(';')
      : null,
  };
}

/** «INT4 · AWQ». Метод, совпадающий с разрядностью (FP8 · FP8), не повторяем: это просто «FP8». */
export function variantLabel({ precision, method }: WeightVariant) {
  return method && method !== precision ? `${precision} · ${method}` : precision;
}

/** Методы по разрядностям: FP8 → [], INT4 → [AWQ, GPTQ]. Метод, равный разрядности, не метод. */
export function groupByPrecision(
  variants: WeightVariant[]
): { precision: string; methods: string[] }[] {
  const byPrecision = new Map<string, string[]>();
  for (const { precision, method } of variants) {
    const list = byPrecision.get(precision) ?? [];
    if (method && method !== precision && !list.includes(method)) list.push(method);
    byPrecision.set(precision, list);
  }
  return [...byPrecision].map(([precision, methods]) => ({ precision, methods }));
}

const fullPrecisions = ['FP32', 'BF16', 'FP16'];

/**
 * Для формы расчёта: одна строка на разрядность, методы через запятую («INT4 · AWQ, GPTQ»).
 * FP8 есть всегда, когда есть 16- или 32-битные веса: движок квантует их сам при запуске
 * (--quantization fp8), так же запускает и бенч стенда. Умеет ли FP8 карта – проверяет форма.
 */
export function precisionChoices(variants: WeightVariant[]): { value: string; label: string }[] {
  const groups = groupByPrecision(variants);
  const lastFull = groups.reduce(
    (last, { precision }, index) => (fullPrecisions.includes(precision) ? index : last),
    -1
  );
  if (lastFull >= 0 && !groups.some(({ precision }) => precision === 'FP8')) {
    groups.splice(lastFull + 1, 0, { precision: 'FP8', methods: [] });
  }
  return groups.map(({ precision, methods }) => ({
    value: precision,
    label: methods.length ? `${precision} · ${methods.join(', ')}` : precision,
  }));
}

/** Значение поля формы: «BF16;INT4@AWQ» – одна строка, чтобы поле жило в общем useForm каталога. */
export function encodeVariants(variants: WeightVariant[]) {
  return variants
    .map(({ precision, method }) => (method ? `${precision}@${method}` : precision))
    .join(';');
}

export function decodeVariants(value: unknown): WeightVariant[] {
  return String(value ?? '')
    .split(';')
    .filter(Boolean)
    .map((part) => {
      const [precision, method] = part.split('@');
      return { precision, method: method || null };
    });
}
