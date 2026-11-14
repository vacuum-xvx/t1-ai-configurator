// Копия шапки сайта (src/components/ui/Layout.jsx): тот же логотип Т1 и название.
// Своя, потому что оригинал завязан на роутер сайта и не содержит вкладок макета.
import { Icon } from '@iconify/react';
import { tabs } from '../routes';

export function MockupLayout({ active, children }) {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="sticky top-0 z-20 bg-sidebar border-b border-border">
        <div className="flex items-center justify-between gap-4 px-6 pt-3">
          <div className="flex gap-2.5 items-center">
            <div className="w-9 grid place-items-center" title="Т1">
              <svg viewBox="0 0 182.349 130" role="img" aria-label="Т1" className="w-[34px] h-auto">
                <path
                  fill="#1DAFF7"
                  d="M78.049 51.894L129.78 51.894L129.78 78.236L78.049 78.236L78.049 130L51.732 130L51.732 78.236L0 78.236L0 51.894L51.732 51.894L51.732 0.13L78.049 0.13L78.049 51.894ZM156.032 0L156.032 130L182.349 130L182.349 0L156.032 0Z"
                />
              </svg>
            </div>
            <div className="flex flex-col leading-tight">
              <b className="text-[15px]">ИИ-конфигуратор</b>
              <small className="text-muted-foreground text-[12px]">подбор GPU и TCO</small>
            </div>
          </div>
          <div className="flex items-center gap-1.5 rounded-lg bg-yellow-100 text-yellow-900 px-3 py-1 text-[13px] font-medium">
            <Icon icon="solar:info-circle-linear" className="text-[16px]" />
            Макет демо 25.11 · данные примерные
          </div>
        </div>
        <nav className="flex gap-1 px-4 pt-2 pb-2 overflow-x-auto">
          {tabs.map((tab) => (
            <a
              key={tab.id}
              href={`#/${tab.id}`}
              aria-current={tab.id === active ? 'page' : undefined}
              className={`flex items-center gap-2 px-3 py-1.5 rounded-lg font-medium whitespace-nowrap transition-colors ${tab.id === active ? 'bg-background text-primary shadow-sm' : 'hover:bg-card text-foreground'}`}
            >
              <Icon icon={tab.icon} className="text-[18px] shrink-0" />
              {tab.label}
            </a>
          ))}
        </nav>
      </header>
      <main className="mx-auto max-w-[1600px] px-6 py-5">{children}</main>
    </div>
  );
}
