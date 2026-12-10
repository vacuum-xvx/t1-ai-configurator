// Группа «Цены» в «Импорте по API»: что сервис цен нашёл в прайс-листах поставщиков,
// что уже обновил в каталоге и что ждёт проверки (резкое изменение цены).
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Icon } from '@iconify/react';
import { toast } from 'sonner';
import GpuVendorLogo from '@/components/GpuVendorLogo';
import ErrorText from '@/components/stands/ErrorText';
import { Button } from '@/components/ui/button';
import { DialogFooter } from '@/components/ui/dialog';
import { InfoHint } from '@/components/ui/info-hint';
import { Input } from '@/components/ui/input';
import PaginationBar from '@/components/ui/pagination-bar';
import {
  priceFeed,
  type PriceFeedStatus,
  type PriceProposal,
  type PriceState,
} from '@/lib/priceFeed';
import { safeExternalUrl } from '@/lib/utils';

const STATE_VIEW: Record<PriceState, { label: string; className: string }> = {
  applied: { label: 'Обновлено', className: 'border-green-200 bg-green-50 text-green-900' },
  update: { label: 'Можно обновить', className: 'border-sky-200 bg-sky-50 text-sky-900' },
  held: { label: 'Ждёт проверки', className: 'border-amber-200 bg-amber-50 text-amber-900' },
  same: { label: 'Без изменений', className: 'border-border bg-muted text-muted-foreground' },
  'no-offers': {
    // У поставщиков позиция есть, но цены нет («по запросу» или пустая ячейка)
    label: 'Нет цены у поставщиков',
    className: 'border-border bg-muted text-muted-foreground',
  },
  failed: { label: 'Не записано', className: 'border-red-200 bg-red-50 text-red-900' },
};

type Filter = 'all' | 'review' | 'applied' | 'rest';
const FILTERS: { id: Filter; label: string; match: (state: PriceState) => boolean }[] = [
  { id: 'all', label: 'Все', match: () => true },
  {
    id: 'review',
    label: 'Ждут решения',
    match: (s) => s === 'held' || s === 'update' || s === 'failed',
  },
  { id: 'applied', label: 'Обновлено', match: (s) => s === 'applied' },
  { id: 'rest', label: 'Без изменений', match: (s) => s === 'same' || s === 'no-offers' },
];

const rub = (value: number | null) =>
  value == null
    ? '–'
    : `${new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 }).format(value)} ₽`;

