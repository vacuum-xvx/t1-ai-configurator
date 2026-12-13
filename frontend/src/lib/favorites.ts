import { useEffect, useSyncExternalStore } from 'react';
import { api } from '@/api';
import type { Favorite, FavoriteKind } from '@/api-types';

// Избранное одно на всё приложение: звёздочка в каталоге сразу видна в профиле и наоборот.
let favorites: Favorite[] | null = null;
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();

const key = (kind: FavoriteKind, id: number) => kind + ':' + id;
let keys = new Set<string>();

function publish(next: Favorite[]) {
  favorites = next;
  keys = new Set(next.map(({ kind, itemId }) => key(kind, itemId)));
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function reloadFavorites() {
  loading = api.getFavorites().then(publish, () => {
    loading = null; // не загрузилось – попробуем при следующем показе
  });
  return loading;
}

/** Список избранного (null – ещё грузится). */
export function useFavorites() {
  useEffect(() => {
    if (!loading) void reloadFavorites();
  }, []);
  return useSyncExternalStore(subscribe, () => favorites);
}

export function useIsFavorite(kind: FavoriteKind, id: number) {
  useEffect(() => {
    if (!loading) void reloadFavorites();
  }, []);
  return useSyncExternalStore(subscribe, () => keys.has(key(kind, id)));
}

/** Переключает звёздочку сразу, а при ошибке сервера возвращает как было. */
export async function toggleFavorite(kind: FavoriteKind, id: number, name: string) {
  const before = favorites ?? [];
  const on = keys.has(key(kind, id));
  publish(
    on
      ? before.filter((item) => !(item.kind === kind && item.itemId === id))
      : [{ kind, itemId: id, name, createdAt: new Date().toISOString() }, ...before]
  );
  try {
    await (on ? api.removeFavorite(kind, id) : api.addFavorite(kind, id));
  } catch (cause) {
    publish(before);
    throw cause;
  }
}
