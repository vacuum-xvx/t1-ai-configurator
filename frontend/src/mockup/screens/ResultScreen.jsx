// Экран «Результат подбора» — один-в-один по дизайну текущего стенда (src/pages/ResultPage.jsx):
// - Блок «Детали выбранной конфигурации» с 8 показателями 2×4 (Память занята, Доступно памяти, Карт на копию, Мощность, Копий всего, Серверов в стойке, Горизонт TCO, Статус скорости)
// - При клике по строке таблицы выбранная конфигурация переключается и обновляет верхние метрики и блок деталей
// - Ползунки открываются в модальном окне без автофокуса на комбобоксе
import { useState } from 'react';
import { Icon } from '@iconify/react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { SpeedBadge } from '../components/Badges';
import { Hint } from '../components/Hint';
import { ModelLogo } from '../components/ModelLogo';
import { GpuVendorLogo } from '../components/VendorLogo';
import { PaginationBar } from '../components/PaginationBar';
import { Tuner } from '../components/Tuner';
import { OfferDialog } from '../components/OfferDialog';
import { ShareCalc } from '../components/ShareCalc';
import { AltCostCard, GrowthCard } from '../components/ResultInsights';
import { plural } from './stands/utils';
import { useMockup } from '../store/MockupContext';
import { go } from '../useHashRoute';
import { cards, num, onCards } from '../format';
import { terms } from '../data/terms';

const SPEED_STATUS_TEXT = {
  test: 'Подтверждено тестом',
  adjusted: 'С поправкой по тестам',
  estimate: 'Оценка по формуле',
};

// Чем сортировать столбцы таблицы вариантов. Статус: подтверждено тестом → с поправкой → оценка
const SPEED_RANK = { test: 0, adjusted: 1, estimate: 2 };
const SORT_VALUE = {
  gpu: (c) => c.gpu,
  cards: (c) => c.cards,
  servers: (c) => c.servers,
  capex: (c) => c.capex,
  tco: (c) => c.tco,
  speed: (c) => SPEED_RANK[c.speed] ?? 3,
};

function SortTh({ id, sort, onSort, align = 'center', hint, className = 'px-3', children }) {
  const active = sort.key === id;
  return (
    <th
      scope="col"
      aria-sort={active ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}
      className={`${className} py-3.5 ${align === 'left' ? 'text-left' : 'text-center'}`}
    >
      <span className="inline-flex items-center gap-1">
        <button
          type="button"
          onClick={() => onSort(id)}
          className={`inline-flex items-center gap-1 rounded hover:text-slate-900 ${active ? 'text-slate-900' : ''}`}
          title="Сортировать"
        >
          {children}
          <Icon
            icon={
              active
                ? sort.dir === 'asc'
                  ? 'solar:alt-arrow-up-linear'
                  : 'solar:alt-arrow-down-linear'
                : 'solar:sort-vertical-linear'
            }
            className={`text-sm ${active ? 'text-sky-700' : 'text-slate-300'}`}
          />
        </button>
        {hint && <Hint>{hint}</Hint>}
      </span>
    </th>
  );
}

function MetricCard({ label, value, hint }) {
  return (
    <Card className="rounded-2xl border-0 bg-[#edf3fa] p-5 shadow-none gap-0">
      <div className="text-sm text-slate-500">{label}</div>
      <div className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">{value}</div>
      {hint && <div className="mt-1 text-sm text-slate-500 tabular-nums">{hint}</div>}
    </Card>
  );
}

