// Экран 6 «Настройки» (Ф2.3) — коэффициенты по группам, статьи затрат и версии.
// Значения — строки с запятой, как их вводит человек. source — короткая подпись, url — ссылка.
export type SettingValue = string | boolean;

interface MockSetting {
  id: string;
  name: string;
  value: SettingValue;
  source: string;
  unit?: string;
  url?: string;
}

export const groups: { title: string; items: MockSetting[] }[] = [
  {
    title: 'Память',
    items: [
      { id: 'vram', name: 'Доля видеопамяти под модель', value: '0,9', source: 'по умолчанию' },
      { id: 'act', name: 'Запас на активации', value: '1,2', source: 'по умолчанию' },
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
    title: 'Масштабирование',
    items: [
      { id: 'margin', name: 'Запас по RPS', value: '20', unit: '%', source: 'по умолчанию' },
      { id: 'reserve', name: 'Запасной экземпляр (N+1)', value: true, source: 'по умолчанию' },
      { id: 'rack', name: 'Лимит стойки', value: '8', unit: 'кВт', source: 'по умолчанию' },
    ],
  },
  {
    title: 'Стоимость',
    items: [
      { id: 'horizon', name: 'Горизонт TCO', value: '5', unit: 'лет', source: 'по умолчанию' },
      {
        id: 'pue',
        name: 'PUE',
        value: '1,56',
        source: 'Uptime Institute · 2024',
        url: 'https://uptimeinstitute.com/',
      },
      {
        id: 'tariff',
        name: 'Тариф без НДС',
        value: '9,50',
        unit: 'руб./кВт·ч',
        source: 'Мосэнергосбыт · 11.2026',
        url: 'https://www.mosenergosbyt.ru/',
      },
      {
        id: 'warranty',
        name: 'Гарантия в год',
        value: '10',
        unit: '% CAPEX',
        source: 'по умолчанию',
      },
    ],
  },
];

// Статьи затрат TCO: включённая статья показывает поле значения.
// value: null — значение берётся из коэффициентов выше
export interface MockCost {
  id: string;
  name: string;
  how: string;
  value: string | null;
  on: boolean;
  isNew?: boolean;
}

export const costs: MockCost[] = [
  { id: 'power', name: 'Электричество', how: 'мощность × PUE × тариф', value: null, on: true },
  { id: 'warranty', name: 'Гарантия', how: '% CAPEX в год со 2-го года', value: null, on: true },
  { id: 'rackRent', name: 'Аренда стойки', how: 'руб. за стойку в месяц', value: '', on: false },
  { id: 'licenses', name: 'Лицензии на ПО', how: 'руб. за сервер в год', value: '', on: false },
];

// Отличия старых версий от следующей за ней: № 2 — PUE был 1,60; № 1 — ещё и тариф 7,00
export const versionDiffs: Partial<Record<number, Record<string, SettingValue>>> = {
  2: { pue: '1,60' },
  1: { pue: '1,60', tariff: '7,00' },
};

export const versions = [
  { id: 3, date: '13.11.2026', author: 'Лиза', comment: 'PUE по Uptime Institute 2024' },
  { id: 2, date: '12.11.2026', author: 'Лиза', comment: 'Тариф Мосэнергосбыта' },
  { id: 1, date: '11.11.2026', author: 'Лиза', comment: 'Первая версия' },
];
