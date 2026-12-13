import { useOutletContext } from 'react-router';
import type { AuthUser, AuthRole } from '@/api';

export const roleLabels: Record<AuthRole, string> = {
  USER: 'Инженер',
  ADMIN: 'Администратор',
  DEMO: 'Жюри (демо)',
};

/** Демо-вход для жюри: расчёты, каталог на чтение, сравнения и КП – без стендов и настроек. */
export function useIsDemo() {
  return useOutletContext<AuthUser | undefined>()?.role === 'DEMO';
}

/** Разделы, которых у демо-входа нет: прямая ссылка ведёт на главную. */
export const demoHiddenPaths = ['/tests', '/stands', '/service', '/settings', '/users'];
