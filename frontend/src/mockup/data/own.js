// Экран 5 «Своё оборудование» — проверка имеющейся сборки
export const options = {
  builds: ['Стойка А · 2 сервера × 8 H100 SXM'],
  models: ['Qwen2.5 72B Instruct', 'Llama 3.3 70B Instruct', 'Llama 3.1 8B Instruct'],
  gpus: ['H100 80 ГБ SXM', 'H200 141 ГБ', 'MetaX C500 64 ГБ'],
  platforms: ['Не указана', 'HGX 8 × SXM', 'Сервер 8 × PCIe'],
};

export const defaults = {
  build: 'Стойка А · 2 сервера × 8 H100 SXM',
  model: 'Qwen2.5 72B Instruct',
  gpu: 'H100 80 ГБ SXM',
  cardsPerServer: 8,
  servers: 2,
  platform: 'Не указана',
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

export const metrics = [
  { label: 'Параллелизм', value: 'TP = 4', hint: '2 экземпляра в сервере' },
  { label: 'TTFT / TPOT, p99', value: '118 / 17 мс', hint: 'нормы 500 / 50' },
  { label: 'Питание', value: '7,8 кВт', hint: 'на сервер, лимит 8' },
];

export const remedies = [
  {
    id: 'buy',
    name: 'Докупить 2 сервера (16 × H100)',
    copies: 8,
    rps: 13.3,
    sessions: 112,
    capex: 60.6,
    opex: 34.4,
    holds: true,
  },
  {
    id: 'fp8',
    name: 'Перейти на FP8, TP = 2',
    copies: 8,
    rps: 12.3,
    sessions: 112,
    capex: 0,
    opex: null,
    holds: true,
  },
  {
    id: 'keep',
    name: 'Оставить как есть',
    copies: 4,
    rps: 5.7,
    sessions: 48,
    capex: 0,
    opex: null,
    holds: false,
  },
];
