// Копия раскладки сайта (src/components/ui/Layout.tsx): боковое меню, логотип Т1, хлебные крошки.
// Своя, потому что оригинал завязан на роутер сайта и знает только его страницы.
import { Icon } from '@iconify/react';
import type { ReactNode } from 'react';
import { menu, pages, type MockupRoute } from '../routes';

const link =
  'flex items-center justify-center lg:justify-start gap-2.5 px-2.5 py-2 rounded-lg font-medium transition-colors';

export function MockupLayout({ active, children }: { active: MockupRoute; children: ReactNode }) {
  const page = pages[active];
  const current = page.parent ?? active;
  return (
    <div className="grid grid-cols-1 md:grid-cols-[64px_minmax(0,1fr)] lg:grid-cols-[240px_minmax(0,1fr)] min-h-screen bg-background text-foreground">
      <aside className="hidden md:flex flex-col bg-sidebar border-r border-border p-5 px-3 gap-1 sticky top-0 h-screen">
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

        {menu.map((group, i) => (
          <nav key={group.section} className="flex flex-col gap-1">
            <div
              className={`hidden lg:block text-[11px] font-semibold tracking-[0.04em] text-muted-foreground pt-3.5 px-2.5 pb-1.5 uppercase ${i ? 'mt-2' : ''}`}
            >
              {group.section}
            </div>
            {group.items.map((item) => (
              <a
                key={item.id}
                href={`#/${item.id}`}
                title={item.title}
                aria-current={item.id === current ? 'page' : undefined}
                className={`${link} ${item.id === current ? 'bg-background text-primary shadow-sm' : 'hover:bg-card text-foreground'}`}
              >
                <Icon icon={item.icon} className="text-[18px] shrink-0" />
                <span className="hidden lg:block">{item.title}</span>
              </a>
            ))}
          </nav>
        ))}

        <div className="mt-auto flex gap-2.5 items-center p-2.5 rounded-[10px] bg-background shadow-sm border border-border text-[13px] justify-center lg:justify-start">
          <div className="w-8 h-8 rounded-full bg-card text-primary grid place-items-center font-bold text-[12px] shrink-0">
            ПИ
          </div>
          <div className="hidden lg:block">
            <div className="font-medium">Пресейл-инженер</div>
            <small className="text-muted-foreground block">роль: пользователь</small>
          </div>
        </div>
      </aside>

      <div className="flex flex-col min-w-0">
        <header className="flex justify-between items-center gap-3 px-6 py-4 border-b border-border">
          <div className="text-muted-foreground flex items-center gap-1">
            {page.section} <Icon icon="solar:alt-arrow-right-linear" />
            <b className="text-foreground">{page.title}</b>
          </div>
          <div className="flex items-center gap-1.5 rounded-lg bg-yellow-100 text-yellow-900 px-3 py-1 text-[13px] font-medium">
            <Icon icon="solar:info-circle-linear" className="text-[16px]" />
            Макет демо 25.11 · данные примерные
          </div>
        </header>
        <main className="flex-1 p-6 min-w-0">{children}</main>
      </div>
    </div>
  );
}
