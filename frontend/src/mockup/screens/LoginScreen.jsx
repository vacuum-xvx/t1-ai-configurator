// Экран входа: крупная, солидная карточка авторизации с правильными пропорциями и два чистых блока User / Admin.
import { useState } from 'react';
import { Icon } from '@iconify/react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useMockup } from '../store/MockupContext';
import { ROLES } from '../data/permissions';
import { go } from '../useHashRoute';

export default function LoginScreen() {
  const { loginWithCredentials, users } = useMockup();
  const [mode, setMode] = useState('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [requestSent, setRequestSent] = useState(false);

  const handleSubmit = (e) => {
    e.preventDefault();
    setError('');
    if (mode === 'request') {
      setRequestSent(true);
      return;
    }
    const res = loginWithCredentials(email, password);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    go('select');
  };

  const instantLogin = (role) => {
    const account = users.find((u) => u.role === role && u.status === 'active');
    if (!account) return;
    const res = loginWithCredentials(account.email, account.password);
    if (res.ok) go('select');
  };

  return (
    <div className="min-h-screen bg-[#F7FAFD] flex flex-col items-center justify-center p-6">
      <div className="mockup-fade-up w-full max-w-[460px] rounded-2xl bg-background border border-border p-10 shadow-sm">
        <div className="flex items-center justify-center gap-3.5 mb-8">
          <svg viewBox="0 0 182.349 130" role="img" aria-label="Т1" className="w-[40px] h-auto">
            <path
              fill="#1DAFF7"
              d="M78.049 51.894L129.78 51.894L129.78 78.236L78.049 78.236L78.049 130L51.732 130L51.732 78.236L0 78.236L0 51.894L51.732 51.894L51.732 0.13L78.049 0.13L78.049 51.894ZM156.032 0L156.032 130L182.349 130L182.349 0L156.032 0Z"
            />
          </svg>
          <span className="text-[23px] font-bold tracking-tight text-foreground">
            ИИ-конфигуратор
          </span>
        </div>

        {mode === 'request' && requestSent ? (
          <div className="text-center py-5 flex flex-col gap-4">
            <Icon icon="solar:check-circle-bold" className="text-4xl text-emerald-600 mx-auto" />
            <div className="font-semibold text-base">Заявка отправлена администратору</div>
            <Button
              variant="outline"
              className="h-11 rounded-xl"
              onClick={() => {
                setMode('login');
                setRequestSent(false);
              }}
            >
              Назад ко входу
            </Button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            <Input
              type="email"
              required
              aria-label="Email"
              placeholder="Email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                setError('');
              }}
              className="h-12 rounded-xl px-4 text-base bg-background focus-visible:ring-0 focus-visible:border-foreground"
            />

            {mode === 'login' ? (
              <Input
                type="password"
                required
                aria-label="Пароль"
                placeholder="Пароль"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  setError('');
                }}
                className="h-12 rounded-xl px-4 text-base bg-background focus-visible:ring-0 focus-visible:border-foreground"
              />
            ) : (
              <Input
                type="text"
                required
                aria-label="Подразделение"
                placeholder="Подразделение"
                className="h-12 rounded-xl px-4 text-base bg-background focus-visible:ring-0 focus-visible:border-foreground"
              />
            )}

            {error && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-700">
                {error}
              </div>
            )}

            <Button
              type="submit"
              className="h-12 w-full rounded-xl bg-foreground hover:bg-foreground/90 text-background font-semibold text-base mt-1"
            >
              {mode === 'login' ? 'Войти' : 'Отправить заявку'}
            </Button>

            {mode === 'login' && (
              <Button
                type="button"
                variant="outline"
                onClick={() => instantLogin(ROLES.USER)}
                className="h-12 w-full rounded-xl font-medium text-base gap-2.5 hover:border-foreground"
              >
                <svg viewBox="0 0 182.35 130" className="w-4.5 h-auto" aria-hidden="true">
                  <path
                    fill="#1DAFF7"
                    d="M78.05 51.89H129.78V78.24H78.05V130H51.73V78.24H0V51.89H51.73V0.13H78.05V51.89ZM156.03 0H182.35V130H156.03V0Z"
                  />
                </svg>
                Войти через SSO
              </Button>
            )}

            <div className="text-center text-sm text-muted-foreground pt-2">
              {mode === 'login' ? (
                <>
                  Нет аккаунта?{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setMode('request');
                      setError('');
                    }}
                    className="font-semibold text-foreground hover:underline"
                  >
                    Запросить доступ
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setError('');
                  }}
                  className="font-semibold text-foreground hover:underline"
                >
                  Вернуться ко входу
                </button>
              )}
            </div>
          </form>
        )}
      </div>

      {/* Быстрый вход – два аккуратных крупных блока User и Admin */}
      <div className="mockup-fade-up w-full max-w-[460px] mt-3.5 grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => instantLogin(ROLES.USER)}
          className="h-12 rounded-xl border border-border bg-background hover:border-foreground text-base font-semibold text-foreground transition-colors shadow-2xs"
        >
          User
        </button>
        <button
          type="button"
          onClick={() => instantLogin(ROLES.ADMIN)}
          className="h-12 rounded-xl border border-border bg-background hover:border-foreground text-base font-semibold text-foreground transition-colors shadow-2xs"
        >
          Admin
        </button>
      </div>
    </div>
  );
}
