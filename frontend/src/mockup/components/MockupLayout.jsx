// Раскладка макета в точном соответствии с основным кодом (src/components/ui/Layout.jsx):
// чистый белый фон, плотная непрозрачная шапка, лаконичный сайдбар без лишних подписей.
import { Icon } from '@iconify/react';
import { Button } from '@/components/ui/button';
import { menu, pages } from '../routes';
import { useMockup } from '../store/MockupContext';
import { ROLES } from '../data/permissions';
import { NotificationCenter } from './NotificationCenter';
import { CommandPalette } from './CommandPalette';

const link =
  'flex items-center justify-center lg:justify-start gap-2.5 px-2.5 py-2 rounded-lg text-sm font-medium transition-colors';

function initials(name = '') {
  return name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join('');
}

export function MockupLayout({ active, children }) {
  const { currentUser, can, quickSwitchRole, logout, standRequests, stands } = useMockup();
  const page = pages[active] || pages.select;
  const current = page.parent ?? active;
  const activeJobs = standRequests.filter(
    (r) => r.status === 'running' || r.status === 'queued'
  ).length;
  const activeStandsCount = (stands || []).filter(
    (s) => s.status === 'active' && s.acceptingJobs
  ).length;
  const isAdmin = currentUser?.role === ROLES.ADMIN;

  return (
    <div className="grid grid-cols-1 md:grid-cols-[64px_minmax(0,1fr)] lg:grid-cols-[240px_minmax(0,1fr)] min-h-screen bg-background text-foreground">
      <aside className="hidden md:flex flex-col bg-sidebar border-r border-border p-5 px-3 gap-1 sticky top-0 h-screen">
        <a href="#/select" className="flex gap-2.5 items-center px-2 pb-4">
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
        </a>

        {menu.map((group, i) => {
          const visibleItems = group.items.filter(
            (item) => !item.permission || can(item.permission)
          );
          if (visibleItems.length === 0) return null;
          return (
            <nav key={group.section} className="flex flex-col gap-0.5">
              <div
                className={`hidden lg:block text-[11px] font-semibold tracking-[0.04em] text-muted-foreground pt-3.5 px-2.5 pb-1.5 ${
                  i ? 'mt-2' : ''
                }`}
              >
                {group.section}
              </div>
              {visibleItems.map((item) => {
                const isActive = item.id === current;
                return (
                  <a
                    key={item.id}
                    href={`#/${item.id}`}
                    title={item.title}
                    aria-current={isActive ? 'page' : undefined}
                    className={`${link} ${
                      isActive
                        ? 'bg-background text-primary shadow-sm'
                        : 'hover:bg-card text-foreground'
                    }`}
                  >
                    <Icon icon={item.icon} className="text-[18px] shrink-0" />
                    <span className="hidden lg:block flex-1 truncate">{item.title}</span>
                    {item.id === 'tests' && activeJobs > 0 && (
                      <span className="hidden lg:inline-grid place-items-center h-5 min-w-5 px-1.5 rounded-full bg-card text-foreground text-[11px] font-semibold tabular">
                        {activeJobs}
                      </span>
                    )}
                    {item.id === 'stands' && (
                      <span
                        title={`Активных к заявкам: ${activeStandsCount}`}
                        className={`hidden lg:inline-flex items-center gap-1 h-5 px-1.5 rounded-full text-[11px] font-semibold tabular ${
                          activeStandsCount > 0
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/80'
                            : 'bg-rose-50 text-rose-700 border border-rose-200/80'
                        }`}
                      >
                        <span
                          className={`size-1.5 rounded-full ${
                            activeStandsCount > 0 ? 'bg-emerald-500' : 'bg-rose-500'
                          }`}
                        />
                        {activeStandsCount}
                      </span>
                    )}
                  </a>
                );
              })}
            </nav>
          );
        })}

        <div className="mt-auto flex flex-col gap-2 pt-3">
          {/* Лаконичное переключение User / Admin без лишнего текста */}
          <div className="hidden lg:grid grid-cols-2 gap-1 bg-background p-1 rounded-lg border border-border">
            <button
              type="button"
              onClick={() => quickSwitchRole(ROLES.USER)}
              className={`h-7 rounded-md text-xs font-semibold transition-colors ${
                !isAdmin
                  ? 'bg-foreground text-background'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              User
            </button>
            <button
              type="button"
              onClick={() => quickSwitchRole(ROLES.ADMIN)}
              className={`h-7 rounded-md text-xs font-semibold transition-colors ${
                isAdmin
                  ? 'bg-foreground text-background'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              Admin
            </button>
          </div>

          <div className="flex gap-2.5 items-center p-2.5 rounded-[10px] bg-background shadow-xs border border-border text-[13px] justify-center lg:justify-between">
            <a
              href="#/profile"
              title="Профиль: история тестов, избранное, уведомления"
              className={`flex items-center gap-2.5 min-w-0 rounded-md -m-1 p-1 hover:bg-card ${
                active === 'profile' ? 'text-primary' : ''
              }`}
            >
              <div className="w-8 h-8 rounded-full bg-card text-primary grid place-items-center font-bold text-[12px] shrink-0">
                {initials(currentUser?.name)}
              </div>
              <div className="hidden lg:block min-w-0">
                <div className="font-medium truncate">{currentUser?.name}</div>
                <small className="text-muted-foreground block truncate">
                  {isAdmin ? 'админ' : 'пользователь'} · профиль
                </small>
              </div>
            </a>
            <Button
              variant="ghost"
              size="icon-sm"
              title="Выйти"
              aria-label="Выйти"
              onClick={logout}
              className="hidden lg:inline-flex shrink-0 text-muted-foreground hover:text-foreground"
            >
              <Icon icon="solar:logout-2-linear" className="text-[17px]" />
            </Button>
          </div>
        </div>
      </aside>

      <div className="flex flex-col min-w-0">
        <header className="flex justify-between items-center gap-3 px-6 py-4 border-b border-border bg-background sticky top-0 z-30">
          <div className="text-muted-foreground flex items-center gap-1 text-sm">
            {page.section} <Icon icon="solar:alt-arrow-right-linear" />{' '}
            <b className="text-foreground">{page.title}</b>
          </div>

          <div className="flex items-center gap-2.5">
            <CommandPalette />
            <NotificationCenter />
          </div>
        </header>
        <main className="flex-1 p-6 min-w-0 max-w-[1360px] w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}
