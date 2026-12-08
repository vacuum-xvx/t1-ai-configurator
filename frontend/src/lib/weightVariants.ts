// Варианты весов модели: разрядность (что влияет на память и скорость) + метод квантования (чем сжато).
// В базе это две колонки-списка одинаковой длины, по одному значению на вариант:
//   precisions          «BF16;FP16;INT4;INT4»
//   quantization_method «none;none;AWQ;GPTQ»
// Так старые данные и CSV-импорт остаются совместимыми, а в интерфейсе это одно поле с чипами.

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

const noMethod = (method: string, precision: string) =>
  ['NONE', 'NO', '-', '–', 'НЕТ'].includes(method) || method === precision;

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
  const methodList = split(methods);
  if (!formats.length) return [];

  const pairs: WeightVariant[] = formats.map((precision) => ({ precision, method: null }));
  if (methodList.length === 1 && formats.length > 1) {
    const target = pairs.find(({ precision }) => !['FP16', 'BF16', 'FP32'].includes(precision));
    if (target && !noMethod(methodList[0], target.precision)) target.method = methodList[0];
  } else {
    methodList.forEach((method, index) => {
      const pair = index < pairs.length ? pairs[index] : null;
      if (pair) {
        pair.method = noMethod(method, pair.precision) ? null : method;
      } else if (!noMethod(method, formats[formats.length - 1])) {
        pairs.push({ precision: formats[formats.length - 1], method });
      }
    });
  }

  // Без повторов: «INT4» без метода не нужен, если есть «INT4 · AWQ»
  const unique = pairs.filter(
    (pair, index) =>
      pairs.findIndex(
        (other) => other.precision === pair.precision && other.method === pair.method
      ) === index
  );
  return unique.filter(
    (pair) =>
      pair.method != null ||
      !unique.some((other) => other.precision === pair.precision && other.method != null)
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

export const variantLabel = ({ precision, method }: WeightVariant) =>
  method ? `${precision} · ${method}` : precision;

/** Для формы расчёта: одна строка на разрядность, методы через запятую («INT4 · AWQ, GPTQ»). */
export function precisionChoices(variants: WeightVariant[]): { value: string; label: string }[] {
  const byPrecision = new Map<string, string[]>();
  for (const { precision, method } of variants) {
    const list = byPrecision.get(precision) ?? [];
    if (method) list.push(method);
    byPrecision.set(precision, list);
  }
  return [...byPrecision].map(([precision, methods]) => ({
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
