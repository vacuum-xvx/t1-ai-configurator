// Быстрый поиск по всему сервису: Ctrl+K (⌘K) или кнопка в шапке.
// Ищет разделы, модели, GPU, сборки, свои расчёты и стенды; стрелки — выбор, Enter — открыть.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '@iconify/react';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { menu } from '../routes';
import { useMockup } from '../store/MockupContext';
import { go } from '../useHashRoute';

const PER_GROUP = 5;

const norm = (s) =>
  String(s ?? '')
    .toLowerCase()
    .replace(/ё/g, 'е');

// Ссылка на каталог с открытой вкладкой и подставленным поиском
const catalogLink = (tab, name) => `catalog/${tab}~${encodeURIComponent(name)}`;

function useItems() {
  const { can, catalogData, calcHistory, currentUser, stands, runCalculation } = useMockup();
  return useMemo(() => {
    const sections = menu
      .flatMap((g) => g.items)
      .filter((i) => !i.permission || can(i.permission))
      .map((i) => ({ group: 'Разделы', icon: i.icon, title: i.title, run: () => go(i.id) }));
    sections.push({
      group: 'Разделы',
      icon: 'solar:user-circle-linear',
      title: 'Профиль',
      sub: 'избранное, мои тесты и расчёты',
      run: () => go('profile'),
    });

    const calcs = calcHistory
      .filter((c) => c.userId === currentUser?.id)
      .map((c) => ({
        group: 'Мои расчёты',
        icon: 'solar:calculator-linear',
        title: c.params.model,
        sub: `${c.at} · ${c.best}`,
        run: () => {
          runCalculation({ ...c.params, silent: true });
          go('result');
        },
      }));

    const models = catalogData.models.map((m) => ({
      group: 'Модели',
      icon: 'solar:cpu-bolt-linear',
      title: m.name,
      sub: `${m.n} млрд параметров · контекст ${m.context}`,
      run: () => go(catalogLink('models', m.name)),
    }));

    const gpus = catalogData.gpus.map((g) => ({
      group: 'GPU',
      icon: 'solar:cpu-linear',
      title: g.name,
      sub: `${g.vendor} · ${g.memory} ГБ · ${g.form}`,
      run: () => go(catalogLink('gpus', g.name)),
    }));

    const builds = catalogData.builds.map((b) => ({
      group: 'Сборки',
      icon: 'solar:server-square-linear',
      title: b.name,
      sub: `${b.servers} × ${b.platform}`,
      run: () => go(catalogLink('builds', b.name)),
    }));

    const standItems = (stands || []).map((s) => ({
      group: 'Стенды',
      icon: 'solar:server-path-linear',
      title: s.name,
      sub: s.subtitle,
      run: () => go('stands'),
    }));

    return { sections, calcs, rest: [...models, ...gpus, ...builds, ...standItems] };
  }, [can, catalogData, calcHistory, currentUser, stands, runCalculation]);
}

export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [cursor, setCursor] = useState(0);
  const listRef = useRef(null);
  const { sections, calcs, rest } = useItems();

  useEffect(() => {
    function onKey(e) {
      if ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'л' || e.code === 'KeyK')) {
        e.preventDefault();
        setOpen((v) => !v);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Без запроса — разделы и последние расчёты; с запросом — всё, по 5 на группу
  const results = useMemo(() => {
    const q = norm(query.trim());
    if (!q) return [...calcs.slice(0, 3), ...sections];
    const words = q.split(/\s+/);
    const hit = (i) => words.every((w) => norm(`${i.title} ${i.sub ?? ''}`).includes(w));
    const found = [...sections, ...calcs, ...rest].filter(hit);
    const perGroup = {};
    return found.filter((i) => (perGroup[i.group] = (perGroup[i.group] ?? 0) + 1) <= PER_GROUP);
  }, [query, sections, calcs, rest]);

  const active = Math.min(cursor, Math.max(results.length - 1, 0));

  function choose(item) {
    setOpen(false);
    item.run();
  }

  function onKeyDown(e) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const next = (active + (e.key === 'ArrowDown' ? 1 : -1) + results.length) % results.length;
      setCursor(next);
      listRef.current?.querySelector(`[data-idx="${next}"]`)?.scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter' && results[active]) {
      e.preventDefault();
      choose(results[active]);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="h-9 w-[260px] max-w-[40vw] rounded-lg border border-border bg-background px-3 text-sm text-muted-foreground inline-flex items-center gap-2 hover:bg-card"
      >
        <Icon icon="solar:magnifer-linear" className="text-base shrink-0" />
        <span className="flex-1 text-left truncate">Поиск</span>
        <kbd className="hidden sm:inline text-[11px] font-medium px-1.5 py-0.5 rounded border border-border bg-card">
          Ctrl K
        </kbd>
      </button>

      <Dialog
        open={open}
        onOpenChange={(v) => {
          setOpen(v);
          if (v) {
            setQuery('');
            setCursor(0);
          }
        }}
      >
        <DialogContent
          showCloseButton={false}
          className="dialog-flush p-0 gap-0 sm:max-w-[560px] overflow-hidden top-[15%] translate-y-0"
        >
          <DialogTitle className="sr-only">Поиск по сервису</DialogTitle>
          <div className="flex items-center gap-2.5 px-4 border-b border-border">
            <Icon icon="solar:magnifer-linear" className="text-lg text-muted-foreground shrink-0" />
            <input
              autoFocus
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setCursor(0);
              }}
              onKeyDown={onKeyDown}
              placeholder="Модель, GPU, сборка, раздел…"
              className="h-12 flex-1 bg-transparent text-[15px] outline-none placeholder:text-muted-foreground"
              aria-label="Поиск по сервису"
            />
          </div>
          <div ref={listRef} className="max-h-[min(420px,60vh)] overflow-y-auto p-2">
            {results.length === 0 ? (
              <p className="py-10 text-center text-sm text-muted-foreground">Ничего не нашлось</p>
            ) : (
              results.map((item, idx) => (
                <div key={`${item.group}-${item.title}-${idx}`}>
                  {(idx === 0 || results[idx - 1].group !== item.group) && (
                    <div className="px-2.5 pt-2.5 pb-1 text-[11px] font-semibold tracking-[0.04em] uppercase text-muted-foreground">
                      {item.group}
                    </div>
                  )}
                  <button
                    type="button"
                    data-idx={idx}
                    onMouseMove={() => setCursor(idx)}
                    onClick={() => choose(item)}
                    className={`w-full flex items-center gap-3 px-2.5 py-2 rounded-lg text-left ${
                      idx === active ? 'bg-card' : ''
                    }`}
                  >
                    <Icon icon={item.icon} className="text-[18px] text-muted-foreground shrink-0" />
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium truncate">{item.title}</span>
                      {item.sub && (
                        <span className="block text-xs text-muted-foreground truncate">
                          {item.sub}
                        </span>
                      )}
                    </span>
                    {idx === active && (
                      <Icon
                        icon="solar:arrow-right-linear"
                        className="text-muted-foreground shrink-0"
                      />
                    )}
                  </button>
                </div>
              ))
            )}
          </div>
          <div className="flex items-center gap-4 px-4 py-2 border-t border-border text-[11px] text-muted-foreground">
            <span>↑↓ выбрать</span>
            <span>Enter открыть</span>
            <span>Esc закрыть</span>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
