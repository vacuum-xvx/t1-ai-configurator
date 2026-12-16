import { useSyncExternalStore } from 'react';
import { api } from '@/api';
import type { Stand, StandJob, WorkerStatus } from '@/api-types';
import { priceFeed, type PriceFeedStatus } from '@/lib/priceFeed';

// «Сервис»: что сейчас мешает работать. Без отдельных таблиц и рассылок – собираем из того,
// что уже отдают стенды, заявки, исполнители и сервис цен. Уведомления – только внутри сервиса.

export type Problem = {
  key: string;
  level: 'error' | 'warn';
  title: string;
  detail?: string;
  to: string;
};

export type ServiceSnapshot = {
  loadedAt: number;
  stands: Stand[] | null;
  jobs: StandJob[] | null;
  workers: WorkerStatus | null;
  prices: PriceFeedStatus | null;
  pricesError: string | null;
  problems: Problem[];
};

const REFRESH_MS = 60_000;
const DAY_MS = 24 * 60 * 60 * 1000;
const ACTIVE: StandJob['status'][] = ['QUEUED', 'ASSIGNED', 'RUNNING', 'CANCELLING'];

let snapshot: ServiceSnapshot | null = null;
let timer: number | null = null;
let users = 0;
const listeners = new Set<() => void>();

function findProblems(s: Omit<ServiceSnapshot, 'problems' | 'loadedAt'>): Problem[] {
  const list: Problem[] = [];
  const now = Date.now();
  if (!s.stands || !s.jobs || !s.workers)
    list.push({
      key: 'partial',
      level: 'warn',
      title: 'Не удалось получить часть данных',
      detail: [!s.stands && 'Стенды', !s.jobs && 'Заявки', !s.workers && 'Исполнители']
        .filter(Boolean)
        .join(' · '),
      to: '/service',
    });
  for (const stand of s.stands ?? []) {
    if (stand.status === 'OFFLINE' && stand.acceptingJobs) {
      list.push({
        key: 'stand-' + stand.id,
        level: 'error',
        title: 'Стенд не на связи: ' + stand.name,
        detail: stand.lastSeenAt
          ? 'Последний раз – ' + new Date(stand.lastSeenAt).toLocaleString('ru-RU')
          : undefined,
        to: '/stands',
      });
    }
  }
  const jobs = s.jobs ?? [];
  const waiting = jobs.filter((job) => job.status === 'QUEUED');
  const free = (s.stands ?? []).filter(
    (stand) =>
      stand.status === 'ONLINE' &&
      stand.acceptingJobs &&
      !stand.runningJobsCount &&
      !stand.cleanupRequired &&
      !stand.gpuBusyReason
  );
  if (waiting.length > 0 && s.stands && free.length === 0) {
    list.push({
      key: 'queue',
      level: 'warn',
      title: `Заявок в очереди: ${waiting.length}, свободных стендов нет`,
      to: '/service',
    });
  }
  const failed = jobs.filter(
    (job) => job.status === 'FAILED' && job.finishedAt && now - Date.parse(job.finishedAt) < DAY_MS
  );
  if (failed.length > 0) {
    list.push({
      key: 'failed',
      level: 'warn',
      title: `Тестов упало за сутки: ${failed.length}`,
      // Под общим числом – только последняя: подписываем, чья это ошибка, чтобы не казалась общей
      detail: failed[0].error
        ? `Последняя – №${failed[0].id}${failed[0].variant?.model?.name ? ', ' + failed[0].variant.model.name : ''}: ` +
          failed[0].error.slice(0, 600)
        : undefined,
      to: '/tests',
    });
  }
  if (
    s.workers?.online === 0 &&
    (s.stands?.some((s) => s.ssh?.enabled || s.api?.enabled) || waiting.some((j) => j.clusterPlan))
  ) {
    list.push({
      key: 'workers',
      level: 'error',
      title: 'Нет связи с benchmark-worker',
      detail:
        'Для запуска по SSH и API нужен исполнитель. Стенды с собственным агентом могут работать отдельно.',
      to: '/service',
    });
  }
  if (s.pricesError) {
    list.push({ key: 'prices', level: 'warn', title: 'Сервис цен не отвечает', to: '/service' });
  }
  for (const source of s.prices?.sources ?? []) {
    if (source.error) {
      list.push({
        key: 'price-' + source.name,
        level: 'warn',
        title: 'Прайс не загрузился: ' + (source.title ?? source.name),
        detail: source.error.slice(0, 600),
        to: '/service',
      });
    } else if (source.fetchedAt && now - Date.parse(source.fetchedAt) > 2 * DAY_MS) {
      list.push({
        key: 'price-old-' + source.name,
        level: 'warn',
        title: 'Цены устарели: ' + (source.title ?? source.name),
        detail: 'Обновлялись ' + new Date(source.fetchedAt).toLocaleDateString('ru-RU'),
        to: '/service',
      });
    }
  }
  return list.sort((a, b) => (a.level === b.level ? 0 : a.level === 'error' ? -1 : 1));
}

export async function refreshService() {
  const settle = <T>(promise: Promise<T>) =>
    promise.then(
      (value) => ({ value, error: null as string | null }),
      (cause: Error) => ({ value: null, error: cause?.message || 'ошибка' })
    );
  const [stands, jobs, workers, prices] = await Promise.all([
    settle(api.getStands()),
    settle(api.getStandJobs()),
    settle(api.getWorkerStatus()),
    settle(priceFeed.status()),
  ]);
  const base = {
    stands: stands.value,
    jobs: jobs.value,
    workers: workers.value,
    prices: prices.value,
    pricesError: prices.error,
  };
  snapshot = { ...base, loadedAt: Date.now(), problems: findProblems(base) };
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  users += 1;
  if (users === 1) {
    void refreshService();
    timer = window.setInterval(() => void refreshService(), REFRESH_MS);
  }
  return () => {
    listeners.delete(listener);
    users -= 1;
    if (users === 0 && timer != null) {
      window.clearInterval(timer);
      timer = null;
    }
  };
}

/** Сводка сервиса (null – ещё грузится). Обновляется раз в минуту, пока кто-то смотрит. */
export function useService() {
  return useSyncExternalStore(subscribe, () => snapshot);
}

export function activeJobs(jobs: StandJob[] | null) {
  return (jobs ?? []).filter((job) => ACTIVE.includes(job.status));
}