// Вычисляем все 8 полей блока «Детали выбранной конфигурации» строго как на стенде ResultPage.jsx
function extractStandDetails(c) {
  if (!c) return null;
  let usedGb = c.usedGb;
  let availGb = c.availGb;
  if (usedGb == null && c.breakdown?.[0]?.value) {
    const m = /([\d,]+)\s*(?:из|\/)\s*([\d,]+)/.exec(c.breakdown[0].value);
    if (m) {
      usedGb = Number(m[1].replace(',', '.'));
      availGb = Number(m[2].replace(',', '.'));
    }
  }
  const copies = c.tune?.instances ?? Math.max(1, Math.round(c.cards / Math.max(1, c.tp)));
  const serversPerRack = Math.max(1, Math.ceil(c.servers / Math.max(1, c.racks)));
  return {
    usedGb: usedGb != null ? `${num(usedGb, 1)} ГБ` : 'Нет данных',
    availGb: availGb != null ? `${num(availGb, 1)} ГБ` : 'Нет данных',
    cardsPerCopy: String(c.tp),
    powerKw: `${num(c.power, 1)} кВт`,
    totalCopies: String(copies),
    serversPerRack: String(serversPerRack),
    horizonYears: '5 лет',
    speedLabel: SPEED_STATUS_TEXT[c.speed] || 'Оценка по формуле',
  };
}

