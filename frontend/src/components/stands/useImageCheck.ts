import { useEffect, useState } from 'react';
import { api, getApiError } from '@/api';
import type { StandImageCheck } from '@/api-types';

/** Что проверять. Образ из каталога передаём ссылкой (fullImage) – тот же ключ, что у поля ввода. */
export type ImageCheckTarget = { ref: string } | null;

export interface ImageCheckState {
  checking: boolean;
  result: StandImageCheck | null;
  recheck: () => void;
}

// Общий кэш на всю страницу: таблица, форма и поле стенда видят один и тот же результат
const TTL_MS = 5 * 60 * 1000;
const cache = new Map<string, { at: number; result: StandImageCheck }>();
const inflight = new Map<string, Promise<void>>();
const listeners = new Map<string, Set<() => void>>();

function notify(key: string) {
  listeners.get(key)?.forEach((listener) => listener());
}

function subscribe(key: string, listener: () => void) {
  const set = listeners.get(key) ?? new Set();
  set.add(listener);
  listeners.set(key, set);
  return () => {
    set.delete(listener);
    if (set.size === 0) listeners.delete(key);
  };
}

/** Одна проверка на ключ, сколько бы точек её ни ждали. */
function runCheck(key: string, ref: string): Promise<void> {
  const running = inflight.get(key);
  if (running) return running;
  const promise = api
    .checkStandImage({ ref })
    .then(
      (result) => result,
      (cause): StandImageCheck => ({
        ok: false,
        code: 'UNREACHABLE',
        message: getApiError(cause).message || 'Не удалось проверить образ',
      })
    )
    .then((result) => {
      cache.set(key, { at: Date.now(), result });
    })
    .finally(() => {
      inflight.delete(key);
      notify(key);
    });
  inflight.set(key, promise);
  return promise;
}

/** Сбросить кэш, например после правки образа или Registry: точки перепроверятся. */
export function forgetImageChecks() {
  const keys = [...cache.keys()];
  cache.clear();
  keys.forEach(notify);
}

/** Проверяет доступ к образу (с задержкой после ввода). */
export function useImageCheck(target: ImageCheckTarget, delayMs = 600): ImageCheckState {
  const ref = target?.ref.trim() ?? '';
  const key = ref || null;
  const [, setVersion] = useState(0);

  // Подписка: результат пришёл от другой точки с тем же образом – перерисоваться
  useEffect(() => {
    if (!key) return;
    return subscribe(key, () => setVersion((v) => v + 1));
  }, [key]);

  useEffect(() => {
    if (!key) return;
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < TTL_MS) return;
    const timer = setTimeout(() => void runCheck(key, key), inflight.has(key) ? 0 : delayMs);
    return () => clearTimeout(timer);
  }, [key, delayMs]);

  function recheck() {
    if (!key) return;
    cache.delete(key);
    notify(key);
    void runCheck(key, key);
  }

  const result = key ? (cache.get(key)?.result ?? null) : null;
  return { checking: Boolean(key) && result == null, result, recheck };
}
