export const testSources: Record<string, { label: string; color: string }> = {
  OPEN_SOURCE: { label: 'Открытый источник', color: 'border-blue-200 bg-blue-50 text-blue-900' },
  OUR_SERVICE: { label: 'Наш сервис', color: 'border-green-200 bg-green-50 text-green-900' },
  UNVERIFIED_API: {
    label: 'Внешний API',
    color: 'border-amber-200 bg-amber-50 text-amber-900',
  },
  SIMULATOR: { label: 'Симулятор', color: 'border-gray-200 bg-gray-100 text-gray-700' },
};

export function testSourceLabel(source?: string | null) {
  const value = source?.trim();
  return value ? (testSources[value.toUpperCase()]?.label ?? value) : null;
}

export function isMeasuredTestSource(source?: string | null) {
  return source === 'OPEN_SOURCE' || source === 'OUR_SERVICE';
}

export function normalizeTestPrecision(value?: string | null) {
  return value?.trim().toUpperCase() ?? '';
}

export interface TestFieldDefinition {
  label: string;
  required: boolean;
  options?: 'models' | 'gpus' | 'platforms' | 'precisions' | 'sources';
  kind?: 'integer' | 'decimal' | 'dateTime' | 'textarea' | 'json';
  maxLength?: number;
  allowZero?: boolean;
}

type FieldOptions = Partial<Omit<TestFieldDefinition, 'label'>>;

const text = (label: string, options: FieldOptions = {}): TestFieldDefinition => ({
  label,
  required: true,
  ...options,
});
const integer = (label: string, options: FieldOptions = {}) =>
  text(label, { kind: 'integer', ...options });
const decimal = (label: string, options: FieldOptions = {}) =>
  text(label, { kind: 'decimal', ...options });

export const testFieldGroups: [string, Record<string, TestFieldDefinition>][] = [
  [
    'Оборудование и рантайм',
    {
      modelId: integer('Модель', { options: 'models' }),
      gpuId: integer('GPU', { options: 'gpus' }),
      platformId: integer('Серверная платформа', { options: 'platforms', required: false }),
      gpuCount: integer('Количество карт'),
      tp: integer('TP'),
      runtime: text('Рантайм', { maxLength: 100 }),
      runtimeVersion: text('Версия рантайма', { maxLength: 100 }),
      weightsPrecision: text('Точность весов', { options: 'precisions' }),
      kvPrecision: text('Точность KV-кэша', { options: 'precisions' }),
    },
  ],
  [
    'Нагрузка',
    {
      inputTokens: integer('T_in, токенов'),
      outputTokens: integer('T_out, токенов'),
      concurrency: integer('S, одновременных запросов'),
      requestRate: decimal('Заданная частота запросов, запр/с', { required: false }),
      numRequests: integer('Количество запросов'),
      numWarmups: integer('Прогревочных запросов', { allowZero: true }),
    },
  ],
  [
    'Результаты замера',
    {
      ttftP50Ms: decimal('TTFT p50, мс'),
      ttftP90Ms: decimal('TTFT p90, мс'),
      ttftP99Ms: decimal('TTFT p99, мс'),
      tpotP50Ms: decimal('TPOT p50, мс'),
      tpotP90Ms: decimal('TPOT p90, мс'),
      tpotP99Ms: decimal('TPOT p99, мс'),
      itlP99Ms: decimal('ITL p99, мс', { required: false }),
      e2eP99Ms: decimal('E2E p99, мс', { required: false }),
      outputThroughput: decimal('Throughput, ток/с'),
      requestThroughput: decimal('RPS, запр/с'),
      peakVramGb: decimal('Пиковая VRAM, ГБ', { required: false }),
    },
  ],
  [
    'Источник',
    {
      sourceType: text('Тип источника', { options: 'sources' }),
      sourceUrl: text('Ссылка на источник', { maxLength: 2000 }),
      measuredAt: text('Дата и время замера', { kind: 'dateTime' }),
      comment: text('Комментарий', { kind: 'textarea', required: false, maxLength: 5000 }),
      rawJson: text('Исходные данные (JSON)', { kind: 'json', required: false }),
    },
  ],
];

export const testFields: Record<string, TestFieldDefinition> = Object.assign(
  {},
  ...testFieldGroups.map(([, fields]) => fields)
);

const numbers = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 6 });
const dates = new Intl.DateTimeFormat('ru-RU');

export const formatTestNumber = (value?: number | null) =>
  value == null ? '–' : numbers.format(value);

export function formatTestDate(value?: string | null, withTime = false) {
  const timestamp = Date.parse(value ?? '');
  if (!Number.isFinite(timestamp)) return '–';
  return withTime ? new Date(timestamp).toLocaleString('ru-RU') : dates.format(timestamp);
}

export function testDateInput(value: string | number | null | undefined) {
  if (value == null) return '';
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '';
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, -1);
}
