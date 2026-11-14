// Экран 5 «Своё оборудование» — проверка имеющейся сборки
export const options = {
  builds: ['Стойка А · 2 сервера × 8 H100 SXM'],
  models: ['Qwen2.5 72B Instruct', 'Llama 3.3 70B Instruct', 'Llama 3.1 8B Instruct'],
};

export const defaults = {
  build: 'Стойка А · 2 сервера × 8 H100 SXM',
  model: 'Qwen2.5 72B Instruct',
  rps: 8,
  sessions: 100,
  sessionsPerCopy: 16,
  tokensIn: 2000,
  tokensOut: 500,
  ttft: 500,
  tpot: 50,
};

export const verdict =
  'Модель помещается, но железо держит 5,7 RPS и 48 сессий из нужных 9,6 RPS и 100 сессий';

export const metrics = [
  { label: 'Параллелизм', value: 'TP = 4', hint: '2 копии в сервере' },
  { label: 'TTFT / TPOT p99', value: '118 / 17 мс', hint: 'нормы 500 / 50 мс' },
  { label: 'Мощность', value: '7,8 кВт', hint: 'на сервер' },
];

// holds: держит ли вариант нужную нагрузку
export const remedies = [
  {
    id: 'buy',
    name: 'Докупить 2 сервера (16 × H100)',
    copies: 8,
    rps: 13.3,
    sessions: 112,
    cost: 'CAPEX 60,6 млн руб. + 34,4 млн руб. эксплуатация и гарантия за 5 лет',
    holds: true,
  },
  {
    id: 'fp8',
    name: 'Перейти на FP8, TP = 2',
    copies: 8,
    rps: 12.3,
    sessions: 112,
    cost: 'без докупки',
    holds: true,
  },
  {
    id: 'keep',
    name: 'Оставить как есть',
    copies: 4,
    rps: 5.7,
    sessions: 48,
    cost: '—',
    holds: false,
  },
];
