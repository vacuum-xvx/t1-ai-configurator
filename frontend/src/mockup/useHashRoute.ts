// Простая навигация по hash: #/result → 'result', #/tests/27 → 'tests/27'.
// Роутер сайта не используется и не меняется.
import { useSyncExternalStore } from 'react';

function subscribe(callback: () => void) {
  window.addEventListener('hashchange', callback);
  return () => window.removeEventListener('hashchange', callback);
}

function getHash() {
  return window.location.hash.replace(/^#\/?/, '');
}

export function useHashRoute() {
  return useSyncExternalStore(subscribe, getHash);
}

export function go(route: string) {
  window.location.hash = `/${route}`;
}
