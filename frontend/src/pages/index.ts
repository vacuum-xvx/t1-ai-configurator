export const ownEquipmentResultTitle = 'Результат проверки оборудования';

export const pages: Record<string, { section: string; title: string; text?: string }> = {
  '/': {
    section: 'Расчёты',
    title: 'Конфигуратор',
  },
  '/result': {
    section: 'Расчёты',
    title: 'Результат подбора',
  },
  '/compare': {
    section: 'Расчёты',
    title: 'Сравнения',
    text: 'Здесь будет сравнение двух вариантов.',
  },
  '/history': { section: 'Расчёты', title: 'История', text: 'Здесь будут сохранённые расчёты.' },
  '/catalog': {
    section: 'Справочники',
    title: 'Каталог',
    text: 'Здесь будут модели, GPU и конфигурации.',
  },
  '/tests': {
    section: 'Справочники',
    title: 'Тесты скорости',
  },
  '/stands': {
    section: 'Справочники',
    title: 'Стенды',
  },
  '/users': { section: 'Администрирование', title: 'Пользователи' },
  '/profile': { section: 'Аккаунт', title: 'Профиль' },
  '/service': { section: 'Администрирование', title: 'Сервис' },
  '/settings': {
    section: 'Администрирование',
    title: 'Настройки',
  },
};