export default function ResultScreen() {
  const {
    calcParams,
    resultCandidates: rows,
    setResultCandidates: setRows,
    resultRejected: rejected,
    compareSelection: selected,
    setCompareSelection: setSelected,
    standRequests,
    enqueueStandJob,
    pushNotification,
    myCalcHistory,
  } = useMockup();

  const sorted = [...rows].sort((a, b) => a.tco - b.tco);
  const [activeId, setActiveId] = useState(sorted[0]?.id ?? null);
  const [tuning, setTuning] = useState(null);
  const [offerOpen, setOfferOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [speedFilter, setSpeedFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(6);

  const activeVariant = sorted.find((c) => c.id === activeId) || sorted[0] || null;
  const details = extractStandDetails(activeVariant);

  const filtered = sorted.filter((c) => {
    const q = query.trim().toLowerCase();
    const matchText = !q || c.gpu.toLowerCase().includes(q) || c.platform.toLowerCase().includes(q);
    const matchSpeed = speedFilter === 'all' || c.speed === speedFilter;
    return matchText && matchSpeed;
  });

  // Сортировка таблицы по клику на заголовок; пустые значения (нет цены) — всегда в конце
  const [sort, setSort] = useState({ key: 'tco', dir: 'asc' });
  const sortValue = SORT_VALUE[sort.key];
  const tableRows = [...filtered].sort((a, b) => {
    const x = sortValue(a);
    const y = sortValue(b);
    if (x == null || y == null) return x == null ? (y == null ? 0 : 1) : -1;
    const cmp = typeof x === 'string' ? x.localeCompare(y, 'ru') : x - y;
    return sort.dir === 'asc' ? cmp : -cmp;
  });
  const toggleSort = (key) => {
    setSort((s) =>
      s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'asc' }
    );
    setPage(1);
  };

  const safePage = Math.min(page, Math.max(1, Math.ceil(tableRows.length / pageSize)));
  const pagedRows = tableRows.slice((safePage - 1) * pageSize, safePage * pageSize);

  const toggleSelect = (id) => {
    setSelected((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 2) return [prev[1], id];
      return [...prev, id];
    });
  };

  const saveTuned = async (cfg, res, sendToStand = false) => {
    const id = `custom-${Date.now()}`;
    const label = `${cfg.gpu} · ${cfg.w}`;
    const testKey = `${calcParams.model} · ${cfg.tp} карты ${cfg.gpu}`;
    const newRow = {
      id,
      gpu: label,
      gpuName: cfg.gpu,
      platform: res.platformName || 'Платформа каталога',
      tp: cfg.tp,
      cards: res.cards,
      servers: res.servers,
      racks: res.racks,
      power: res.power,
      ttft: res.ttft,
      tpot: res.tpot,
      rps: res.holds,
      capex: res.capex,
      tco: res.tco,
      years: res.years,
      usedGb: res.need,
      availGb: res.avail,
      speed: 'estimate',
      speedNote: 'Пользовательская настройка ползунками',
      testKey,
      tune: { ...cfg, instances: res.instances },
    };

    setRows((prev) => [...prev, newRow]);
    setActiveId(id);
    pushNotification({
      title: 'Вариант добавлен в таблицу',
      body: `${label}: ${res.servers} серв., TCO ${num(res.tco, 1)} млн ₽`,
      kind: 'success',
    });

    if (sendToStand) {
      await enqueueStandJob({
        target: testKey,
        load: `${calcParams.tokensIn} / ${calcParams.tokensOut} ток. · ${cfg.batch} сессий`,
      });
    }
    setTuning(null);
  };

  return (
    <div className="mockup-fade-up flex flex-col gap-6">
      {/* Шапка как на стенде ResultPage.jsx */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <ModelLogo name={calcParams.model} size={42} />
          <div className="min-w-0">
            <h1 className="text-xl font-bold text-slate-900 truncate">{calcParams.model}</h1>
            <p className="mt-1 text-sm text-slate-500 tabular-nums">
              {calcParams.rps} RPS · {calcParams.sessions} сессий · {num(calcParams.tokensIn)} /{' '}
              {num(calcParams.tokensOut)} токенов · TTFT ≤ {calcParams.ttft} мс · TPOT ≤{' '}
              {calcParams.tpot} мс
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Button
            size="sm"
            className="rounded-lg"
            disabled={!activeVariant}
            onClick={() => setOfferOpen(true)}
          >
            <Icon icon="solar:document-text-linear" />
            КП в PDF
          </Button>
          <ShareCalc calc={myCalcHistory[0]} />
          <Button
            variant="outline"
            size="sm"
            className="rounded-lg"
            onClick={() =>
              pushNotification({
                title: 'CSV выгружен',
                body: `Сохранено ${sorted.length} конфигураций`,
                kind: 'success',
              })
            }
          >
            <Icon icon="solar:download-linear" />
            CSV
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="rounded-lg"
            title="Расчёт сохранён в профиле — к нему можно вернуться"
            onClick={() => go('profile/calcs')}
          >
            <Icon icon="solar:history-linear" />
            Мои расчёты
          </Button>
          <Button variant="outline" size="sm" className="rounded-lg" onClick={() => go('select')}>
            <Icon icon="solar:refresh-linear" />
            Новый подбор
          </Button>
        </div>
      </div>

      {activeVariant ? (
        <>
          {/* Вердикт */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200/80 bg-emerald-50/80 p-5 text-emerald-950">
            <div className="flex items-center gap-3">
              <Icon icon="solar:check-circle-bold" className="shrink-0 text-2xl text-emerald-600" />
              <div className="text-lg">
                <span className="font-bold">Помещается.</span> Выбранный вариант —{' '}
                {activeVariant.servers}{' '}
                {plural(activeVariant.servers, 'сервер', 'сервера', 'серверов')},{' '}
                {cards(activeVariant.cards)} {activeVariant.gpu}.
              </div>
            </div>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  size="icon-sm"
                  variant="outline"
                  aria-label="Настроить конфигурацию"
                  className="size-9 rounded-lg bg-white border-emerald-200 hover:border-foreground text-slate-900"
                  onClick={() =>
                    setTuning({
                      id: activeVariant.id,
                      title: activeVariant.gpu,
                      tune: activeVariant.tune,
                      baseTco: activeVariant.tco,
                    })
                  }
                >
                  <Icon icon="solar:tuning-2-linear" className="text-base" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>Тонкая настройка конфигурации</TooltipContent>
            </Tooltip>
          </div>

          {/* 3 ключевые метрики со стенда */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <MetricCard
              label="Достигнутая производительность"
              value={`${num(activeVariant.rps, 1)} RPS`}
              hint={`Цель: ${calcParams.rps} RPS`}
            />
            <MetricCard
              label="TTFT / TPOT"
              value={`${activeVariant.ttft} / ${activeVariant.tpot} мс`}
              hint={`Цели: ${calcParams.ttft} / ${calcParams.tpot} мс`}
            />
            <MetricCard
              label="TCO за 5 лет"
              value={`${num(activeVariant.tco, 1)} млн ₽`}
              hint={`CAPEX ${num(activeVariant.capex, 1)} млн ₽`}
            />
          </div>

          {/* Точный блок «Детали выбранной конфигурации» со стенда ResultPage.jsx */}
          {details && (
            <Card className="rounded-2xl border border-slate-200 p-5 shadow-none gap-0 bg-white">
              <h2 className="mb-4 font-bold text-slate-900">Детали выбранной конфигурации</h2>

              <div className="grid grid-cols-2 gap-5 text-sm md:grid-cols-4">
                <div>
                  <div className="text-slate-500">Память занята</div>
                  <div className="mt-1 font-semibold tabular-nums">{details.usedGb}</div>
                </div>

                <div>
                  <div className="text-slate-500">Доступно памяти</div>
                  <div className="mt-1 font-semibold tabular-nums">{details.availGb}</div>
                </div>

                <div>
                  <div className="text-slate-500">Карт на копию</div>
                  <div className="mt-1 font-semibold tabular-nums">{details.cardsPerCopy}</div>
                </div>

                <div>
                  <div className="text-slate-500">Мощность</div>
                  <div className="mt-1 font-semibold tabular-nums">{details.powerKw}</div>
                </div>

                <div>
                  <div className="text-slate-500">Копий всего</div>
                  <div className="mt-1 font-semibold tabular-nums">{details.totalCopies}</div>
                </div>

                <div>
                  <div className="text-slate-500">Серверов в стойке</div>
                  <div className="mt-1 font-semibold tabular-nums">{details.serversPerRack}</div>
                </div>

                <div>
                  <div className="text-slate-500">Горизонт TCO</div>
                  <div className="mt-1 font-semibold tabular-nums">{details.horizonYears}</div>
                </div>

                <div>
                  <div className="text-slate-500">Статус скорости</div>
                  <div className="mt-1 font-semibold">{details.speedLabel}</div>
                </div>
              </div>
            </Card>
          )}

          <div className="grid gap-4 lg:grid-cols-2">
            <GrowthCard variant={activeVariant} targetRps={Number(calcParams.rps)} />
            <AltCostCard key={activeVariant.id} variant={activeVariant} params={calcParams} />
          </div>
        </>
      ) : (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-5 text-rose-900 font-medium">
          Подходящая конфигурация не найдена.
        </div>
      )}

      {/* Сравнение GPU-конфигураций (как на стенде + поиск, фильтр, пагинация, ползунки и стенд) */}
      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-lg font-bold text-slate-900">Сравнение GPU-конфигураций</h2>
            <span className="text-sm text-slate-500">
              Подходит: {sorted.length} из {sorted.length + rejected.length}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-48">
              <Icon
                icon="solar:magnifer-linear"
                className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                placeholder="Поиск GPU…"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPage(1);
                }}
                className="pl-9 h-8 text-xs rounded-lg focus-visible:ring-0 focus-visible:border-foreground"
              />
            </div>

            <div className="inline-flex items-center bg-muted p-[3px] rounded-lg text-xs">
              {[
                ['all', 'Все'],
                ['test', 'Тест'],
                ['adjusted', 'С поправкой'],
                ['estimate', 'Оценка'],
              ].map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setSpeedFilter(id);
                    setPage(1);
                  }}
                  className={`px-2.5 py-1 rounded-md font-medium transition-colors ${
                    speedFilter === id
                      ? 'bg-background text-foreground font-semibold shadow-xs'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <Button
              variant="outline"
              size="sm"
              className="h-8 rounded-lg text-xs"
              onClick={() => go('compare')}
              disabled={selected.length !== 2}
            >
              <Icon icon="solar:chart-2-linear" />
              A/B ({selected.length}/2)
            </Button>
          </div>
        </div>

        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
          <table className="w-full min-w-[760px] border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <th scope="col" className="w-10 px-3 py-3.5" />
                <SortTh id="gpu" sort={sort} onSort={toggleSort} align="left" className="px-4">
                  GPU и платформа
                </SortTh>
                <SortTh id="cards" sort={sort} onSort={toggleSort}>
                  Количество карт
                </SortTh>
                <SortTh id="servers" sort={sort} onSort={toggleSort}>
                  Серверы
                </SortTh>
                <SortTh id="capex" sort={sort} onSort={toggleSort}>
                  CAPEX, ₽
                </SortTh>
                <SortTh id="tco" sort={sort} onSort={toggleSort}>
                  TCO, ₽
                </SortTh>
                <SortTh id="speed" sort={sort} onSort={toggleSort} hint={terms.speed}>
                  Статус
                </SortTh>
                <th scope="col" className="px-4 py-3.5 text-right">
                  Действия
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {pagedRows.map((c) => {
                const isSelectedRow = activeVariant && c.id === activeVariant.id;
                const existingJob = standRequests.find(
                  (q) => q.target === c.testKey && ['queued', 'running', 'done'].includes(q.status)
                );

                return (
                  <tr
                    key={c.id}
                    onClick={() => setActiveId(c.id)}
                    className={`cursor-pointer transition-colors ${
                      isSelectedRow ? 'bg-emerald-50/55' : 'bg-white hover:bg-slate-50/70'
                    }`}
                  >
                    <td className="px-3 py-3.5 text-center" onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        aria-label={`Выбрать ${c.gpu} для сравнения`}
                        checked={selected.includes(c.id)}
                        onChange={() => toggleSelect(c.id)}
                        className="size-4 accent-foreground align-middle cursor-pointer"
                      />
                    </td>
                    <th scope="row" className="px-4 py-3.5 text-left font-normal">
                      <div className="flex items-center gap-2.5">
                        <GpuVendorLogo vendorOrName={c.gpu} size={28} />
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-slate-900">{c.gpu}</span>
                            {isSelectedRow && (
                              <Badge className="rounded-md px-1.5 py-0 text-[10px] font-medium border bg-emerald-50 text-emerald-700 border-emerald-200/80 shadow-none">
                                выбрана
                              </Badge>
                            )}
                          </div>
                          <div className="text-xs text-slate-500 mt-0.5">
                            {c.platform} · {onCards(c.tp)}
                          </div>
                        </div>
                      </div>
                    </th>
                    <td className="px-3 py-3.5 text-center tabular-nums font-medium">{c.cards}</td>
                    <td className="px-3 py-3.5 text-center tabular-nums">{c.servers}</td>
                    <td className="px-3 py-3.5 text-center tabular-nums">{num(c.capex, 1)} млн</td>
                    <td className="px-3 py-3.5 text-center tabular-nums font-semibold text-slate-900">
                      {num(c.tco, 1)} млн
                    </td>
                    <td className="px-3 py-3.5 text-center" onClick={(e) => e.stopPropagation()}>
                      <Tooltip>
                        <TooltipTrigger className="cursor-help">
                          <SpeedBadge status={c.speed} />
                        </TooltipTrigger>
                        <TooltipContent>{c.speedNote}</TooltipContent>
                      </Tooltip>
                    </td>
                    <td
                      className="px-4 py-3.5 text-right whitespace-nowrap"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="inline-grid grid-cols-[32px_32px] items-center justify-end gap-1.5">
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Button
                              variant="outline"
                              size="icon-sm"
                              aria-label={`Настроить ${c.gpu}`}
                              className="size-8 rounded-lg hover:border-foreground"
                              onClick={() =>
                                setTuning({
                                  id: c.id,
                                  title: c.gpu,
                                  tune: c.tune,
                                  baseTco: c.tco,
                                })
                              }
                            >
                              <Icon icon="solar:tuning-2-linear" />
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent>Тонкая настройка конфигурации</TooltipContent>
                        </Tooltip>

                        {existingJob ? (
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <a
                                href={
                                  existingJob.status === 'done' && existingJob.link
                                    ? `#/${existingJob.link}`
                                    : '#/tests/requests'
                                }
                                aria-label={
                                  existingJob.status === 'done'
                                    ? 'Тест готов — открыть отчёт'
                                    : 'Заявка на стенде — открыть очередь'
                                }
                                className={`size-8 rounded-lg border grid place-items-center transition-colors ${
                                  existingJob.status === 'done'
                                    ? 'bg-emerald-50 border-emerald-200 text-emerald-700 hover:border-emerald-400'
                                    : 'bg-sky-50 border-sky-200 text-sky-700 hover:border-sky-400'
                                }`}
                              >
                                {existingJob.status === 'done' ? (
                                  <Icon icon="solar:check-circle-bold" className="text-base" />
                                ) : existingJob.status === 'running' ? (
                                  <span className="size-3.5 rounded-full border-2 border-sky-600 border-t-transparent animate-spin" />
                                ) : (
                                  <Icon icon="solar:clock-circle-linear" className="text-base" />
                                )}
                              </a>
                            </TooltipTrigger>
                            <TooltipContent>
                              {existingJob.status === 'done'
                                ? 'Тест готов — открыть отчёт'
                                : existingJob.status === 'running'
                                  ? 'Выполняется на стенде — открыть заявку'
                                  : 'В очереди на стенд — открыть заявку'}
                            </TooltipContent>
                          </Tooltip>
                        ) : c.speed !== 'test' ? (
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <Button
                                variant="ghost"
                                size="icon-sm"
                                className="size-8 rounded-lg text-slate-600 hover:text-foreground"
                                aria-label="Запустить на стенде"
                                onClick={() =>
                                  enqueueStandJob({
                                    target: c.testKey || `${calcParams.model} · ${c.gpu}`,
                                  })
                                }
                              >
                                <Icon icon="solar:test-tube-linear" />
                              </Button>
                            </TooltipTrigger>
                            <TooltipContent>Проверить на стенде</TooltipContent>
                          </Tooltip>
                        ) : (
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <a
                                href="#/tests"
                                aria-label="Подтверждено бенчмарком"
                                className="size-8 rounded-lg text-emerald-600 hover:bg-emerald-50 grid place-items-center transition-colors"
                              >
                                <Icon icon="solar:verified-check-linear" className="text-base" />
                              </a>
                            </TooltipTrigger>
                            <TooltipContent>Подтверждено тестом — открыть каталог</TooltipContent>
                          </Tooltip>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <PaginationBar
          page={safePage}
          pageSize={pageSize}
          total={filtered.length}
          onPageChange={setPage}
          onPageSizeChange={setPageSize}
          pageSizes={[6, 12, 24]}
        />
      </section>

      {/* Свёрнутый блок «Отсеяно» как на стенде ResultPage.jsx */}
      <details className="group overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <summary className="flex cursor-pointer list-none items-center gap-3 p-5 font-bold text-slate-900">
          <Icon
            icon="solar:alt-arrow-right-linear"
            className="transition-transform group-open:rotate-90"
          />
          Отсеяно: {rejected.length}
        </summary>

        <div className="divide-y divide-slate-200 border-t border-slate-200">
          {rejected.length === 0 ? (
            <p className="p-5 text-sm text-slate-500">Отсеянных вариантов нет.</p>
          ) : (
            rejected.map((r) => (
              <div key={r.id} className="flex flex-wrap items-center justify-between gap-3 p-5">
                <div className="flex items-center gap-3">
                  <GpuVendorLogo vendorOrName={r.name} size={28} />
                  <div>
                    <div className="font-semibold text-slate-900">{r.name}</div>
                    <p className="mt-0.5 text-sm text-slate-600">{r.reason}</p>
                  </div>
                </div>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      variant="outline"
                      size="icon-sm"
                      aria-label={`Настроить ${r.name}`}
                      className="size-8 rounded-lg hover:border-foreground"
                      onClick={() =>
                        setTuning({
                          id: r.id,
                          title: r.name,
                          tune: r.tune,
                          baseTco: null,
                        })
                      }
                    >
                      <Icon icon="solar:tuning-2-linear" />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>Подобрать параметры вручную</TooltipContent>
                </Tooltip>
              </div>
            ))
          )}
        </div>
      </details>

      {tuning && (
        <Tuner
          key={tuning.id || tuning.title}
          title={tuning.title}
          initial={tuning.tune}
          baseTco={tuning.baseTco}
          onClose={() => setTuning(null)}
          onSave={(cfg, res) => saveTuned(cfg, res, false)}
          onTest={(cfg, res) => saveTuned(cfg, res, true)}
        />
      )}
      {offerOpen && (
        <OfferDialog
          open
          onClose={() => setOfferOpen(false)}
          variants={sorted}
          activeId={activeVariant?.id}
        />
      )}
    </div>
  );
}
