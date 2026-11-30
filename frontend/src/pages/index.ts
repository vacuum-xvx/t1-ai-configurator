// Разделы меню: адрес → раздел и название для хлебных крошек и заглушки страницы
export const pages: Record<string, { section: string; title: string; text?: string }> = {
  '/': {
    section: 'Расчёты',
    title: 'Новый расчёт',
    text: 'Здесь будет форма подбора конфигурации.',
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
  '/settings': {
    section: 'Администрирование',
    title: 'Настройки',
  },
};
