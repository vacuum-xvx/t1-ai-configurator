import { useRef, useState, type FormEvent } from 'react';
import { getApiError } from '@/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

type LoginCredentials = { email: string; password: string };
type LoginRole = 'USER' | 'ADMIN';

interface LoginPageProps {
  onLogin: (credentials: LoginCredentials) => Promise<void>;
  onMockLogin?: (role: LoginRole) => Promise<void>;
}

export default function LoginPage({ onLogin, onMockLogin }: LoginPageProps) {
  const requestPending = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  async function logIn(action: () => Promise<void>) {
    if (requestPending.current) return;
    requestPending.current = true;
    setPending(true);
    setError('');
    try {
      await action();
    } catch (cause) {
      const failure = getApiError(cause);
      setError(
        failure.status === 401
          ? 'Неверный email или пароль.'
          : failure.message || 'Не удалось войти. Попробуйте ещё раз.'
      );
    } finally {
      requestPending.current = false;
      setPending(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get('email') ?? '').trim();
    const password = String(form.get('password') ?? '');
    void logIn(() => onLogin({ email, password }));
  }

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-[#F7FAFD] px-4 py-6 dark:bg-background">
      <section
        aria-labelledby="login-title"
        className="w-full max-w-[460px] rounded-2xl border border-border bg-background p-6 shadow-sm sm:p-10"
      >
        <div className="mb-8 flex items-center justify-center gap-3.5">
          <svg viewBox="0 0 182.349 130" aria-hidden="true" className="h-auto w-10 shrink-0">
            <path
              fill="#1DAFF7"
              d="M78.049 51.894L129.78 51.894L129.78 78.236L78.049 78.236L78.049 130L51.732 130L51.732 78.236L0 78.236L0 51.894L51.732 51.894L51.732 0.13L78.049 0.13L78.049 51.894ZM156.032 0L182.349 0L182.349 130L156.032 130L156.032 0Z"
            />
          </svg>
          <h1 id="login-title" className="text-[23px] font-bold tracking-tight text-foreground">
            ИИ-конфигуратор
          </h1>
        </div>

        <form className="flex flex-col gap-4" aria-busy={pending} onSubmit={submit}>
          <div>
            <label htmlFor="login-email" className="sr-only">
              Email
            </label>
            <Input
              id="login-email"
              name="email"
              type="email"
              autoComplete="username"
              placeholder="Email"
              required
              disabled={pending}
              onChange={() => setError('')}
              className="h-12 rounded-xl bg-background px-4 text-base md:text-base"
            />
          </div>
          <div>
            <label htmlFor="login-password" className="sr-only">
              Пароль
            </label>
            <Input
              id="login-password"
              name="password"
              type="password"
              autoComplete="current-password"
              placeholder="Пароль"
              required
              disabled={pending}
              onChange={() => setError('')}
              className="h-12 rounded-xl bg-background px-4 text-base md:text-base"
            />
          </div>

          {error && (
            <p
              role="alert"
              className="rounded-xl border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-sm text-destructive"
            >
              {error}
            </p>
          )}

          <Button
            type="submit"
            disabled={pending}
            className="mt-1 h-12 w-full rounded-xl bg-foreground text-base font-semibold text-background hover:bg-foreground/90"
          >
            {pending ? 'Входим…' : 'Войти'}
          </Button>
        </form>
      </section>

      {import.meta.env.DEV && onMockLogin && (
        <div
          aria-label="Тестовый вход"
          className="mt-3.5 grid w-full max-w-[460px] grid-cols-2 gap-3"
        >
          <Button
            type="button"
            variant="outline"
            disabled={pending}
            onClick={() => void logIn(() => onMockLogin('USER'))}
            className="h-12 rounded-xl text-base font-semibold"
          >
            User
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={pending}
            onClick={() => void logIn(() => onMockLogin('ADMIN'))}
            className="h-12 rounded-xl text-base font-semibold"
          >
            Admin
          </Button>
        </div>
      )}
    </main>
  );
}
