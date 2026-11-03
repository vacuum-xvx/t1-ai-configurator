import { Outlet, NavLink } from 'react-router';
import { Icon } from '@iconify/react';

export function Layout() {
    const now = new Date();
  return (
    <div className="grid grid-cols-[240px_1fr] min-h-screen max-w-[1440px] mx-auto bg-background text-foreground">
      <aside className="bg-sidebar border-r border-border p-5 px-3 flex flex-col gap-1">
        <div className="flex gap-2.5 items-center px-2 pb-4">
          <div className="w-9 grid place-items-center" title="Т1">
            <svg viewBox="0 0 182.349 130" role="img" aria-label="Т1" className="w-[34px] h-auto">
              <path
                fill="#1DAFF7"
                d="M78.049 51.894L129.78 51.894L129.78 78.236L78.049 78.236L78.049 130L51.732 130L51.732 78.236L0 78.236L0 51.894L51.732 51.894L51.732 0.13L78.049 0.13L78.049 51.894ZM156.032 0L156.032 130L182.349 130L182.349 0L156.032 0Z"
              />
            </svg>
          </div>
          <div>
            <b className="block text-[15px]">ИИ-конфигуратор</b>
            <small className="text-muted-foreground text-[12px]">подбор GPU и TCO</small>
          </div>
        </div>

        <div className="text-[11px] font-semibold tracking-[0.04em] text-muted-foreground pt-3.5 px-2.5 pb-1.5">
          РАСЧЁТЫ
        </div>
        <NavLink
          to="/"
          className={({ isActive }) =>
            `flex gap-2.5 items-center px-2.5 py-2 rounded-lg font-medium transition-colors ${isActive ? 'bg-background text-primary shadow-sm' : 'hover:bg-card text-foreground'}`
          }
        >
          <Icon icon="solar:calculator-linear" className="text-[18px]" />
          <span>Новый расчёт</span>
        </NavLink>
        <NavLink
          to="/compare"
          className="flex gap-2.5 items-center px-2.5 py-2 rounded-lg font-medium hover:bg-card text-foreground"
        >
          <Icon icon="solar:chart-2-linear" className="text-[18px] text-muted-foreground" />
          <span>Сравнения</span>
        </NavLink>
        <NavLink
          to="/history"
          className="flex gap-2.5 items-center px-2.5 py-2 rounded-lg font-medium hover:bg-card text-foreground"
        >
          <Icon icon="solar:history-linear" className="text-[18px] text-muted-foreground" />
          <span>История</span>
        </NavLink>

        <div className="text-[11px] font-semibold tracking-[0.04em] text-muted-foreground pt-3.5 px-2.5 pb-1.5 mt-2">
          СПРАВОЧНИКИ
        </div>
        <NavLink
          to="/catalog"
          className={({ isActive }) =>
            `flex gap-2.5 items-center px-2.5 py-2 rounded-lg font-medium transition-colors ${isActive ? 'bg-background text-primary shadow-sm' : 'hover:bg-card text-foreground'}`
          }
        >
          <Icon icon="solar:database-linear" className="text-[18px]" />
          <span>Каталог</span>
        </NavLink>
        <NavLink
          to="/tests"
          className="flex gap-2.5 items-center px-2.5 py-2 rounded-lg font-medium hover:bg-card text-foreground"
        >
          <Icon icon="solar:stopwatch-linear" className="text-[18px] text-muted-foreground" />
          <span>Тесты скорости</span>
        </NavLink>

        <div className="mt-auto flex flex-col gap-3">
          <div className="flex gap-2.5 items-center p-2.5 rounded-[10px] bg-background shadow-sm border border-border text-[13px]">
            <div className="w-8 h-8 rounded-full bg-card text-primary grid place-items-center font-bold text-[12px]">
              ПИ
            </div>
            <div>
              <div className="font-medium">Пресейл-инженер</div>
              <small className="text-muted-foreground block">роль: пользователь</small>
            </div>
          </div>
        </div>
      </aside>

      <div className="flex flex-col min-w-0">
        <header className="flex justify-between items-center gap-3 px-6 py-4 border-b border-border">
          <div className="text-muted-foreground flex items-center gap-1">
            Расчёты <Icon icon="solar:alt-arrow-right-linear" />{' '}
            <b className="text-foreground">Новый расчёт</b>
          </div>
          <span className="inline-flex gap-1.5 items-center text-[13px] px-2.5 py-1 rounded-full border border-border text-muted-foreground">
            <Icon icon="solar:clock-circle-linear" /> настройки v3 · { now.toLocaleDateString('ru-RU') }
          </span>
        </header>

        <main className="flex-1 flex flex-col">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
