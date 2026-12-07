// Стартовые данные раздела «Сервис» (только для администратора):
// - журнал действий (кто, что, где поменял);
// - очередь стенда: квоты и приоритеты;
// - автоимпорт источников по расписанию с отчётом «что изменилось»;
// - оповещения о проблемах стендов и очереди.
// Подписки пользователей на появление тестов – тоже здесь, чтобы все сервисные данные были в одном месте.

export const AUDIT_AREAS = [
  'Каталог',
  'Стенды',
  'Очередь',
  'Импорт',
  'Настройки',
  'Пользователи',
  'Сервис',
];

export const initialAuditLog = [
  {
    id: 'a9',
    at: '02.12.2026 14:15',
    user: 'Алексей Смирнов',
    area: 'Очередь',
    action: 'Создал заявку на тест',
    target: '№ 13 · Qwen3 30B-A3B · 1 карта H200',
  },
  {
    id: 'a8',
    at: '02.12.2026 14:12',
    user: 'Никита Шутов',
    area: 'Очередь',
    action: 'Создал заявку на тест',
    target: '№ 14 · Llama 3.3 70B · 4 карты MetaX C500',
  },
  {
    id: 'a7',
    at: '02.12.2026 13:02',
    user: 'Никита Шутов',
    area: 'Стенды',
    action: 'Поставил стенд на паузу',
    target: 'metax-node-03 · Тестовый сегмент',
    details: 'Плановая перезагрузка драйвера MACA',
  },
  {
    id: 'a6',
    at: '02.12.2026 11:40',
    user: 'Елизавета Бедина',
    area: 'Каталог',
    action: 'Изменил цену',
    target: 'GPU · H200',
    details: '3,05 → 3,20 млн ₽ · источник serverflow · 10.11.2026',
  },
  {
    id: 'a5',
    at: '01.12.2026 18:22',
    user: 'Система',
    area: 'Импорт',
    action: 'Автоимпорт выполнен',
    target: 'gpu-specs → GPU',
    details: 'Новых: 2, изменено: 1, пропущено неполных: 3',
  },
  {
    id: 'a4',
    at: '13.11.2026 16:05',
    user: 'Елизавета Бедина',
    area: 'Настройки',
    action: 'Сохранил версию коэффициентов',
    target: 'Коэффициенты и TCO · № 3',
    details: 'PUE 1,5 → 1,56 по отчёту Uptime Institute 2024',
  },
  {
    id: 'a3',
    at: '12.11.2026 10:30',
    user: 'Елизавета Бедина',
    area: 'Пользователи',
    action: 'Назначил роль ADMIN',
    target: 'Никита Шутов',
  },
  {
    id: 'a2',
    at: '11.11.2026 19:38',
    user: 'Никита Шутов',
    area: 'Стенды',
    action: 'Подключил стенд',
    target: 'it-camp-5 · k3s stand',
    details: 'k3s · ns stand · агент agent-stand-k3s-main',
  },
  {
    id: 'a1',
    at: '11.11.2026 19:35',
    user: 'Никита Шутов',
    area: 'Стенды',
    action: 'Подключил стенд',
    target: 'gpu-lab-h200 · Лаборатория Т1',
    details: 'SSH автоустановка · 2× H200',
  },
];

