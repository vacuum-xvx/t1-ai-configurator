// Матрица прав доступа (строго по документу «матрица прав.docx») и стартовые учётные записи демо.

export const ROLES = {
  ADMIN: 'ADMIN',
  USER: 'USER',
};

export const PERMISSIONS = {
  // Справочники
  'catalog.view': [ROLES.USER, ROLES.ADMIN],
  'catalog.create': [ROLES.ADMIN],
  'catalog.edit': [ROLES.ADMIN],
  'catalog.delete': [ROLES.ADMIN],
  'catalog.import': [ROLES.ADMIN],

  // Тесты и расчёты
  'calc.create': [ROLES.USER, ROLES.ADMIN],
  'tests.view': [ROLES.USER, ROLES.ADMIN],
  'tests.runOwn': [ROLES.USER, ROLES.ADMIN],
  'tests.compare': [ROLES.USER, ROLES.ADMIN],
  'tests.confidence': [ROLES.USER, ROLES.ADMIN],
  'tests.delete': [ROLES.ADMIN],

  // Стенды и агенты
  'stands.view': [ROLES.USER, ROLES.ADMIN],
  'stands.connect': [ROLES.USER, ROLES.ADMIN],
  'stands.manageRegistry': [ROLES.USER, ROLES.ADMIN],
  'stands.delete': [ROLES.ADMIN],

  // Настройки
  'settings.view': [ROLES.USER, ROLES.ADMIN],
  'settings.editCoefficients': [ROLES.ADMIN],
  'settings.addTcoItem': [ROLES.USER, ROLES.ADMIN],
  'settings.editFormulas': [ROLES.ADMIN],

  // Сервис: очередь и квоты, автоимпорт, оповещения, журнал действий
  'service.manage': [ROLES.ADMIN],

  // Пользователи
  'users.view': [ROLES.ADMIN],
  'users.create': [ROLES.ADMIN],
  'users.assignRole': [ROLES.ADMIN],
  'users.block': [ROLES.ADMIN],
  'users.unblock': [ROLES.ADMIN],
  'users.delete': [ROLES.ADMIN],
};

export function hasPermission(role, action) {
  if (!role) return false;
  const allowed = PERMISSIONS[action];
  return allowed ? allowed.includes(role) : false;
}

// Полная таблица из «матрица прав.docx» для отображения в разделе «Пользователи → Матрица прав»
export const permissionMatrixGroups = [
  {
    group: 'Справочники',
    rows: [
      { action: 'Просмотр каталога моделей, платформ, GPU, конфигураций', user: true, admin: true },
      {
        action: 'Добавление в каталог модели, платформы, GPU, конфигурации (и API)',
        user: false,
        admin: true,
      },
      { action: 'Редактирование модели, платформы, GPU, конфигурации', user: false, admin: true },
      { action: 'Удаление модели, платформы, GPU, тестов, конфигурации', user: false, admin: true },
      { action: 'Импорт каталогов из CSV', user: false, admin: true },
    ],
  },
  {
    group: 'Тесты и расчёты',
    rows: [
      { action: 'Создание нового расчёта', user: true, admin: true },
      { action: 'Просмотр результатов тестов', user: true, admin: true },
      { action: 'Запуск теста на своём оборудовании и стенде', user: true, admin: true },
      { action: 'Просмотр сравнений тестов и конфигураций', user: true, admin: true },
      {
        action: 'Просмотр уровня достоверности (подтверждено / с поправкой / оценка)',
        user: true,
        admin: true,
      },
    ],
  },
  {
    group: 'Стенды и агенты',
    rows: [
      { action: 'Просмотр подключённых стендов и образов движков', user: true, admin: true },
      {
        action: 'Подключение стенда по SSH / токену и добавление Registry',
        user: true,
        admin: true,
      },
      { action: 'Удаление корпоративных стендов из пула', user: false, admin: true },
    ],
  },
  {
    group: 'Настройки',
    rows: [
      { action: 'Просмотр настроек коэффициентов расчёта', user: true, admin: true },
      { action: 'Редактирование настроек коэффициентов расчёта', user: false, admin: true },
      { action: 'Добавление статьи затрат TCO', user: true, admin: true },
      { action: 'Изменение формул расчёта', user: false, admin: true },
    ],
  },
  {
    group: 'Пользователи',
    rows: [
      { action: 'Просмотр списка пользователей', user: false, admin: true },
      { action: 'Добавление нового пользователя', user: false, admin: true },
      { action: 'Назначение роли USER / ADMIN', user: false, admin: true },
      { action: 'Блокировка пользователя', user: false, admin: true },
      { action: 'Разблокировка пользователя', user: false, admin: true },
      { action: 'Удаление пользователя', user: false, admin: true },
    ],
  },
];

export const initialUsers = [
  {
    id: 1,
    name: 'Елизавета Бедина',
    email: 'admin@t1-configurator.ru',
    password: 'admin',
    department: 'Архитектура ИИ-платформ',
    role: ROLES.ADMIN,
    status: 'active',
    lastLogin: '02.12.2026 14:10',
  },
  {
    id: 2,
    name: 'Алексей Смирнов',
    email: 'user@t1-configurator.ru',
    password: 'user',
    department: 'Пресейл инфраструктурных решений',
    role: ROLES.USER,
    status: 'active',
    lastLogin: '02.12.2026 13:45',
  },
  {
    id: 3,
    name: 'Никита Шутов',
    email: 'n.shutov@t1-configurator.ru',
    password: 'admin',
    department: 'DevOps и стенд симуляции',
    role: ROLES.ADMIN,
    status: 'active',
    lastLogin: '02.12.2026 11:20',
  },
  {
    id: 4,
    name: 'Мария Ковалёва',
    email: 'm.kovaleva@t1-configurator.ru',
    password: 'user',
    department: 'Коммерческий пресейл',
    role: ROLES.USER,
    status: 'active',
    lastLogin: '01.12.2026 18:05',
  },
  {
    id: 5,
    name: 'Дмитрий Орлов',
    email: 'd.orlov@t1-configurator.ru',
    password: 'user',
    department: 'Отдел расчётов ЦОД',
    role: ROLES.USER,
    status: 'active',
    lastLogin: '29.11.2026 16:30',
  },
  {
    id: 6,
    name: 'Игорь Морозов',
    email: 'i.morozov@t1-configurator.ru',
    password: 'user',
    department: 'Внешний подрядчик',
    role: ROLES.USER,
    status: 'blocked',
    lastLogin: '14.11.2026 09:12',
  },
  {
    id: 7,
    name: 'Анна Волкова',
    email: 'a.volkova@t1-configurator.ru',
    password: 'user',
    department: 'Финансовый анализ TCO',
    role: ROLES.USER,
    status: 'active',
    lastLogin: '28.11.2026 15:40',
  },
];
