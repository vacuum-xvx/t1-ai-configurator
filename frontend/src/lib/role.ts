import { useOutletContext } from 'react-router';
import type { AuthUser, AuthRole } from '@/api';

export const roleLabels: Record<AuthRole, string> = {
  USER: 'Инженер',
  ADMIN: 'Администратор',
  DEMO: 'Жюри (демо)',
};

/**
 * Вход для жюри: видно всё, что видит администратор, но ничего не меняется – кнопки правки
 * скрыты, бэкенд запись не пускает. Цены закупки размыты, логины и почты замаскированы.
 */
export function useIsDemo() {
  return useOutletContext<AuthUser | undefined>()?.role === 'DEMO';
}
