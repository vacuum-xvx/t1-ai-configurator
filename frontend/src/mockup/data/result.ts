import type { SpeedStatus, SourceKind } from '../components/Badges';
import type { TuningConfig } from './tuner';

// Экран 2 «Результат» — кандидаты по возрастанию TCO и отсеянные варианты
export const model = 'Llama 3.3 70B Instruct · BF16, KV 16 бит';

export const request = '10 RPS · 100 сессий · 2 000 → 500 токенов · TTFT ≤ 500 мс · TPOT ≤ 50 мс';

export const date = '14.11.2026 12:40';

export const settingsVersion = 3;

// Снимок расчёта (Б2.2): по ссылке через месяц откроется этот же расчёт с теми же числами
export const snapshot = { id: 128, catalog: '14.11.2026', app: 'v0.2.0' };

// Цены старше 90 дней — предупреждаем: CAPEX может быть неточным. Можно отложить проверку на 30 дней
export const stalePrices = [{ name: 'MetaX C500', date: '01.08.2026' }];

export interface MockCandidate {
  id: string;
  gpu: string;
  platform: string;
  tp: number;
  cards: number;
  servers: number;
  racks: number | null;
  power: number;
  ttft: number;
  tpot: number;
  rps: number;
  capex: number | null;
  tco: number | null;
  speed: SpeedStatus;
  testKey?: string;
  tune: TuningConfig;
  breakdown?: { label: string; value: string; sub: string; formula: string; src: SourceKind[] }[];
  years?: number[];
  speedNote: string;
}

export const candidates: MockCandidate[] = [
  {
    id: 'h200',
    gpu: 'H200 141 ГБ',
    platform: 'HGX, 8 карт SXM',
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
    testKey: 'Llama 3.3 70B · 2 карты H200',
    tune: { gpu: 'H200', w: 'BF16', kv: '16 бит', tp: 2, instances: 11, margin: 20 },
    // Раскрытие строки: число, короткая подпись, источники; формула — в подсказке ⓘ.
    // src: form — форма, catalog — каталог, settings — настройки, test — тест, auto — подобрано
    breakdown: [
      {
        label: 'Видеопамять экземпляра',
        value: '182,5 из 253,8 ГБ',
        sub: 'веса 169,4 + KV 13,1',
        formula:
          'Веса: 70,6 млрд × 2 байта × 1,2 = 169,4 ГБ. KV: 0,33 МБ × 16 × 2 500 ток. = 13,1 ГБ. Доступно: 2 карты × 141 ГБ × 0,9',
        src: ['catalog', 'settings'],
      },
      {
        label: 'Экземпляров модели',
        value: '11',
        sub: 'по RPS 10 · по сессиям 7 · +1 запасной',
        formula:
          'По RPS: ⌈10 × 1,2 ÷ 1,31⌉ = 10. По сессиям: ⌈100 ÷ 16⌉ = 7. Берём большее и +1 (N+1)',
        src: ['form', 'settings'],
      },
      {
        label: 'Один экземпляр',
        value: '1,31 RPS',
        sub: 'батч 16',
        formula:
          '16 запросов ÷ (0,214 с + 499 × 0,024 с). Батч 16 — самый большой, при котором TPOT в норме',
        src: ['auto'],
      },
      {
        label: 'Скорость, p99',
        value: '214 / 24 мс',
        sub: 'по тесту № 2, k 1,5',
        formula:
          'Тест № 2: Llama 3.1 70B на 2 картах H200 — 205 / 23 мс. Пересчитан на 2 000 → 500 ток.',
        src: ['test', 'settings'],
      },
      {
        label: 'В сервере',
        value: '4 экземпляра',
        sub: '8 карт ÷ 2',
        formula: 'В HGX 8 карт, модель на 2 картах → 4 экземпляра. ⌈11 ÷ 4⌉ = 3 сервера',
        src: ['catalog'],
      },
      {
        label: 'Сервер',
        value: '7,8 кВт',
        sub: '1 в стойке, лимит 8 кВт',
        formula: '8 × 0,7 кВт карты + 2,2 кВт платформа. Два сервера в стойку 8 кВт не входят',
        src: ['catalog', 'settings'],
      },
      {
        label: 'Throughput',
        value: '6 636 ток/с',
        sub: 'без запасного',
        formula: '10 экземпляров × 16 запросов ÷ 0,024 с на токен',
        src: [],
      },
      {
        label: 'Электричество',
        value: '3,04 млн руб./год',
        sub: 'PUE 1,56 · 9,50 руб./кВт·ч',
        formula: '23,4 кВт × 1,56 × 8 760 ч × 9,50 руб./кВт·ч',
        src: ['settings'],
      },
    ],
    // TCO накопительно по годам: CAPEX + электричество + гарантия со 2-го года
    years: [98.7, 111.3, 124.0, 136.6, 149.2],
    // Подсказка к статусу скорости — какие тесты использованы
    speedNote: 'Похожие тесты № 1, 2, 4 · k 1,5',
  },
  {
    id: 'c500',
    gpu: 'MetaX C500 64 ГБ',
    platform: 'MetaX-сервер, 8 карт',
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
    testKey: 'Llama 3.3 70B · 4 карты MetaX C500',
    tune: { gpu: 'MetaX C500', w: 'BF16', kv: '16 бит', tp: 4, instances: 14, margin: 20 },
    speedNote: 'Похожих тестов нет — по формуле, k по умолчанию 1,5',
  },
  {
    id: 'h100',
    gpu: 'H100 80 ГБ SXM',
    platform: 'HGX, 8 карт SXM',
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
    tune: { gpu: 'H100', w: 'BF16', kv: '16 бит', tp: 4, instances: 8, margin: 20 },
    speedNote: 'Тест № 1: та же модель и 4 карты H100',
  },
];

export const rejected: {
  id: string;
  name: string;
  reason: string;
  fix: string;
  tune: TuningConfig;
}[] = [
  {
    id: 'rtx4090',
    name: 'RTX 4090 24 ГБ в PCIe-сервере на 8 карт',
    reason: 'не хватает 9,7 ГБ видеопамяти даже на 8 картах',
    fix: 'веса в INT4 — поместится на 8 картах',
    tune: { gpu: 'RTX 4090', w: 'BF16', kv: '16 бит', tp: 8, instances: 4, margin: 20 },
  },
  {
    id: 'mi300x',
    name: 'MI300X 192 ГБ в HGX на 8 карт SXM',
    reason: 'карта OAM не ставится в HGX',
    fix: 'нужен сервер под OAM — добавить в каталог',
    tune: { gpu: 'MI300X', w: 'BF16', kv: '16 бит', tp: 1, instances: 11, margin: 20 },
  },
];
