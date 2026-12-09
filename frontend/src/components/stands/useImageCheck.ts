import { useEffect, useState } from 'react';
import { api, getApiError } from '@/api';
import type { StandImageCheck, StandImageOnStand } from '@/api-types';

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

/** Итог по образу: стенд, если уже проверял этот образ, иначе сервис. */
export interface ImageVerdict {
  state: 'ok' | 'fail' | 'checking' | 'none';
  source: 'stand' | 'service' | null;
  message: string;
}

export function imageVerdict(
  ref: string,
  service: Pick<ImageCheckState, 'checking' | 'result'>,
  onStand?: StandImageOnStand | null,
  standChecking = false
): ImageVerdict {
  if (!ref) return { state: 'none', source: null, message: '' };
  if (standChecking) {
    return { state: 'checking', source: 'stand', message: 'Проверяем доступ с машины…' };
  }
  // Решающее слово у машины: качать образ будет она
  if (onStand && onStand.image === ref) {
    const ok = onStand.status !== 'FAILED';
    return {
      state: ok ? 'ok' : 'fail',
      source: 'stand',
      message: onStand.message || (ok ? 'Машина видит образ' : 'Машина не видит образ'),
    };
  }
  // С сервиса – только предварительно: машина может видеть Registry иначе
  if (service.checking) {
    return { state: 'checking', source: 'service', message: 'Проверяем доступ к образу…' };
  }
  if (!service.result) return { state: 'none', source: null, message: '' };
  return service.result.ok
    ? { state: 'ok', source: 'service', message: 'Образ доступен' }
    : { state: 'fail', source: 'service', message: service.result.message };
}
