// «Прочитано» для уведомлений – одно на колокольчик и раздел «Сервис».
// Уведомление – это текущая проблема, а не письмо: «прочитано» действует, пока проблема та же.
// Изменилась (другое число заявок, другая ошибка) – снова непрочитанное.
import { useSyncExternalStore } from 'react';
import type { Problem } from '@/lib/serviceHealth';

const READ_KEY = 'aic-read-notifications';
const listeners = new Set<() => void>();
let cache: { raw: string | null; set: Set<string> } = { raw: null, set: new Set() };

export const problemSignature = ({ key, title, detail }: Problem) =>
  [key, title, detail ?? ''].join('|');

function readSet(): Set<string> {
  const raw = localStorage.getItem(READ_KEY);
  if (raw !== cache.raw) {
    let parsed: string[] = [];
    try {
      parsed = JSON.parse(raw ?? '[]') as string[];
    } catch {
      parsed = [];
    }
    cache = { raw, set: new Set(parsed) };
  }
  return cache.set;
}

function save(next: Set<string>) {
  localStorage.setItem(READ_KEY, JSON.stringify([...next]));
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener('storage', listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', listener);
  };
}

/** Подписи прочитанных уведомлений; обновляется во всех местах сразу. */
export function useReadNotifications() {
  return useSyncExternalStore(subscribe, readSet);
}

/** Открыли уведомление. Храним только подписи текущих проблем – решённые уходят сами. */
export function markProblemRead(problem: Problem, current: Problem[]) {
  const alive = new Set(current.map(problemSignature));
  const next = new Set([...readSet()].filter((item) => alive.has(item)));
  next.add(problemSignature(problem));
  save(next);
}

export function markAllProblemsRead(current: Problem[]) {
  save(new Set(current.map(problemSignature)));
}
