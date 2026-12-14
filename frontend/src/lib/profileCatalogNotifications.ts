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

function olderThan(date: string | null | undefined, cutoff: number) {
  return Boolean(date && Date.parse(date) < cutoff);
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
      const [models, gpus] = await Promise.all([api.getModels(), api.getGpus(signal)]);
      if (signal.aborted) return;
      const current = readSnapshot(key);
      const next = { ...current };

      if (checkStale && now - (current.lastStaleCheck ?? 0) >= day) {
        const calculations = await getOwnCalculations(username, signal, 100);
        if (signal.aborted) return;
        const cutoff = now - 90 * day;
        const oldModels = new Set(
          models.filter((model) => olderThan(model.sourceDate, cutoff)).map(({ name }) => name)
        );
        const oldGpus = new Set(
          gpus
            .filter((gpu) => olderThan(gpu.sourceDate, cutoff) || olderThan(gpu.priceDate, cutoff))
            .map(({ name }) => name)
        );
        const count = calculations.filter(
          ({ modelName, gpuName }) =>
            (modelName && oldModels.has(modelName)) || (gpuName && oldGpus.has(gpuName))
        ).length;
        next.lastStaleCheck = now;
        if (count)
          toast.warning('Данные в расчётах устарели', {
            description: 'Расчётов с данными старше 90 дней: ' + count,
          });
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
        const before = current.digest;
        next.digest = snapshot;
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
          if (counts.some(Boolean))
            toast.info('Сводка каталога', {
              description: `Моделей: ${counts[0]} · GPU: ${counts[1]} · тестов: ${counts[2]}`,
            });
        }
      }
      localStorage.setItem(key, JSON.stringify(next));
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

    void run();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [username, staleData, weeklyDigest]);
}
