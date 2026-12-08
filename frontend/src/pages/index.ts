export const ownEquipmentResultTitle = 'Результат проверки оборудования';

export const pages: Record<string, { section: string; title: string; text?: string }> = {
  '/': {
    section: 'Расчёты',
    title: 'Новый расчёт',
    text: 'Здесь будет форма подбора конфигурации.',
  },
  '/own': { section: 'Расчёты', title: 'Своё оборудование' },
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
  '/settings': {
    section: 'Администрирование',
    title: 'Настройки',
  },
};
