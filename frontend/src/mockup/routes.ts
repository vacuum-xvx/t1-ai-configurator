// Разделы и названия экранов в точном соответствии с основным сайтом (Layout.jsx).
export const menu = [
  {
    section: 'РАСЧЁТЫ',
    items: [
      { id: 'select', title: 'Новый расчёт', icon: 'solar:calculator-linear' },
      { id: 'own', title: 'Своё оборудование', icon: 'solar:server-square-linear' },
      { id: 'compare', title: 'Сравнения', icon: 'solar:chart-2-linear' },
    ],
  },
  {
    section: 'СПРАВОЧНИКИ',
    items: [
      { id: 'catalog', title: 'Каталог', icon: 'solar:database-linear' },
      { id: 'tests', title: 'Тесты скорости', icon: 'solar:stopwatch-linear' },
    ],
  },
  {
    section: 'АДМИНИСТРИРОВАНИЕ',
    items: [
      { id: 'stands', title: 'Стенды', icon: 'solar:server-path-linear' },
      { id: 'settings', title: 'Настройки', icon: 'solar:tuning-2-linear' },
      {
        id: 'service',
        title: 'Сервис',
        icon: 'solar:shield-check-linear',
        permission: 'service.manage',
      },
      {
        id: 'users',
        title: 'Пользователи',
        icon: 'solar:users-group-rounded-linear',
        permission: 'users.view',
      },
    ],
  },
];

export type MockupRoute =
  | 'select'
  | 'result'
  | 'own'
  | 'compare'
  | 'catalog'
  | 'tests'
  | 'stands'
  | 'settings'
  | 'users'
  | 'profile'
  | 'service';

export const pages: Record<
  MockupRoute | 'login',
  { section: string; title: string; parent?: MockupRoute }
> = {
  login: { section: 'Авторизация', title: 'Вход' },
  select: { section: 'Расчёты', title: 'Новый расчёт' },
  result: { section: 'Расчёты', title: 'Результат подбора', parent: 'select' },
  own: { section: 'Расчёты', title: 'Своё оборудование' },
  compare: { section: 'Расчёты', title: 'Сравнения' },
  catalog: { section: 'Справочники', title: 'Каталог' },
  tests: { section: 'Справочники', title: 'Тесты скорости' },
  stands: { section: 'Администрирование', title: 'Стенды' },
  settings: { section: 'Администрирование', title: 'Настройки' },
  users: { section: 'Администрирование', title: 'Пользователи' },
  profile: { section: 'Аккаунт', title: 'Профиль' },
  service: { section: 'Администрирование', title: 'Сервис' },
};
