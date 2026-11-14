// Экран 2 «Результат» — кандидаты по возрастанию TCO и отсеянные варианты
export const request =
  'Llama 3.3 70B Instruct · BF16 / KV 16 бит · RPS 10 · 100 сессий · S 16 · T_in 2000 / T_out 500 · TTFT ≤ 500 мс, TPOT ≤ 50 мс';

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
      ['Видеопамять на копию', '182,5 из 253,8 ГБ (веса 169,4, KV-кэш 13,1)'],
      ['Копий', '11 (по RPS 10, по сессиям 7, +1 резерв)'],
      ['Копий в сервере', '4'],
      ['Сервер', '7,8 кВт, 1 в стойке'],
      ['Throughput', '6 636 ток/с'],
      ['Электричество', '3,04 млн руб./год'],
      ['Гарантия', '9,57 млн руб./год со 2-го года'],
      ['Поправка скорости', 'k ≈ 1,5 по 3 похожим тестам'],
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
    reason: 'не хватает 9,7 ГБ видеопамяти даже при TP = 8: нужно 182,5 ГБ, доступно 172,8 ГБ',
  },
  {
    id: 'mi300x',
    name: 'MI300X 192 ГБ × HGX 8 × SXM',
    reason: 'разный форм-фактор GPU и платформы',
  },
];
