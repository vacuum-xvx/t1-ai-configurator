import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useMatch, useNavigate } from 'react-router';
import { roleLabels } from '@/lib/role';
import { useProfilePreferences } from '@/lib/profilePreferences';
import { useProfileJobs } from '@/lib/profileJobs';
import { useProfileCatalogNotifications } from '@/lib/profileCatalogNotifications';
import { toast } from 'sonner';
import { api, getApiError, type AuthUser } from '@/api';
import { ownEquipmentResultTitle, pages } from '@/pages';
import { Icon } from '@iconify/react';
import { Menu, Users, X } from 'lucide-react';
import { Button } from './button';
import QuickSearch from './QuickSearch';
import Tour from './Tour';
import ServiceBell from './ServiceBell';
import ConfiguratorBrand from './ConfiguratorBrand';

export type LayoutContext = AuthUser & {
  setOwnEquipmentResult: (ownEquipment: boolean) => void;
  /** Какие всплывающие уведомления показывать (вкладка «Уведомления» в профиле). */
  profilePreferences: ReturnType<typeof useProfilePreferences>;
};

export function Layout({ user }: { user: AuthUser }) {
  const navigate = useNavigate();
  const pendingLogout = useRef(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [menuOpenPath, setMenuOpenPath] = useState<string | null>(null);
  const [ownEquipmentResult, setOwnEquipmentResult] = useState(false);
  // Уведомления, пока приложение открыто: тест готов или упал, стенд ушёл, данные устарели
  const profilePreferences = useProfilePreferences(user.username);
  useProfileCatalogNotifications(user.username, profilePreferences.notifications);
  useProfileJobs(user.username, false, profilePreferences.notifications);
  const outletContext = useMemo<LayoutContext>(
    () => ({ ...user, setOwnEquipmentResult, profilePreferences }),
    [user, profilePreferences]
  );
  const name = user.username;
  const initials = name
    .split(/\s+/, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase();
  const { pathname } = useLocation();
  const mobileMenuOpen = menuOpenPath === pathname;
  const isAdmin = user.role === 'ADMIN';
  const isDemo = user.role === 'DEMO';
  useEffect(() => {
    document.documentElement.dataset.role = user.role;
    return () => {
      delete document.documentElement.dataset.role;
    };
  }, [user.role]);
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
  const pageTitle =
    pathname === '/result' && ownEquipmentResult ? ownEquipmentResultTitle : page.title;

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

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    `flex shrink-0 items-center justify-center lg:justify-start gap-2 rounded-lg font-medium whitespace-nowrap transition-colors ${
      mobileMenuOpen ? 'px-2.5 py-2' : 'px-2.5 py-1.5 md:py-2'
    } ${isActive ? 'bg-background text-primary shadow-sm' : 'hover:bg-card text-foreground'}`;

  return (
    <div
      data-slot="app-layout"
      className="grid grid-cols-[minmax(0,1fr)] grid-rows-[auto_1fr] md:grid-cols-[64px_minmax(0,1fr)] md:grid-rows-1 lg:grid-cols-[240px_minmax(0,1fr)] min-h-screen min-h-dvh bg-background text-foreground"
    >
      <aside className="flex flex-row flex-wrap items-center justify-between gap-2 border-b border-border bg-sidebar px-3 py-2 md:flex-col md:flex-nowrap md:items-stretch md:justify-start md:gap-3 md:border-r md:border-b-0 md:px-3 md:py-5">
        <div className="order-1 flex min-w-0 items-center gap-2 md:block">
          <Link to="/welcome" aria-label="О сервисе" className="block min-w-0">
            <ConfiguratorBrand className="md:px-2 md:pb-4" collapseText />
          </Link>
        </div>

        <nav
          id="app-primary-nav"
          aria-label="Основная навигация"
          className={
            mobileMenuOpen
              ? 'order-3 flex w-full flex-col gap-1 border-t border-border pt-2 text-sm md:order-2 md:border-t-0 md:pt-0'
              : 'order-3 flex w-full items-center gap-1 overflow-x-auto pb-0.5 text-[13px] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:order-2 md:flex-col md:items-stretch md:overflow-visible md:pb-0 md:text-sm'
          }
        >
          <div
            className={
              mobileMenuOpen
                ? 'block lg:block text-[11px] font-semibold tracking-[0.04em] text-muted-foreground pt-2 px-2.5 pb-1 lg:pt-3.5 lg:pb-1.5'
                : 'hidden lg:block text-[11px] font-semibold tracking-[0.04em] text-muted-foreground pt-3.5 px-2.5 pb-1.5'
            }
          >
            РАСЧЁТЫ
          </div>
          <NavLink to="/" aria-label="Конфигуратор" end className={navLinkClass}>
            <Icon icon="solar:calculator-linear" className="text-[18px] shrink-0" />
            <span className={mobileMenuOpen ? 'block lg:block' : 'inline md:hidden lg:block'}>
              Конфигуратор
            </span>
          </NavLink>
          <NavLink to="/compare" data-tour="nav-compare" className={navLinkClass}>
            <Icon icon="solar:chart-2-linear" className="text-[18px] shrink-0" />
            <span className={mobileMenuOpen ? 'block lg:block' : 'inline md:hidden lg:block'}>
              Сравнения
            </span>
          </NavLink>
          <NavLink to="/history" className={navLinkClass}>
            <Icon icon="solar:history-linear" className="text-[18px] shrink-0" />{' '}
            <span className={mobileMenuOpen ? 'block lg:block' : 'inline md:hidden lg:block'}>
              История
            </span>
          </NavLink>

          <div
            className={
              mobileMenuOpen
                ? 'block lg:block text-[11px] font-semibold tracking-[0.04em] text-muted-foreground pt-2 px-2.5 pb-1 lg:pt-3.5 lg:pb-1.5 mt-1 lg:mt-2'
                : 'hidden lg:block text-[11px] font-semibold tracking-[0.04em] text-muted-foreground pt-3.5 px-2.5 pb-1.5 mt-2'
            }
          >
            СПРАВОЧНИКИ
          </div>
          <NavLink to="/catalog" data-tour="nav-catalog" className={navLinkClass}>
            <Icon icon="solar:database-linear" className="text-[18px] shrink-0" />
            <span className={mobileMenuOpen ? 'block lg:block' : 'inline md:hidden lg:block'}>
              Каталог
            </span>
          </NavLink>
          <NavLink to="/tests" className={navLinkClass}>
            <Icon icon="solar:stopwatch-linear" className="text-[18px] shrink-0" />{' '}
            <span className={mobileMenuOpen ? 'block lg:block' : 'inline md:hidden lg:block'}>
              Тесты скорости
            </span>
          </NavLink>
          <NavLink to="/stands" data-tour="nav-stands" className={navLinkClass}>
            <Icon icon="solar:server-minimalistic-linear" className="text-[18px] shrink-0" />{' '}
            <span className={mobileMenuOpen ? 'block lg:block' : 'inline md:hidden lg:block'}>
              Стенды
            </span>
          </NavLink>
          {(isAdmin || isDemo) && (
            <>
              <div
                className={
                  mobileMenuOpen
                    ? 'block lg:block text-[11px] font-semibold tracking-[0.04em] text-muted-foreground pt-2 px-2.5 pb-1 lg:pt-3.5 lg:pb-1.5 mt-1'
                    : 'hidden lg:block text-[11px] font-semibold tracking-[0.04em] text-muted-foreground pt-3.5 px-2.5 pb-1.5'
                }
              >
                АДМИНИСТРИРОВАНИЕ
              </div>
              <NavLink to="/service" end className={navLinkClass}>
                <Icon icon="solar:pulse-2-linear" className="text-[18px] shrink-0" />
                <span className={mobileMenuOpen ? 'block lg:block' : 'inline md:hidden lg:block'}>
                  Сервис
                </span>
              </NavLink>
              <NavLink to="/settings" end className={navLinkClass}>
                {' '}
                <Icon icon="solar:tuning-2-linear" className="text-[18px] shrink-0" />{' '}
                <span className={mobileMenuOpen ? 'block lg:block' : 'inline md:hidden lg:block'}>
                  Настройки
                </span>
              </NavLink>
              <NavLink to="/users" end aria-label="Пользователи" className={navLinkClass}>
                <Users aria-hidden="true" className="size-[18px] shrink-0" />
                <span className={mobileMenuOpen ? 'block lg:block' : 'inline md:hidden lg:block'}>
                  Пользователи
                </span>
              </NavLink>
            </>
          )}
        </nav>

        <div className="order-2 flex shrink-0 items-center gap-1.5 md:order-3 md:mt-auto">
          <div className="flex min-w-0 items-center gap-2 rounded-[10px] border border-border bg-background px-2 py-1 text-[13px] shadow-xs md:w-full md:flex-col md:p-2.5 md:px-0 lg:flex-row lg:px-2.5">
            <Link
              to="/profile"
              title="Профиль: избранное, ключи, мои тесты"
              className="flex min-w-0 items-center gap-2 rounded-lg hover:text-primary md:flex-col lg:flex-1 lg:flex-row"
            >
              <div
                aria-hidden="true"
                className="grid size-7 md:size-8 shrink-0 place-items-center rounded-full bg-card text-xs font-bold text-primary"
              >
                {initials}
              </div>
              <div className="hidden min-w-0 sm:block md:hidden lg:block lg:flex-1">
                <div className="max-w-[90px] truncate font-medium lg:max-w-none" title={name}>
                  {name}
                </div>
                <small className="hidden lg:block text-muted-foreground">
                  {roleLabels[user.role]}
                </small>
              </div>
            </Link>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              title="Выйти"
              aria-label="Выйти"
              disabled={loggingOut}
              onClick={logout}
              className="shrink-0 text-muted-foreground hover:text-foreground"
            >
              <Icon icon="solar:logout-2-linear" className="text-[17px]" aria-hidden="true" />
            </Button>
          </div>
          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            aria-expanded={mobileMenuOpen}
            aria-controls="app-primary-nav"
            aria-label={mobileMenuOpen ? 'Свернуть меню' : 'Открыть меню'}
            onClick={() => setMenuOpenPath((current) => (current === pathname ? null : pathname))}
            className="h-9 w-9 shrink-0 rounded-[10px] bg-background md:hidden"
          >
            {mobileMenuOpen ? (
              <X className="size-4" aria-hidden="true" />
            ) : (
              <Menu className="size-4" aria-hidden="true" />
            )}
          </Button>
        </div>
      </aside>

      <div data-slot="app-content" className="flex flex-col min-w-0">
        <header
          className={
            'flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-4 sm:px-6' +
            (pathname === '/catalog' ? ' min-h-[74px]' : '')
          }
        >
          <div className="text-muted-foreground flex items-center gap-1">
            {page.section} <Icon icon="solar:alt-arrow-right-linear" />{' '}
            <b className="text-foreground">{pageTitle}</b>
          </div>
          <div className="flex items-center gap-2">
            <Tour />
            <ServiceBell />
            <QuickSearch admin={isAdmin} username={name} />
          </div>
        </header>

        <main className="flex-1 flex flex-col">
          {adminPage && !isAdmin && !isDemo ? (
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
            <>
              {isDemo && (
                <p className="flex items-center gap-2 border-b border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900 sm:px-6">
                  <Icon icon="solar:eye-linear" className="shrink-0 text-base" aria-hidden />
                  Режим жюри: всё можно смотреть и считать, изменения выключены. Цены закупки и
                  данные пользователей скрыты.
                </p>
              )}
              <Suspense
                fallback={
                  <div className="p-6 text-sm text-muted-foreground">Загрузка…</div>
                }
              >
                <Outlet context={outletContext} />
              </Suspense>
            </>
          )}
        </main>
      </div>
    </div>
  );
}
