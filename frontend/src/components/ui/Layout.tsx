import { useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useMatch, useNavigate } from 'react-router';
import { toast } from 'sonner';
import { api, getApiError, type AuthUser } from '@/api';
import { pages } from '@/pages';
import { Icon } from '@iconify/react';
import { Users } from 'lucide-react';
import { Button } from './button';

export function Layout({ user }: { user: AuthUser }) {
  const navigate = useNavigate();
  const pendingLogout = useRef(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const name = user.username;
  const initials = name
    .split(/\s+/, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase();
  const { pathname, search } = useLocation();
  const isAdmin = user.role === 'ADMIN';
  const settings = useMatch('/settings');
  const users = useMatch('/users');
  const adminPage = users ? pages['/users'] : settings ? pages['/settings'] : null;
  const legacyComparison = useMatch('/calculations/:calculationId/compare');
  const savedComparison = useMatch('/compare/:comparisonId');
  const page =
    legacyComparison || savedComparison
      ? { section: 'Расчёты', title: 'Сравнение конфигураций' }
      : (adminPage ??
        pages[pathname] ??
        (pathname.startsWith('/tests/') ? pages['/tests'] : pages['/']));
  const openCatalogAction = (action: string) => {
    const params = new URLSearchParams(search);
    params.delete('add');
    params.delete('import');
    params.set(action, 'true');
    navigate({ pathname: '/catalog', search: params.toString() });
  };
  async function logout() {
    if (pendingLogout.current) return;
    pendingLogout.current = true;
    setLoggingOut(true);
    try {
      await api.logout();
    } catch (cause) {
      const error = getApiError(cause);
      if (error.status !== 401) {
        toast.error(error.message || 'Не удалось выйти. Попробуйте ещё раз.');
        return;
      }
    } finally {
      pendingLogout.current = false;
      setLoggingOut(false);
    }
    navigate('/login', { replace: true });
  }

  return (
    <div className="grid grid-cols-1 grid-rows-[auto_1fr] md:grid-cols-[64px_1fr] md:grid-rows-1 lg:grid-cols-[240px_1fr] min-h-screen bg-background text-foreground">
      <aside className="flex flex-col gap-3 border-b border-border bg-sidebar px-4 py-2 md:border-r md:border-b-0 md:px-3 md:py-5">
        <div className="hidden flex-col gap-1 md:flex">
          <div className="flex gap-2.5 items-center px-2 pb-4">
            <div className="w-9 grid place-items-center" title="Т1">
              <svg viewBox="0 0 182.349 130" role="img" aria-label="Т1" className="w-[34px] h-auto">
                <path
                  fill="#1DAFF7"
                  d="M78.049 51.894L129.78 51.894L129.78 78.236L78.049 78.236L78.049 130L51.732 130L51.732 78.236L0 78.236L0 51.894L51.732 51.894L51.732 0.13L78.049 0.13L78.049 51.894ZM156.032 0L156.032 130L182.349 130L182.349 0L156.032 0Z"
                />
              </svg>
            </div>
            <div className="hidden lg:flex flex-col leading-tight">
              <b className="text-[15px]">ИИ-конфигуратор</b>
              <small className="text-muted-foreground text-[12px]">подбор GPU и TCO</small>
            </div>
          </div>

          <div className="hidden lg:block text-[11px] font-semibold tracking-[0.04em] text-muted-foreground pt-3.5 px-2.5 pb-1.5">
            РАСЧЁТЫ
          </div>
          <NavLink
            to="/"
            end
            className={({ isActive }) =>
              `flex items-center justify-center lg:justify-start gap-2.5 px-2.5 py-2 rounded-lg font-medium transition-colors ${isActive ? 'bg-background text-primary shadow-sm' : 'hover:bg-card text-foreground'}`
            }
          >
            <Icon icon="solar:calculator-linear" className="text-[18px] shrink-0" />
            <span className="hidden lg:block">Новый расчёт</span>
          </NavLink>
          <NavLink
            to="/own"
            className={({ isActive }) =>
              `flex items-center justify-center lg:justify-start gap-2.5 px-2.5 py-2 rounded-lg font-medium transition-colors ${isActive ? 'bg-background text-primary shadow-sm' : 'hover:bg-card text-foreground'}`
            }
          >
            <Icon icon="solar:server-square-linear" className="text-[18px] shrink-0" />
            <span className="hidden lg:block">Своё оборудование</span>
          </NavLink>
          <NavLink
            to="/compare"
            className={({ isActive }) =>
              `flex items-center justify-center lg:justify-start gap-2.5 px-2.5 py-2 rounded-lg font-medium transition-colors ${isActive ? 'bg-background text-primary shadow-sm' : 'hover:bg-card text-foreground'}`
            }
          >
            <Icon icon="solar:chart-2-linear" className="text-[18px] shrink-0" />
            <span className="hidden lg:block">Сравнения</span>
          </NavLink>
          <NavLink
            to="/history"
            className={({ isActive }) =>
              `flex items-center justify-center lg:justify-start gap-2.5 px-2.5 py-2 rounded-lg font-medium transition-colors ${isActive ? 'bg-background text-primary shadow-sm' : 'hover:bg-card text-foreground'}`
            }
          >
            <Icon icon="solar:history-linear" className="text-[18px] shrink-0" />{' '}
            <span className="hidden lg:block">История</span>
          </NavLink>

          <div className="hidden lg:block text-[11px] font-semibold tracking-[0.04em] text-muted-foreground pt-3.5 px-2.5 pb-1.5 mt-2">
            СПРАВОЧНИКИ
          </div>
          <NavLink
            to="/catalog"
            className={({ isActive }) =>
              `flex items-center justify-center lg:justify-start gap-2.5 px-2.5 py-2 rounded-lg font-medium transition-colors ${isActive ? 'bg-background text-primary shadow-sm' : 'hover:bg-card text-foreground'}`
            }
          >
            <Icon icon="solar:database-linear" className="text-[18px] shrink-0" />
            <span className="hidden lg:block">Каталог</span>
          </NavLink>
          <NavLink
            to="/tests"
            className={({ isActive }) =>
              `flex items-center justify-center lg:justify-start gap-2.5 px-2.5 py-2 rounded-lg font-medium transition-colors ${isActive ? 'bg-background text-primary shadow-sm' : 'hover:bg-card text-foreground'}`
            }
          >
            <Icon icon="solar:stopwatch-linear" className="text-[18px] shrink-0" />{' '}
            <span className="hidden lg:block">Тесты скорости</span>
          </NavLink>
          {isAdmin && (
            <>
              <div className="hidden lg:block text-[11px] font-semibold tracking-[0.04em] text-muted-foreground pt-3.5 px-2.5 pb-1.5">
                АДМИНИСТРИРОВАНИЕ
              </div>
              <NavLink
                to="/settings"
                end
                className={({ isActive }) =>
                  `flex items-center justify-center lg:justify-start gap-2.5 px-2.5 py-2 rounded-lg font-medium transition-colors ${isActive ? 'bg-background text-primary shadow-sm' : 'hover:bg-card text-foreground'}`
                }
              >
                {' '}
                <Icon icon="solar:tuning-2-linear" className="text-[18px] shrink-0" />{' '}
                <span className="hidden lg:block">Настройки</span>
              </NavLink>
              <NavLink
                to="/users"
                end
                aria-label="Пользователи"
                className={({ isActive }) =>
                  'flex items-center justify-center lg:justify-start gap-2.5 px-2.5 py-2 rounded-lg font-medium transition-colors ' +
                  (isActive
                    ? 'bg-background text-primary shadow-sm'
                    : 'hover:bg-card text-foreground')
                }
              >
                <Users aria-hidden="true" className="size-[18px] shrink-0" />
                <span className="hidden lg:block">Пользователи</span>
              </NavLink>
            </>
          )}
        </div>
        <div className="mt-auto flex min-w-0 items-center gap-2.5 rounded-[10px] border border-border bg-background p-2.5 text-[13px] shadow-xs md:flex-col md:px-0 lg:flex-row lg:px-2.5">
          <div
            aria-hidden="true"
            className="grid size-8 shrink-0 place-items-center rounded-full bg-card text-xs font-bold text-primary"
          >
            {initials}
          </div>
          <div className="min-w-0 flex-1 md:hidden lg:block">
            <div className="truncate font-medium" title={name}>
              {name}
            </div>
            <small className="block text-muted-foreground">
              роль: {isAdmin ? 'админ' : 'пользователь'}
            </small>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            title="Выйти"
            aria-label="Выйти"
            disabled={loggingOut}
            onClick={logout}
            className="ml-auto shrink-0 text-muted-foreground hover:text-foreground md:ml-0"
          >
            <Icon icon="solar:logout-2-linear" className="text-[17px]" aria-hidden="true" />
          </Button>
        </div>
      </aside>

      <div className="flex flex-col min-w-0">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-4 sm:px-6">
          <div className="text-muted-foreground flex items-center gap-1">
            {page.section} <Icon icon="solar:alt-arrow-right-linear" />{' '}
            <b className="text-foreground">{page.title}</b>
          </div>
          <div className="flex min-w-0 flex-wrap items-center gap-3">
            {isAdmin && page.title === 'Каталог' && (
              <>
                <Button variant="outline" onClick={() => openCatalogAction('import')}>
                  <Icon icon="solar:upload-linear" className="mr-2 text-[18px]" />
                  Импорт CSV
                </Button>
                <Button onClick={() => openCatalogAction('add')}>
                  <Icon icon="solar:add-circle-linear" className="mr-2 text-[18px]" />
                  Добавить
                </Button>
              </>
            )}
          </div>
        </header>

        <main className="flex-1 flex flex-col">
          {adminPage && !isAdmin ? (
            <section className="space-y-3 p-6" aria-labelledby="admin-access-title">
              <h1 id="admin-access-title" className="text-xl font-bold">
                Нет доступа
              </h1>
              <p className="text-sm text-muted-foreground">
                Раздел «{adminPage.title}» доступен только администратору.
              </p>
              <Button asChild>
                <Link to="/">К расчётам</Link>
              </Button>
            </section>
          ) : (
            <Outlet context={user} />
          )}
        </main>
      </div>
    </div>
  );
}
