// Экран 2 «Результат» — кандидаты по возрастанию TCO и отсеянные варианты
export const model = 'Llama 3.3 70B Instruct · 16 бит';

export const request = '10 RPS · 100 сессий · 2 000 → 500 токенов · TTFT ≤ 500 мс · TPOT ≤ 50 мс';

export const date = '14.11.2026 12:40';

export const settingsVersion = 3;

export const candidates = [
  {
    id: 'h200',
    gpu: 'H200 141 ГБ',
    platform: 'HGX 8 × SXM',
    tp: 2,
    cards: 22,
    servers: 3,
    racks: 3,
    power: 23.4,
    ttft: 214,
    tpot: 24,
    rps: 13.0,
    capex: 95.7,
    tco: 149.2,
    speed: 'adjusted',
    details: [
      ['Видеопамять экземпляра', '182,5 из 253,8 ГБ', 'веса 169,4 + KV-кэш 13,1'],
      ['Экземпляров модели', '11', '10 по RPS + 1 запасной'],
      ['В сервере', '4 экземпляра', 'батч 16 — подобран'],
      ['Сервер', '7,8 кВт', '1 сервер в стойке'],
      ['Throughput', '6 636 ток/с', 'без запасного'],
      ['Электричество', '3,04 млн руб./год', 'PUE 1,56'],
      ['Гарантия', '9,57 млн руб./год', 'со 2-го года'],
      ['Скорость', 'k ≈ 1,5', 'по 3 похожим тестам'],
    ],
  },
  {
    id: 'c500',
    gpu: 'MetaX C500 64 ГБ',
    platform: 'Сервер 8 × C500',
    tp: 4,
    cards: 56,
    servers: 7,
    racks: 7,
    power: 35.0,
    ttft: 378,
    tpot: 32,
    rps: 12.6,
    capex: 98.7,
    tco: 160.9,
    speed: 'estimate',
  },
  {
    id: 'h100',
    gpu: 'H100 80 ГБ SXM',
    platform: 'HGX 8 × SXM',
    tp: 4,
    cards: 32,
    servers: 4,
    racks: 4,
    power: 31.2,
    ttft: 107,
    tpot: 17,
    rps: 12.8,
    capex: 121.2,
    tco: 189.9,
    speed: 'test',
  },
];

export const rejected = [
  {
    id: 'rtx4090',
    name: 'RTX 4090 24 ГБ × Сервер 8 × PCIe',
    reason: 'не хватает 9,7 ГБ видеопамяти даже при TP = 8',
  },
  {
    id: 'mi300x',
    name: 'MI300X 192 ГБ × HGX 8 × SXM',
    reason: 'GPU не подходит к платформе по форм-фактору',
  },
];
