// Настройки расчёта: коэффициенты (правка – ADMIN), статьи затрат TCO (добавление – USER и ADMIN по матрице прав),
// формулы расчёта (правка – ADMIN по матрице прав) и история версий.

export const groups = [
  {
    title: 'Память',
    items: [
      {
        id: 'vram',
        name: 'Доля видеопамяти под модель (u_gpu)',
        value: '0,9',
        source: 'по умолчанию vLLM',
      },
      {
        id: 'act',
        name: 'Запас на активации и рантайм (r_w)',
        value: '1,2',
        source: 'методика Т1 v2',
      },
    ],
  },
  {
    title: 'Скорость',
    items: [
      { id: 'kTtft', name: 'Поправка k для TTFT', value: '1,5', source: 'по умолчанию' },
      { id: 'kTpot', name: 'Поправка k для TPOT', value: '1,5', source: 'по умолчанию' },
    ],
  },
  {
    title: 'Масштабирование и стойка',
    items: [
      { id: 'margin', name: 'Запас по RPS', value: '20', unit: '%', source: 'по умолчанию' },
      { id: 'reserve', name: 'Запасной экземпляр (N+1)', value: true, source: 'по умолчанию' },
      { id: 'rack', name: 'Лимит стойки', value: '8', unit: 'кВт', source: 'ТЗ п. 3.3.5' },
    ],
  },
  {
    title: 'Стоимость владения (TCO)',
    items: [
      { id: 'horizon', name: 'Горизонт TCO', value: '5', unit: 'лет', source: 'по умолчанию' },
      {
        id: 'pue',
        name: 'Коэффициент PUE ЦОД',
        value: '1,56',
        source: 'Uptime Institute · 2024',
        url: 'https://uptimeinstitute.com/',
      },
      {
        id: 'tariff',
        name: 'Тариф на электроэнергию без НДС',
        value: '9,50',
        unit: 'руб./кВт·ч',
        source: 'Мосэнергосбыт · 11.2026',
        url: 'https://www.mosenergosbyt.ru/',
      },
      {
        id: 'warranty',
        name: 'Сервисная поддержка и гарантия в год',
        value: '10',
        unit: '% CAPEX',
        source: 'по умолчанию со 2-го года',
      },
    ],
  },
];

export const costs = [
  {
    id: 'power',
    name: 'Электричество и охлаждение',
    how: 'мощность × PUE × тариф',
    value: null,
    on: true,
  },
  {
    id: 'warranty',
    name: 'Расширенная гарантия',
    how: '% CAPEX в год со 2-го года',
    value: null,
    on: true,
  },
  {
    id: 'rackRent',
    name: 'Аренда стойко-места (Colocation)',
    how: 'руб. за стойку в месяц',
    value: '85 000',
    on: false,
  },
  {
    id: 'licenses',
    name: 'Лицензии ПО оркестрации ИИ',
    how: 'руб. за сервер в год',
    value: '240 000',
    on: false,
  },
];

export const initialFormulas = [
  {
    id: 'weights_vram',
    name: 'Память под веса модели',
    expression: 'M_w = N × b_w × r_w',
    note: 'N – все параметры модели, b_w – байт на вес, r_w – запас на активации',
  },
  {
    id: 'kv_token',
    name: 'KV-кэш на 1 токен',
    expression: 'm_kv = 2 × L × max(H_kv, TP) × d × b_kv',
    note: 'При TP > H_kv головы внимания реплицируются на карты',
  },
  {
    id: 'kv_total',
    name: 'Суммарный KV-кэш экземпляра',
    expression: 'M_kv = m_kv × S × (T_in + T_out)',
    note: 'S – одновременные сессии на копию, T_in + T_out – активный контекст',
  },
  {
    id: 'tpot',
    name: 'Задержка генерации токена (TPOT)',
    expression: 'TPOT = k_tpot × (N_акт × b_w + M_kv) ÷ (TP × B_mem)',
    note: 'Для MoE используется N_акт вместо полного N',
  },
  {
    id: 'ttft',
    name: 'Время до первого токена (TTFT)',
    expression: 'TTFT = k_ttft × (2 × N_акт × T_in) ÷ (TP × F_tflops)',
    note: 'Определяется вычислительной мощностью GPU в выбранной точности',
  },
  {
    id: 'tco',
    name: 'Совокупная стоимость владения (TCO)',
    expression:
      'TCO = CAPEX + Y × (P_cl × PUE × 8760 × Тариф) + (Y − 1) × k_гар × CAPEX + Σ Доп_статьи',
    note: 'Горизонт Y лет, сервисная гарантия начисляется со 2-го года',
  },
];

export const versionDiffs = {
  2: { pue: '1,60' },
  1: { pue: '1,60', tariff: '7,00' },
};

export const versions = [
  {
    id: 3,
    date: '13.11.2026',
    author: 'Елизавета Бедина',
    comment: 'PUE по отчёту Uptime Institute 2024',
  },
  {
    id: 2,
    date: '12.11.2026',
    author: 'Елизавета Бедина',
    comment: 'Актуализирован тариф Мосэнергосбыта',
  },
  { id: 1, date: '11.11.2026', author: 'Елизавета Бедина', comment: 'Базовая методика Т1 v2' },
];
