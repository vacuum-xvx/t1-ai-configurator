import { useEffect, useState } from 'react';
import { Icon } from '@iconify/react';
import { toast } from 'sonner';
import { api, getApiError } from '@/api';
import { cn } from '@/lib/utils';

/**
 * «Войти как жюри»: сессия демо-входа без пароля. Кнопки нет, если демо-вход на этом
 * стенде не включён (не задан BOOTSTRAP_DEMO_USERNAME).
 */
export default function JuryLoginButton({ className }: { className?: string }) {
  const [available, setAvailable] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    api.isDemoAvailable(controller.signal).then((value) => {
      if (!controller.signal.aborted) setAvailable(value);
    });
    return () => controller.abort();
  }, []);

  if (!available) return null;
  return (
    <button
      type="button"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        try {
          await api.demoLogin();
          // Полная перезагрузка: страница могла запомнить, что пользователь – гость
          window.location.assign('/');
        } catch (cause) {
          toast.error(getApiError(cause).message || 'Не удалось войти');
        } finally {
          setBusy(false);
        }
      }}
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-full px-6 py-3.5 text-base font-semibold ring-1 transition disabled:opacity-60',
        className
      )}
    >
      <Icon icon="solar:medal-ribbon-star-linear" className="size-5" aria-hidden />
      {busy ? 'Входим…' : 'Войти как жюри'}
    </button>
  );
}