function ago(iso: string | null | undefined): string {
  if (!iso) return 'ещё не обновлялось';
  const minutes = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  if (minutes < 1) return 'только что';
  if (minutes < 60) return `${minutes} мин назад`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} ч назад`;
  return new Date(iso).toLocaleString('ru-RU', {
    day: 'numeric',
    month: 'long',
    hour: '2-digit',
    minute: '2-digit',
  });
}

const canApply = (p: PriceProposal) =>
  p.new_price != null && (p.state === 'held' || p.state === 'update' || p.state === 'failed');
const keyOf = (p: PriceProposal) => `${p.kind}:${p.catalog_id}`;

const PRICE_PAGE_SIZE = 8;

export default function PriceFeedPanel({
  onClose,
  onApplied,
}: {
  onClose: () => void;
  /** Цены в каталоге изменились – страница перечитывает данные. */
  onApplied: () => void;
}) {
  const [status, setStatus] = useState<PriceFeedStatus | null>(null);
  const [prices, setPrices] = useState<PriceProposal[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<Filter>('all');
  const [selected, setSelected] = useState<string[]>([]);
  const [applying, setApplying] = useState(false);
  // Позиций бывает за сотню – поиск по названию и страницы
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);

  const load = useCallback(async () => {
    try {
      const [nextStatus, nextPrices] = await Promise.all([priceFeed.status(), priceFeed.prices()]);
      setStatus(nextStatus);
      setPrices(nextPrices);
      setError('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => void load(), 0);
    return () => clearTimeout(timer);
  }, [load]);

  // Пока идёт обновление – опрашиваем раз в 3 секунды
  useEffect(() => {
    if (!status?.running) return;
    const timer = setTimeout(() => void load(), 3000);
    return () => clearTimeout(timer);
  }, [status, load]);

  async function refresh() {
    try {
      await priceFeed.refresh();
      toast.success('Обновляем цены, это займёт до минуты');
      setStatus((prev) => (prev ? { ...prev, running: true } : prev));
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : 'Не удалось запустить обновление');
    }
  }

  async function applySelected() {
    const chosen = prices.filter((p) => selected.includes(keyOf(p)));
    if (!chosen.length || applying) return;
    setApplying(true);
    let done = 0;
    const failed: string[] = [];
    for (const proposal of chosen) {
      try {
        const updated = await priceFeed.apply(proposal.kind, proposal.catalog_id);
        setPrices((prev) => prev.map((p) => (keyOf(p) === keyOf(updated) ? updated : p)));
        done += 1;
      } catch (cause) {
        failed.push(`${proposal.catalog_name}: ${cause instanceof Error ? cause.message : cause}`);
      }
    }
    setApplying(false);
    setSelected([]);
    if (done) {
      toast.success(`Цены обновлены: ${done}`);
      onApplied();
    }
    if (failed.length)
      toast.error(`Не обновлено: ${failed.length}`, { description: failed.slice(0, 3).join('\n') });
  }

  const counts = useMemo(
    () =>
      Object.fromEntries(FILTERS.map((f) => [f.id, prices.filter((p) => f.match(p.state)).length])),
    [prices]
  );
  const q = query.trim().toLowerCase();
  const visible = prices.filter(
    (p) =>
      FILTERS.find((f) => f.id === filter)!.match(p.state) &&
      (!q ||
        p.catalog_name.toLowerCase().includes(q) ||
        p.offers.some(
          (o) => o.title.toLowerCase().includes(q) || o.source.toLowerCase().includes(q)
        ))
  );
  const pageCount = Math.max(1, Math.ceil(visible.length / PRICE_PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const pageItems = visible.slice(
    (currentPage - 1) * PRICE_PAGE_SIZE,
    currentPage * PRICE_PAGE_SIZE
  );
  const applicable = visible.filter(canApply).map(keyOf);
  const allSelected = applicable.length > 0 && applicable.every((k) => selected.includes(k));

  return (
    <>
      {/* Источники */}
      <div className="flex flex-col gap-3 rounded-xl border border-border bg-muted/30 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <span className="flex items-center gap-1.5">
            Прайс-листы поставщиков
            <InfoHint>
              Сервис цен скачивает прайс-листы{status ? ` раз в ${status.intervalHours} ч` : ''},
              переводит цены в рубли без НДС и сопоставляет с каталогом. Изменение цены больше 50%
              само не применяется – такие позиции ждут проверки здесь.
            </InfoHint>
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={refresh}
            disabled={!status || status.running}
          >
            <Icon
              icon="solar:refresh-linear"
              className={status?.running ? 'animate-spin' : undefined}
              aria-hidden="true"
            />
            {status?.running ? 'Обновляем…' : 'Обновить сейчас'}
          </Button>
        </div>

        {status?.sources.map((source) => (
          <div key={source.name} className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
            <span className="flex items-center gap-2 font-semibold text-foreground">
              <span
                aria-hidden="true"
                className={`size-2 rounded-full ${source.error ? 'bg-amber-500' : 'bg-emerald-500'}`}
              />
              {source.title ?? source.name}
            </span>
            <span className="text-muted-foreground">обновлено {ago(source.fetchedAt)}</span>
            <span className="text-muted-foreground tabular-nums">
              строк {source.items} · с ценой {source.priced} · в каталоге {source.matched}
            </span>
            {source.error && <ErrorText error={source.error} className="basis-full" />}
          </div>
        ))}
        {status && status.lastRun.applyEnabled === false && (
          <p className="text-xs text-muted-foreground">
            Автозапись в каталог выключена: цены только считаются, применить можно вручную.
          </p>
        )}
      </div>

      {/* Позиции каталога */}
      <div className="flex min-h-72 flex-col gap-3">
        {loading ? (
          <p className="py-16 text-center text-sm text-muted-foreground">Получаем данные…</p>
        ) : error ? (
          <div className="rounded-xl border border-dashed border-border px-6 py-10 text-center">
            <p className="text-sm font-medium text-foreground">{error}</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Проверьте, что запущен сервис price-feed.
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="mt-3"
              onClick={() => void load()}
            >
              Повторить
            </Button>
          </div>
        ) : prices.length === 0 ? (
          <p className="py-16 text-center text-sm text-muted-foreground">
            {status?.running
              ? 'Скачиваем прайс-листы…'
              : 'В прайс-листах пока нет позиций из каталога.'}
          </p>
        ) : (
          <>
            <div
              role="group"
              aria-label="Фильтр по состоянию"
              className="inline-flex w-fit flex-wrap gap-1 rounded-lg border border-border bg-muted/50 p-1"
            >
              {FILTERS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={filter === item.id}
                  onClick={() => {
                    setFilter(item.id);
                    setPage(1);
                  }}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                    filter === item.id
                      ? 'bg-background text-foreground shadow-xs'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {item.label} <span className="tabular-nums">{counts[item.id]}</span>
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-72">
              <Icon
                icon="solar:magnifier-linear"
                className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                type="search"
                aria-label="Поиск по ценам"
                placeholder="GPU, платформа или поставщик"
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setPage(1);
                }}
                className="pl-8"
              />
            </div>

            {visible.length === 0 && (
              <p className="py-6 text-center text-sm text-muted-foreground">Ничего не найдено.</p>
            )}
            <ul className="flex flex-col gap-2">
              {pageItems.map((p) => {
                const key = keyOf(p);
                const can = canApply(p);
                const checked = selected.includes(key);
                const view = STATE_VIEW[p.state];
                return (
                  <li key={key}>
                    <label
                      className={`flex items-center gap-3 rounded-xl border px-4 py-3 transition-colors ${
                        !can
                          ? 'cursor-default border-border'
                          : checked
                            ? 'cursor-pointer border-primary bg-primary/5'
                            : 'cursor-pointer border-border hover:border-foreground/30'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={!can}
                        onChange={() =>
                          setSelected((prev) =>
                            prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
                          )
                        }
                        className="size-4 shrink-0 accent-primary disabled:opacity-30"
                      />
                      {p.kind === 'gpu' ? (
                        <GpuVendorLogo name={p.catalog_name} size={30} />
                      ) : (
                        <span className="grid size-[30px] shrink-0 place-items-center rounded-md border border-border/70">
                          <Icon
                            icon="solar:server-minimalistic-linear"
                            className="size-4 text-muted-foreground"
                            aria-hidden="true"
                          />
                        </span>
                      )}
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold text-foreground">
                            {p.catalog_name}
                          </span>
                          <span
                            className={`rounded-md border px-1.5 py-0.5 text-[11px] font-medium ${view.className}`}
                          >
                            {view.label}
                          </span>
                          {p.kind === 'platform' && (
                            <span className="text-xs text-muted-foreground">платформа без GPU</span>
                          )}
                        </span>
                        <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-sm tabular-nums">
                          {p.new_price != null && p.state !== 'same' ? (
                            <>
                              <span className="text-muted-foreground line-through decoration-muted-foreground/50">
                                {rub(p.current_price)}
                              </span>
                              <Icon
                                icon="solar:arrow-right-linear"
                                className="size-3.5 text-muted-foreground"
                                aria-hidden="true"
                              />
                              <span className="font-semibold text-foreground">
                                {rub(p.new_price)}
                              </span>
                              {p.change_pct != null && (
                                <span
                                  className={`text-xs font-medium ${
                                    Math.abs(p.change_pct) > 50
                                      ? 'text-amber-700'
                                      : 'text-muted-foreground'
                                  }`}
                                >
                                  {p.change_pct > 0 ? '+' : ''}
                                  {p.change_pct}%
                                </span>
                              )}
                            </>
                          ) : p.state === 'no-offers' ? (
                            // Новой цены нет, поэтому показываем ту, что сейчас в каталоге
                            <span className="text-muted-foreground">
                              {p.current_price != null
                                ? `в каталоге ${rub(p.current_price)}`
                                : 'в каталоге цены нет'}
                            </span>
                          ) : (
                            <span className="text-foreground">{rub(p.current_price)}</span>
                          )}
                        </span>
                        {p.error && <ErrorText error={p.error} className="mt-0.5" />}
                      </span>
                      <span className="flex shrink-0 flex-col items-end gap-0.5">
                        {p.offers.map((o) => {
                          const href = safeExternalUrl(o.url);
                          const label =
                            status?.sources.find((s) => s.name === o.source)?.title ?? o.source;
                          return href ? (
                            <a
                              key={o.url}
                              href={href}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={(event) => event.stopPropagation()}
                              title={o.title}
                              className="inline-flex items-center gap-1 text-xs font-medium text-link hover:underline"
                            >
                              {label}
                              <Icon
                                icon="solar:square-arrow-right-up-linear"
                                className="size-3.5"
                                aria-hidden="true"
                              />
                            </a>
                          ) : (
                            <span
                              key={o.url}
                              title={o.title}
                              className="text-xs text-muted-foreground"
                            >
                              {label}
                            </span>
                          );
                        })}
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
            <PaginationBar
              page={currentPage}
              pageSize={PRICE_PAGE_SIZE}
              total={visible.length}
              onPageChange={setPage}
            />
          </>
        )}
      </div>

      <DialogFooter className="items-center gap-3 sm:justify-between">
        <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
          {selected.length > 0
            ? `Отмечено: ${selected.length}`
            : 'Цены обновляются сами. Здесь только то, что требует решения'}
          {applicable.length > 1 && (
            <button
              type="button"
              onClick={() => setSelected(allSelected ? [] : applicable)}
              className="font-medium text-link underline-offset-2 hover:underline"
            >
              {allSelected ? 'Снять выделение' : `Отметить все (${applicable.length})`}
            </button>
          )}
        </span>
        <div className="flex gap-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={applying}>
            Закрыть
          </Button>
          <Button type="button" onClick={applySelected} disabled={!selected.length || applying}>
            {applying
              ? 'Применяем…'
              : `Применить цены${selected.length ? ` (${selected.length})` : ''}`}
          </Button>
        </div>
      </DialogFooter>
    </>
  );
}
