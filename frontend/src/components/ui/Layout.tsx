import { Outlet, NavLink, useLocation, useMatch, useNavigate } from 'react-router';
import { pages } from '@/pages';
import { Icon } from '@iconify/react';
import { Button } from './button';

export function Layout() {
  const navigate = useNavigate();
  const { pathname, search } = useLocation();
  const comparison = useMatch('/calculations/:calculationId/compare');
  const page = comparison
    ? { section: 'Расчёты', title: 'Сравнение конфигураций' }
    : (pages[pathname] ?? (pathname.startsWith('/tests/') ? pages['/tests'] : pages['/']));
  const openCatalogAction = (action: string) => {
    const params = new URLSearchParams(search);
    params.delete('add');
    params.delete('import');
    params.set(action, 'true');
    navigate({ pathname: '/catalog', search: params.toString() });
  };
  return (
    <div className="grid grid-cols-1 md:grid-cols-[64px_1fr] lg:grid-cols-[240px_1fr] min-h-screen bg-background text-foreground">
      <aside className="hidden md:flex flex-col bg-sidebar border-r border-border p-5 px-3 gap-1">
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

        <div className="mt-auto flex flex-col gap-3">
          <div className="flex gap-2.5 items-center p-2.5 rounded-[10px] bg-background shadow-sm border border-border text-[13px] justify-center lg:justify-start">
            <div className="w-8 h-8 rounded-full bg-card text-primary grid place-items-center font-bold text-[12px] shrink-0">
              ПИ
            </div>
            <div className="hidden lg:block">
              <div className="font-medium">Пресейл-инженер</div>
              <small className="text-muted-foreground block">роль: пользователь</small>
            </div>
          </div>
        </div>
      </aside>

      <div className="flex flex-col min-w-0">
        <header className="flex justify-between items-center gap-3 px-6 py-4 border-b border-border">
          <div className="text-muted-foreground flex items-center gap-1">
            {page.section} <Icon icon="solar:alt-arrow-right-linear" />{' '}
            <b className="text-foreground">{page.title}</b>
          </div>
          <div className="flex items-center gap-3">
            {page.title === 'Каталог' && (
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
          <Outlet />
        </main>
      </div>
    </div>
  );
}
