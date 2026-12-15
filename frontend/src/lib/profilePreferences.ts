import { useState } from 'react';
import { toast } from 'sonner';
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
      'Раз в сутки проверяем до 100 ваших последних расчётов. Если в каталоге данные модели, характеристики или цена GPU старше 90 дней, покажем предупреждение в приложении.',
  },
  {
    key: 'weeklyDigest',
    title: 'Сводка раз в неделю',
    description:
      'Раз в 7 дней показываем в приложении, сколько добавилось моделей, GPU и тестов. При первом включении запоминаем каталог в этом браузере. Если изменений нет, сообщение не появится.',
  },
] as const;

type NotificationKey = (typeof notificationSettings)[number]['key'];
export type NotificationPreferences = Record<NotificationKey, boolean>;
// Избранное хранит бэкенд (lib/favorites); здесь – только какие всплывающие уведомления показывать
type ProfilePreferences = {
  notifications: NotificationPreferences;
};

const defaults: ProfilePreferences = {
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
    setNotification(name: NotificationKey, enabled: boolean) {
      const current = readPreferences(key);
      save({ ...current, notifications: { ...current.notifications, [name]: enabled } });
    },
  };
}
