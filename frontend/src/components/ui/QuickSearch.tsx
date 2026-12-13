import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Search } from 'lucide-react';
import { useNavigate } from 'react-router';
import { api } from '@/api';
import { pages } from '@/pages';
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from './dialog';

type Entry = { group: string; title: string; url: string; detail?: string };

const normalize = (s: string) =>
  s
    .toLowerCase()
    .replaceAll('ё', 'е')
    .replace(/[-_/]+/g, ' ')
    .trim();
const catalog = (tab: string, group: string, rows: { name: string }[]): Entry[] =>
  rows.map(({ name }) => ({
    group,
    title: name,
    url: '/catalog?tab=' + tab + '&q=' + encodeURIComponent(name),
  }));

function SearchResults({
  admin,
  username,
  close,
}: {
  admin: boolean;
  username: string;
  close: () => void;
}) {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [cursor, setCursor] = useState(0);
  const [items, setItems] = useState<Entry[]>();
  const [partial, setPartial] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const controller = new AbortController();
    const signal = controller.signal;
    Promise.allSettled([
      api.getModels(signal).then((rows) => catalog('model', 'Модели', rows)),
      api.getGpus(signal).then((rows) => catalog('gpu', 'GPU', rows)),
      api.getPlatforms(signal).then((rows) => catalog('platform', 'Сборки', rows)),
      api.getConfigurations(signal).then((rows) => catalog('config', 'Конфигурации LLM', rows)),
      api.getStands(signal).then((rows) =>
        rows.map((stand) => ({
          group: 'Стенды',
          title: stand.name,
          detail: stand.gpu?.name,
          url: '/stands?q=' + encodeURIComponent(stand.name),
        }))
      ),
      api
        .getCalculationHistory(
          new URLSearchParams({ author: username, page: '0' }).toString(),
          signal
        )
        .then((history) =>
          history.content.map((item) => ({
            group: 'Недавние расчёты',
            title: '№ ' + item.id + ' · ' + (item.modelName ?? 'Расчёт'),
            detail: item.gpuName ?? '',
            url: '/result?calculationId=' + item.id,
          }))
        ),
    ]).then((groups) => {
      if (signal.aborted) return;
      setPartial(groups.some((group) => group.status === 'rejected'));
      setItems(groups.flatMap((group) => (group.status === 'fulfilled' ? group.value : [])));
    });
    return () => controller.abort();
  }, [username]);
  const sections = Object.entries(pages)
    .filter(([url, page]) => url !== '/result' && (admin || page.section !== 'Администрирование'))
    .map(([url, page]) => ({ group: 'Разделы', title: page.title, url }));
  if (query.trim()) {
    sections.push(
      { group: 'Задачи', title: 'Новый расчёт · Подобрать сервер', url: '/' },
      { group: 'Задачи', title: 'Своё оборудование · Проверить сервер', url: '/?task=check' },
      { group: 'Задачи', title: 'Подобрать GPU для сервера', url: '/?task=upgrade' }
    );
  }
  const words = normalize(query).split(/\s+/);
  const counts = new Map<string, number>();
  const results: Entry[] = [...sections, ...(items ?? [])].filter((entry: Entry) => {
    const count = counts.get(entry.group) ?? 0;
    if (!query.trim()) {
      if (entry.group === 'Разделы') return true;
      if (entry.group !== 'Недавние расчёты' || count >= 3) return false;
    }
    const haystack = normalize([entry.title, entry.detail, entry.group].join(' '));
    if (
      (count >= 5 && entry.group !== 'Разделы') ||
      !words.every((word) => haystack.includes(word))
    )
      return false;
    counts.set(entry.group, count + 1);
    return true;
  });
  const active = Math.min(cursor, results.length - 1);
  function open(entry: Entry) {
    close();
    navigate(entry.url);
  }
  useEffect(() => {
    list.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' });
  }, [active]);
  return (
    <>
      <DialogTitle className="sr-only">Быстрый поиск</DialogTitle>
      <div className="flex items-center gap-3 border-b px-5 py-4 pr-12">
        <Search className="size-5 text-muted-foreground" />
        <input
          role="combobox"
          aria-label="Поиск по сервису"
          aria-controls="quick-results"
          aria-expanded="true"
          aria-activedescendant={active >= 0 ? 'quick-' + active : undefined}
          className="w-full min-w-0 outline-none"
          placeholder="Раздел, модель, GPU, сервер или расчёт…"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setCursor(0);
            if (list.current) list.current.scrollTop = 0;
          }}
          onKeyDown={(event) => {
            if (!results.length) return;
            if (event.key === 'Enter') {
              event.preventDefault();
              open(results[active]);
            }
            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
              event.preventDefault();
              setCursor(
                (active + (event.key === 'ArrowDown' ? 1 : -1) + results.length) % results.length
              );
            }
          }}
        />
      </div>
      <div
        ref={list}
        id="quick-results"
        role="listbox"
        aria-label="Результаты поиска"
        className="max-h-[min(60dvh,480px)] overflow-y-auto p-2"
      >
        {results.map((item, index) => (
          <div key={item.group + '-' + index}>
            {item.group !== results[index - 1]?.group && (
              <div className="px-3 pt-3 pb-1 text-xs text-muted-foreground">{item.group}</div>
            )}
            <button
              role="option"
              tabIndex={-1}
              aria-selected={active === index}
              type="button"
              id={'quick-' + index}
              className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left hover:bg-muted/70 aria-selected:bg-muted"
              onClick={() => open(item)}
            >
              <span className="min-w-0 flex-1 truncate font-medium">{item.title}</span>
              {item.detail && (
                <span className="max-w-1/3 truncate text-xs text-muted-foreground">
                  {item.detail}
                </span>
              )}
              <ArrowUpRight className="size-4 text-muted-foreground" />
            </button>
          </div>
        ))}
        {!results.length && items && (
          <p className="p-5 text-center text-muted-foreground">Совпадений нет</p>
        )}
      </div>
      <p role="status" className="border-t px-5 py-3 text-xs text-muted-foreground">
        {!items
          ? 'Загружаем каталог…'
          : partial
            ? 'Часть данных недоступна'
            : '↑ ↓  Выбор     ·     Enter  Открыть     ·     Esc  Закрыть'}
      </p>
    </>
  );
}

export default function QuickSearch({ admin, username }: { admin: boolean; username: string }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    function handle(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.code === 'KeyK' && !event.repeat) {
        if (!open && document.querySelector('[role=dialog][data-state=open]')) return;
        event.preventDefault();
        setOpen(!open);
      }
    }
    window.addEventListener('keydown', handle);
    return () => window.removeEventListener('keydown', handle);
  }, [open]);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <button
          type="button"
          aria-label="Поиск по сервису"
          className="inline-flex h-9 items-center gap-2 rounded-xl border bg-background px-2.5 text-sm text-muted-foreground hover:bg-muted sm:w-56"
        >
          <Search className="size-4" />
          <span className="hidden sm:inline">Поиск</span>
          <kbd className="ml-auto hidden rounded-md border bg-sidebar px-1.5 py-0.5 text-[11px] sm:inline">
            Ctrl K
          </kbd>
        </button>
      </DialogTrigger>
      <DialogContent aria-describedby={undefined} className="gap-0 overflow-hidden p-0 sm:max-w-xl">
        <SearchResults admin={admin} username={username} close={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}
