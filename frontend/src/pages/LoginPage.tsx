import { useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { getApiError, type LoginCredentials } from '@/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PasswordInput } from '@/components/ui/password-input';
import JuryLoginButton from '@/components/ui/JuryLoginButton';

interface LoginPageProps {
  onLogin: (credentials: LoginCredentials) => Promise<void>;
}

export default function LoginPage({ onLogin }: LoginPageProps) {
  const requestPending = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');

  async function logIn(credentials: LoginCredentials) {
    if (requestPending.current) return;
    requestPending.current = true;
    setPending(true);
    setError('');
    try {
      await onLogin(credentials);
    } catch (cause) {
      const failure = getApiError(cause);
      setError(
        failure.status === 401
          ? 'Неверный логин или пароль.'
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
    const username = String(form.get('username') ?? '').trim();
    const password = String(form.get('password') ?? '').trim();
    void logIn({ username, password });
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
            <label htmlFor="login-username" className="sr-only">
              Логин
            </label>
            <Input
              id="login-username"
              name="username"
              type="text"
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              placeholder="Логин"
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
            <PasswordInput
              id="login-password"
              name="password"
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
        <JuryLoginButton className="mt-3 h-12 w-full rounded-xl bg-background text-foreground ring-border hover:bg-muted" />
      </section>
      <Link to="/welcome" className="mt-5 text-sm text-link hover:underline">
        О сервисе
      </Link>
    </main>
  );
}
