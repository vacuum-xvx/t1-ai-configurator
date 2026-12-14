import { useState } from 'react';
import { toast } from 'sonner';
import type { CatalogType } from '@/api-types';

export type FavoriteKind = CatalogType | 'test';
export const notificationSettings = [
  { key: 'testDone', title: 'Тест завершён', description: 'Отчёт по вашей заявке готов.' },
  {
    key: 'testFailed',
    title: 'Тест завершился с ошибкой',
    description: 'Прогон прерван или истекло время ожидания.',
  },
  {
    key: 'standOffline',
    title: 'Стенд ушёл в офлайн',
    description: 'Стенд по вашей активной заявке потерял связь.',
  },
  {
    key: 'staleData',
    title: 'Данные устарели',
    description:
      'Характеристики моделей или цены и характеристики GPU в недавних расчётах старше 90 дней.',
  },
  {
    key: 'weeklyDigest',
    title: 'Сводка раз в неделю',
    description: 'Новые GPU, модели и тесты с момента предыдущей сводки в этом браузере.',
  },
] as const;

type NotificationKey = (typeof notificationSettings)[number]['key'];
export type NotificationPreferences = Record<NotificationKey, boolean>;
type ProfilePreferences = {
  favorites: Record<FavoriteKind, number[]>;
  notifications: NotificationPreferences;
};

const defaults: ProfilePreferences = {
  favorites: { model: [], gpu: [], platform: [], config: [], test: [] },
  notifications: {
    testDone: true,
    testFailed: true,
    standOffline: true,
    staleData: false,
    weeklyDigest: false,
  },
};

function readPreferences(key: string): ProfilePreferences {
  try {
    const saved = JSON.parse(
      localStorage.getItem(key) ?? 'null'
    ) as Partial<ProfilePreferences> | null;
    return {
      favorites: { ...defaults.favorites, ...saved?.favorites },
      notifications: { ...defaults.notifications, ...saved?.notifications },
    };
  } catch {
    return defaults;
  }
}

export function useProfilePreferences(username: string) {
  const key = 'configurator.profile.' + encodeURIComponent(username.toLowerCase());
  const [saved, setSaved] = useState(() => ({ key, preferences: readPreferences(key) }));
  const preferences = saved.key === key ? saved.preferences : readPreferences(key);

  function save(next: ProfilePreferences) {
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      toast.error('Не удалось сохранить настройки браузера');
      return;
    }
    setSaved({ key, preferences: next });
  }

  return {
    ...preferences,
    toggleFavorite(kind: FavoriteKind, id: number) {
      const current = readPreferences(key);
      const ids = current.favorites[kind];
      const next = ids.includes(id) ? ids.filter((value) => value !== id) : [...ids, id];
      save({ ...current, favorites: { ...current.favorites, [kind]: next } });
    },
    setNotification(name: NotificationKey, enabled: boolean) {
      const current = readPreferences(key);
      save({ ...current, notifications: { ...current.notifications, [name]: enabled } });
    },
  };
}
