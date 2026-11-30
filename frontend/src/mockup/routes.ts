// Экраны макета: id — адрес после #/ (например, #/result).
// menu — раздел бокового меню; у «Результата» своего пункта нет, он подсвечивает «Новый подбор».
export const menu = [
  {
    section: 'Расчёты',
    items: [
      { id: 'select', title: 'Новый подбор', icon: 'solar:calculator-linear' },
      { id: 'own', title: 'Своё оборудование', icon: 'solar:server-square-linear' },
      { id: 'compare', title: 'Сравнение', icon: 'solar:chart-2-linear' },
    ],
  },
  {
    section: 'Справочники',
    items: [
      { id: 'catalog', title: 'Каталог', icon: 'solar:database-linear' },
      { id: 'tests', title: 'Тесты скорости', icon: 'solar:stopwatch-linear' },
    ],
  },
  {
    section: 'Администрирование',
    items: [{ id: 'settings', title: 'Настройки', icon: 'solar:tuning-2-linear' }],
  },
];

// Хлебные крошки: раздел и название экрана; parent — какой пункт меню подсветить
export type MockupRoute =
  'select' | 'result' | 'own' | 'compare' | 'catalog' | 'tests' | 'settings';

export const pages: Record<MockupRoute, { section: string; title: string; parent?: MockupRoute }> =
  {
    select: { section: 'Расчёты', title: 'Новый подбор' },
    result: { section: 'Расчёты', title: 'Результат подбора', parent: 'select' },
    own: { section: 'Расчёты', title: 'Своё оборудование' },
    compare: { section: 'Расчёты', title: 'Сравнение' },
    catalog: { section: 'Справочники', title: 'Каталог' },
    tests: { section: 'Справочники', title: 'Тесты скорости' },
    settings: { section: 'Администрирование', title: 'Настройки' },
  };
