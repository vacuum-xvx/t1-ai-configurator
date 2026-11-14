// Экран 6 «Настройки» — коэффициенты, состав затрат и версии настроек
export const coefficients = [
  { name: 'Доля видеопамяти под модель', value: '0,9', source: 'по умолчанию' },
  { name: 'Запас на активации', value: '1,2', source: 'по умолчанию' },
  { name: 'Запас по RPS', value: '20 %', source: 'по умолчанию' },
  { name: 'Запасной экземпляр модели (N+1)', value: 'включён', source: 'по умолчанию' },
  {
    name: 'Поправка скорости k по умолчанию (TTFT / TPOT)',
    value: '1,5 / 1,5',
    source: 'по похожим тестам',
  },
  { name: 'Лимит мощности стойки', value: '8 кВт', source: 'по умолчанию' },
  { name: 'PUE', value: '1,56', source: 'Uptime Institute, 2024' },
  {
    name: 'Тариф на электричество',
    value: '9,50 руб./кВт·ч без НДС',
    source: 'пример: Мосэнергосбыт, 1-я ценовая категория, СН-II, менее 670 кВт',
  },
  { name: 'Расширенная гарантия', value: '10 % CAPEX в год со 2-го года', source: 'по умолчанию' },
  { name: 'Горизонт TCO', value: '5 лет', source: 'по умолчанию' },
];

export const costs = [
  { id: 'power', name: 'Электричество с учётом PUE', on: true },
  { id: 'warranty', name: 'Расширенная гарантия', on: true },
  { id: 'rack', name: 'Аренда стойки', on: false },
  { id: 'licenses', name: 'Лицензии на ПО', on: false },
];

export const versions = [
  { id: 3, date: '13.11.2026', current: true },
  { id: 2, date: '12.11.2026' },
  { id: 1, date: '11.11.2026' },
];

export const nextVersion = 4;
