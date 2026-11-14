// Экран 7 «Стенд» — макет дашборда Grafana
export const tiles = [
  { label: 'TTFT p99', value: '380 мс' },
  { label: 'ITL p99', value: '33 мс' },
  { label: 'Запросов в работе / в очереди', value: '16 / 0' },
  { label: 'KV-кэш занят', value: '41 %' },
  { label: 'Заявок готово / ошибка', value: '12 / 1' },
  { label: 'С последнего успешного прогона', value: '3 мин' },
];

// 31 точка — по минуте за последние 30 минут; ряды фиксированные, чтобы макет не «прыгал»
const minutes = Array.from({ length: 31 }, (_, i) => i);

export const timeLabels = minutes.map((i) => (i === 30 ? 'сейчас' : `−${30 - i} мин`));

export const ttft = minutes.map((i) =>
  Math.round(377 + 4 * Math.sin(i / 2.3) + (i % 7 === 3 ? 3 : 0))
);

export const inWork = minutes.map((i) => (i % 10 === 0 ? 14 : 16));

export const queued = minutes.map((i) => (i === 12 || i === 13 ? 2 : 0));

export const alerts = [
  'AppDown',
  'High5xxRate',
  'PostgresDown',
  'DiskSpaceLow',
  'PodCrashLooping',
  'BackupTooOld',
  'StandAgentDown',
];
