// Экран 5 «Своё оборудование» — проверка имеющейся сборки
export const options = {
  builds: ['Стойка А: 2 сервера, 16 карт H100'],
  models: [
    'Qwen2.5 72B Instruct',
    'Llama 3.3 70B Instruct',
    'Llama 3.1 8B Instruct',
    'Ввести вручную',
  ],
  gpus: ['H100 80 ГБ SXM', 'H200 141 ГБ', 'MetaX C500 64 ГБ'],
  platforms: ['Не указана', 'HGX, 8 карт SXM', 'PCIe-сервер, 8 карт'],
};

// Те же варианты точности, что в «Новом подборе»
export { kvPrecisions, precisions } from './select';

export const defaults = {
  build: 'Стойка А: 2 сервера, 16 карт H100',
  model: 'Qwen2.5 72B Instruct',
  gpu: 'H100 80 ГБ SXM',
  cardsPerServer: 8,
  servers: 2,
  platform: 'Не указана',
  weights: 'bf16',
  kv: '16',
  rps: 8,
  sessions: 100,
  tokensIn: 2000,
  tokensOut: 500,
  ttft: 500,
  tpot: 50,
};

// Нужно с учётом запаса 20 %: 8 · 1,2 = 9,6 RPS
export const verdict = {
  title: 'Модель помещается, но нагрузку не держит',
  has: { rps: 5.7, sessions: 48 },
  need: { rps: 9.6, sessions: 100 },
};

// Тесты выбранной сборки (Ф2.9: «видны её тесты»)
export const buildTests = [{ id: 1, label: '№ 1 · Llama 3.3 70B' }];

export const metrics = [
  { label: 'Экземпляров', value: '4', hint: 'модель на 4 картах' },
  { label: 'TTFT / TPOT, p99', value: '118 / 17 мс', hint: 'нормы 500 / 50' },
  { label: 'Питание', value: '7,8 кВт', hint: 'на сервер, лимит 8' },
  { label: 'Эксплуатация', value: '17,2 млн руб.', hint: 'за 5 лет' },
];

// Варианты без докупки — смена точности весов: число карт под одну модель (TP) подбирается само, экземпляров в сервере становится больше.
// quality — как смена точности скажется на ответах модели
// quality: same — качество как у BF16, lower — ниже
export const remedies = [
  {
    id: 'fp8',
    name: 'Веса в FP8',
    change: 'модель на 2 картах',
    quality: 'same',
    copies: 8,
    rps: 12.3,
    sessions: 112,
    capex: 0,
    holds: true,
  },
  {
    id: 'int8',
    name: 'Веса в INT8',
    change: 'модель на 2 картах',
    quality: 'same',
    copies: 8,
    rps: 11.6,
    sessions: 112,
    capex: 0,
    holds: true,
  },
  {
    id: 'int4',
    name: 'Веса в INT4 (AWQ)',
    change: 'модель на 1 карте',
    quality: 'lower',
    copies: 16,
    rps: 14.8,
    sessions: 160,
    capex: 0,
    holds: true,
  },
  {
    id: 'context',
    name: 'Контекст до 1 500 ток.',
    change: 'батч 32 вместо 16',
    copies: 4,
    rps: 8.1,
    sessions: 96,
    capex: 0,
    holds: false,
  },
  {
    id: 'buy',
    name: 'Докупить 2 сервера',
    change: '16 карт H100',
    copies: 8,
    rps: 13.3,
    sessions: 112,
    capex: 60.6,
    opex: 34.4,
    holds: true,
  },
  {
    id: 'keep',
    name: 'Оставить как есть',
    change: 'модель на 4 картах',
    copies: 4,
    rps: 5.7,
    sessions: 48,
    capex: 0,
    holds: false,
  },
];
