import { isStale } from '@/lib/catalogAge';
import { useEffect } from 'react';
import { toast } from 'sonner';
import { api } from '@/api';
import { getOwnCalculations } from '@/lib/profileData';
import type { NotificationPreferences } from '@/lib/profilePreferences';

const day = 86_400_000;
const week = 7 * day;
type Snapshot = {
  lastStaleCheck?: number;
  digest?: { at: number; models: number[]; gpus: number[]; tests: number[] };
};

function readSnapshot(key: string): Snapshot {
  try {
    return JSON.parse(localStorage.getItem(key) ?? '{}') ?? {};
  } catch {
    return {};
  }
}

function showStale(count: number, test = false, tab = 'model') {
  toast.warning((test ? 'Тест · ' : '') + 'Данные в расчётах устарели', {
    action: {
      label: 'В каталог',
      onClick: () => window.location.assign('/catalog?tab=' + tab + '&review=1'),
    },
    description: 'Расчётов с данными старше 90 дней: ' + count,
    ...(test && {
      id: 'test-stale',
      duration: 30000,
      closeButton: true,
      position: 'top-right' as const,
    }),
  });
}
function showDigest(counts: number[], test = false) {
  toast.info((test ? 'Тест · ' : '') + 'Сводка каталога', {
    description: `Новых моделей: ${counts[0]} · GPU: ${counts[1]} · тестов: ${counts[2]}`,
    ...(test && {
      id: 'test-week',
      duration: 30000,
      closeButton: true,
      position: 'bottom-right' as const,
    }),
  });
}
export function previewCatalogNotifications() {
  showStale(2, true);
  showDigest([3, 1, 7], true);
}

export function useProfileCatalogNotifications(
  username: string,
  preferences: NotificationPreferences
) {
  const { staleData, weeklyDigest } = preferences;

  useEffect(() => {
    if (!staleData && !weeklyDigest) return;
    const controller = new AbortController();
    const { signal } = controller;
    const key = 'configurator.profile-notices.' + encodeURIComponent(username.toLowerCase());
    let timer: ReturnType<typeof setTimeout>;

    async function check() {
      const now = Date.now();
      const previous = readSnapshot(key);
      const checkStale = staleData && now - (previous.lastStaleCheck ?? 0) >= day;
      const checkDigest = weeklyDigest && now - (previous.digest?.at ?? 0) >= week;
      if (!checkStale && !checkDigest) return;
      const [models, gpus] = await Promise.all([api.getModels(signal), api.getGpus(signal)]);
      if (signal.aborted) return;
      const current = readSnapshot(key);

      if (checkStale && now - (current.lastStaleCheck ?? 0) >= day) {
        const calculations = await getOwnCalculations(username, signal, 100);
        if (signal.aborted) return;
        // Каталог хранит даты без времени. Запись ровно 90 дней назад ещё актуальна.
        const today = new Date(now);
        const oldModels = new Set(
          models.filter((model) => isStale(model.sourceDate, today)).map(({ name }) => name)
        );
        const oldGpus = new Set(
          gpus
            .filter((gpu) => isStale(gpu.sourceDate, today) || isStale(gpu.priceDate, today))
            .map(({ name }) => name)
        );
        const count = calculations.filter(
          ({ modelName, gpuName }) =>
            (modelName && oldModels.has(modelName)) || (gpuName && oldGpus.has(gpuName))
        ).length;
        const latest = readSnapshot(key);
        if (now - (latest.lastStaleCheck ?? 0) >= day) {
          localStorage.setItem(key, JSON.stringify({ ...latest, lastStaleCheck: now }));
          if (count)
            showStale(
              count,
              false,
              calculations.some((c) => c.modelName && oldModels.has(c.modelName)) ? 'model' : 'gpu'
            );
        }
      }

      if (checkDigest && now - (current.digest?.at ?? 0) >= week) {
        const tests = await api.getTests(signal);
        if (signal.aborted) return;
        const snapshot = {
          at: now,
          models: models.map(({ id }) => id),
          gpus: gpus.map(({ id }) => id),
          tests: tests.map(({ id }) => id),
        };
        const latest = readSnapshot(key);
        const before = latest.digest;
        if (before && now - before.at < week) return;
        localStorage.setItem(key, JSON.stringify({ ...latest, digest: snapshot }));
        if (before) {
          const countNew = (latest: number[], baseline: number[]) => {
            const known = new Set(baseline);
            return latest.filter((id) => !known.has(id)).length;
          };
          const counts = [
            countNew(snapshot.models, before.models),
            countNew(snapshot.gpus, before.gpus),
            countNew(snapshot.tests, before.tests),
          ];
          if (counts.some(Boolean)) showDigest(counts);
        }
      }
    }

    async function run() {
      try {
        await check();
      } catch {
        // Снова проверяем, когда данные источника станут доступны.
      } finally {
        if (!signal.aborted) timer = setTimeout(run, 60 * 60 * 1_000);
      }
    }

    timer = setTimeout(run, 4_000);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [username, staleData, weeklyDigest]);
}