export const initialServiceSettings = {
  queue: {
    maxActivePerUser: 3, // одновременно в очереди или в работе
    maxPerDay: 10, // заявок на пользователя в сутки
    adminBypass: true, // администраторы не ограничены квотой
    adminPriority: true, // заявки администраторов идут первыми
    runTimeoutMin: 15, // RUN_TIMEOUT агента
    autoRetry: 1, // повторов при таймауте
  },
  alerts: {
    standOfflineMin: 10,
    agentSilentMin: 5,
    queueWaitMin: 30,
    staleDataDays: 90,
    recipients: 'admins', // admins | all
    channels: { inApp: true, email: true },
  },
  imports: [
    {
      id: 'gpu-specs',
      title: 'gpu-specs',
      target: 'GPU',
      url: 'raw.githubusercontent.com/DarkStark9000/gpu-specs',
      schedule: { mode: 'days', days: [0], time: '03:00' }, // days: 0 = пн … 6 = вс
      enabled: true,
      autoApply: false, // false – новые позиции ждут подтверждения админа
      lastRun: '01.12.2026 18:22',
      lastResult: { added: 2, changed: 1, skipped: 3, status: 'ok' },
      changes: [
        // item – новая запись каталога, patch – какие поля меняются у существующей
        {
          name: 'B300 SXM',
          kind: 'new',
          text: 'новая карта · 288 ГБ HBM3e · 1 400 Вт',
          item: {
            vendor: 'NVIDIA',
            memory: 288,
            fp8: 'да',
            form: 'SXM',
            tdp: 1400,
            price: '',
            speedFactor: 1.6,
            tested: 'none',
            testIds: [],
            source: 'gpu-specs · 01.12.2026',
          },
        },
        {
          name: 'MI355X',
          kind: 'new',
          text: 'новая карта · 288 ГБ HBM3E · 1 400 Вт',
          item: {
            vendor: 'AMD',
            memory: 288,
            fp8: 'да',
            form: 'OAM',
            tdp: 1400,
            price: '',
            speedFactor: 1.3,
            tested: 'none',
            testIds: [],
            source: 'gpu-specs · 01.12.2026',
          },
        },
        {
          name: 'H100 SXM',
          kind: 'changed',
          text: 'источник: уточнена цитата из даташита',
          patch: { source: 'gpu-specs · 01.12.2026' },
        },
        { name: 'H100-SXM5 (94GB)', kind: 'skipped', text: 'нет ПСП, TFLOPS и TDP в даташите' },
      ],
    },
    {
      id: 'huggingface',
      title: 'Hugging Face',
      target: 'Модели',
      url: 'huggingface.co/api/models',
      schedule: { mode: 'days', days: [0, 3], time: '03:00' },
      enabled: true,
      autoApply: false,
      lastRun: '30.11.2026 03:00',
      lastResult: { added: 0, changed: 2, skipped: 1, status: 'ok' },
      changes: [
        {
          name: 'Qwen3 30B-A3B (MoE)',
          kind: 'changed',
          text: 'контекст: 32 768 → 131 072 ток.',
          patch: { context: '131 072' },
        },
        {
          name: 'Qwen2.5 72B Instruct',
          kind: 'changed',
          text: 'добавлен hfId',
          patch: { hfId: 'Qwen/Qwen2.5-72B-Instruct' },
        },
        {
          name: 'Llama 3.3 70B Instruct',
          kind: 'skipped',
          text: 'закрытый репозиторий: нужен HF-токен',
        },
      ],
    },
    {
      id: 'mlperf',
      title: 'MLPerf Inference',
      target: 'Тесты скорости',
      url: 'github.com/mlcommons/inference_results_v5.1',
      schedule: { mode: 'release', days: [0], time: '03:00' },
      releaseAware: true, // источник выходит релизами (MLPerf – раунды v5.0, v5.1…) – можно импортировать по выходу нового
      enabled: true,
      autoApply: false,
      lastRun: '10.09.2026 12:00',
      lastResult: { added: 0, changed: 0, skipped: 0, status: 'ok' },
      changes: [],
    },
  ],
};

export const WEEKDAYS = ['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'];

// Короткая подпись расписания для кнопки: «Пн, 03:00», «Будни, 03:00», «Пн, чт · 03:00».
export function scheduleLabel(s) {
  if (s.mode === 'manual') return 'Вручную';
  if (s.mode === 'release') return 'При релизе';
  const days = [...s.days].sort((a, b) => a - b);
  if (days.length === 7) return `Ежедневно, ${s.time}`;
  if (days.join() === '0,1,2,3,4') return `Будни, ${s.time}`;
  const list = days.map((d) => WEEKDAYS[d]).join(', ');
  return `${list[0].toUpperCase()}${list.slice(1)}${days.length > 1 ? ' ·' : ','} ${s.time}`;
}

// Ближайший запуск по расписанию от текущего момента: «пт, 05.12 в 03:00». null – если запусков по времени нет.
export function nextRunLabel(s, now = new Date()) {
  if (s.mode !== 'days' || !s.days.length) return null;
  const [h, m] = s.time.split(':').map(Number);
  for (let i = 0; i <= 7; i++) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i, h, m);
    if (s.days.includes((d.getDay() + 6) % 7) && d > now) {
      const dd = String(d.getDate()).padStart(2, '0');
      const mm = String(d.getMonth() + 1).padStart(2, '0');
      return `${WEEKDAYS[(d.getDay() + 6) % 7]}, ${dd}.${mm} в ${s.time}`;
    }
  }
  return null;
}

export const initialSubscriptions = [
  {
    id: 's1',
    userId: 2,
    model: 'Llama 3.3 70B',
    gpu: 'H200',
    createdAt: '28.11.2026',
    matchedTestId: null,
  },
];
