import { useEffect, useId, useRef, useState } from 'react';
import { useNavigate, useOutletContext, useParams, useSearchParams } from 'react-router';
import { Icon } from '@iconify/react';
import FavoriteStar from '@/components/FavoriteStar';
import { CheckCircle2, Copy, Download, Link2, Link2Off, Printer } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import ConfiguratorBrand from '@/components/ui/ConfiguratorBrand';
import { displayText } from '@/lib/utils';
import { api, getApiError, type AuthUser } from '@/api';
import type {
  CalculationComparison,
  CalculationResponse,
  ComparisonVariant,
  SettingsVersion,
} from '@/api-types';
import {
  candidateColumns,
  configurationLabel,
  csvNumber,
  downloadBlob,
  downloadCalculationCsv,
  formatMoney,
  formatNumber,
  resultRows,
  type CandidateRow,
} from '@/components/result/result-data';
import ComparisonOfferDialog, { type OfferForm } from '@/components/result/ComparisonOfferDialog';
import {
  OfferSources,
  OfferTask,
  type ReportVariant,
} from '@/components/result/ComparisonReportDetails';
import {
  loadCalculationArchive,
  offerLimits,
  type CalculationArchive,
} from '@/components/result/calculation-archive';
import { LineChart, StackedBarChart } from '@/mockup/components/Charts';
import OfferQr from '@/components/result/OfferQr';
import '@/components/result/comparison-report.css';

interface Metric {
  label: string;
  read: (candidate: CandidateRow) => number | null | undefined;
  better: 'higher' | 'lower';
  digits?: number;
  money?: boolean;
}

const metrics: Metric[] = [
  {
    label: 'Требуемая видеопамять, ГБ',
    read: (row) => row.memory?.totalGb,
    better: 'lower',
    digits: 1,
  },
  {
    label: 'Доступная видеопамять, ГБ',
    read: (row) => row.memory?.availableGb,
    better: 'higher',
    digits: 1,
  },
  { label: 'Генерация, ток/с', read: (row) => row.performance?.throughput, better: 'higher' },
  { label: 'TTFT p99, мс', read: (row) => row.ttftMs, better: 'lower', digits: 2 },
  { label: 'TPOT p99, мс', read: (row) => row.tpotMs, better: 'lower', digits: 3 },
  { label: 'Достигаемый RPS', read: (row) => row.achievedRps, better: 'higher', digits: 1 },
  { label: 'Карт', read: (row) => row.totalCards, better: 'lower' },
  { label: 'Серверов', read: (row) => row.servers, better: 'lower' },
  { label: 'Стоек', read: (row) => row.racks, better: 'lower' },
  { label: 'Мощность, кВт', read: (row) => row.totalPowerKw, better: 'lower', digits: 1 },
  { label: 'CAPEX', read: (row) => row.capexRub, better: 'lower', money: true },
  { label: 'TCO', read: (row) => row.totalTcoRub, better: 'lower', money: true },
];

const rublesPerMillion = 1_000_000;

function formatMetric(metric: Metric, value: number | null | undefined) {
  if (value == null) return 'нет данных';
  return metric.money
    ? formatNumber(value / rublesPerMillion, 2)
    : formatNumber(value, metric.digits);
}

function differenceValues(a: number | null | undefined, b: number | null | undefined) {
  if (a == null || b == null) return { delta: null, percent: null };

  const delta = b - a;
  return { delta, percent: a === 0 ? null : (delta / Math.abs(a)) * 100 };
}

function formatDifference(value: number | null, digits: number, unit = '') {
  if (value == null) return 'нет данных';
  return (
    value
      .toLocaleString('ru-RU', {
        signDisplay: 'exceptZero',
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
      })
      .replace('-', '−') + unit
  );
}

function candidatePlatform(candidate: CandidateRow) {
  return [displayText(candidate.platformName), candidate.tp != null ? 'TP ' + candidate.tp : null]
    .filter(Boolean)
    .join(' · ');
}

function metricLabel(metric: Metric, tcoLabel: string) {
  return metric.label === 'TCO' ? tcoLabel : metric.label;
}

function variantLabel(letter: 'A' | 'B', candidate: CandidateRow) {
  return [letter, displayText(candidate.gpuName), candidatePlatform(candidate)]
    .filter(Boolean)
    .join(' · ');
}

function comparisonRecords(a: CandidateRow, b: CandidateRow, tcoLabel: string) {
  return [
    ['Показатель', variantLabel('A', a), variantLabel('B', b), 'Разница B − A', 'Разница B − A, %'],
    ...metrics.map((metric) => {
      const left = metric.read(a);
      const right = metric.read(b);
      const { delta, percent } = differenceValues(left, right);
      const digits = metric.money ? 2 : metric.digits;
      return [
        metricLabel(metric, tcoLabel) + (metric.money ? ', ₽' : ''),
        csvNumber(left, digits),
        csvNumber(right, digits),
        csvNumber(delta, digits),
        csvNumber(percent, 1),
      ];
    }),
  ];
}

function ComparisonTable({
  a,
  b,
  tcoLabel,
}: {
  a: CandidateRow;
  b: CandidateRow;
  tcoLabel: string;
}) {
  const bestValueId = useId();
  const betterClassName =
    'bg-emerald-50 font-semibold text-emerald-950 dark:bg-emerald-950 dark:text-emerald-100';
  const numberClassName = 'px-3 py-2.5 text-right tabular-nums';

  return (
    <div className="overflow-x-auto rounded-xl border border-border">
      <span id={bestValueId} className="sr-only select-none">
        Лучшее значение.
      </span>
      <table aria-label="Показатели сравнения" className="w-full min-w-[510px] text-sm">
        <thead className="bg-muted/50 text-muted-foreground">
          <tr>
            <th scope="col" className="px-3 py-3 text-left">
              Показатель
            </th>
            {[a, b].map((candidate, index) => (
              <th scope="col" key={index} className="px-3 py-3 text-right align-top">
                {index === 0 ? 'A' : 'B'}
                <span className="block font-normal text-foreground">
                  {displayText(candidate.gpuName) ?? 'GPU не указана'}
                </span>
              </th>
            ))}
            <th scope="col" className="px-3 py-3 text-right whitespace-nowrap">
              A − B
            </th>
            <th
              scope="col"
              aria-label="Разница A относительно B, в процентах"
              className="px-3 py-3 text-right"
            >
              %
            </th>
          </tr>
        </thead>
        <tbody>
          {metrics.map((metric) => {
            const left = metric.read(a);
            const right = metric.read(b);
            const { delta, percent } = differenceValues(right, left);
            const digits = metric.money ? 2 : (metric.digits ?? 0);
            const amount = metric.money && delta != null ? delta / rublesPerMillion : delta;
            const winner =
              delta == null || delta === 0
                ? null
                : delta < 0 === (metric.better === 'lower')
                  ? 'a'
                  : 'b';
            const percentColor =
              percent == null || !winner
                ? 'text-muted-foreground'
                : winner === 'a'
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-red-700 dark:text-red-400';

            return (
              <tr key={metric.label} className="border-t border-border">
                <th scope="row" className="px-3 py-2.5 text-left font-medium">
                  {metricLabel(metric, tcoLabel)}
                  {metric.money && <span className="text-muted-foreground">, млн ₽</span>}
                </th>
                <td
                  className={numberClassName + (winner === 'a' ? ' ' + betterClassName : '')}
                  aria-describedby={winner === 'a' ? bestValueId : undefined}
                >
                  {formatMetric(metric, left)}
                </td>
                <td
                  className={numberClassName + (winner === 'b' ? ' ' + betterClassName : '')}
                  aria-describedby={winner === 'b' ? bestValueId : undefined}
                >
                  {formatMetric(metric, right)}
                </td>
                <td className={numberClassName + ' whitespace-nowrap text-muted-foreground'}>
                  {formatDifference(amount, digits)}
                </td>
                <td
                  className={numberClassName + ' whitespace-nowrap font-semibold ' + percentColor}
                >
                  {formatDifference(percent, 1, ' %')}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function ComparisonSummary({
  a,
  b,
  period,
}: {
  a: LoadedVariant;
  b: LoadedVariant;
  period: string;
}) {
  const left = a.candidate.totalTcoRub;
  const right = b.candidate.totalTcoRub;
  if (left == null || right == null || (a.horizon ?? null) !== (b.horizon ?? null)) return null;

  const savings = Math.abs(left - right);
  const higherCost = Math.max(left, right);
  const winner = left < right ? a : b;
  const term = period ? ' ' + period : '';
  const savingsLabel = savings < 10_000 ? formatNumber(savings, 2) + ' ₽' : formatMoney(savings);

  return (
    <div className="flex items-center gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-4 text-emerald-950 sm:px-5 sm:text-lg dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-100">
      <CheckCircle2
        aria-hidden="true"
        className="size-6 shrink-0 text-emerald-600 dark:text-emerald-400"
      />
      {savings === 0 ? (
        <p>
          Оба варианта имеют одинаковый TCO{term} ({formatMoney(left)})
        </p>
      ) : (
        <p>
          Вариант <strong>{winner === a ? 'A' : 'B'}</strong> (
          {displayText(winner.candidate.gpuName) ?? 'GPU не указана'}) выгоднее на{' '}
          <strong>{savingsLabel}</strong>
          {term}
          {higherCost > 0 && ' (' + formatNumber((savings / higherCost) * 100, 1) + ' % экономии)'}
        </p>
      )}
    </div>
  );
}

function cumulativeCosts(candidate: CandidateRow, horizon?: number | null) {
  const years = candidate.yearlyCosts;
  if (!years?.length || (horizon != null && years.length !== horizon)) return null;

  const byYear = [...years].sort((a, b) => (a.year ?? 0) - (b.year ?? 0));
  const points = [0];
  let cumulative = 0;
  for (const [index, { year, totalRub }] of byYear.entries()) {
    if (year !== index + 1 || totalRub == null || !Number.isFinite(totalRub) || totalRub < 0) {
      return null;
    }
    cumulative += totalRub;
    points.push(cumulative / rublesPerMillion);
  }
  // Сервер округляет годовые суммы и общий итог до целых рублей независимо.
  if (candidate.totalTcoRub != null) {
    if (Math.abs(cumulative - candidate.totalTcoRub) > (years.length + 1) / 2) return null;
    points[points.length - 1] = candidate.totalTcoRub / rublesPerMillion;
  }
  return points;
}

function costBreakdown(candidate: CandidateRow) {
  const { capexRub, totalTcoRub } = candidate;
  if (
    capexRub == null ||
    totalTcoRub == null ||
    !Number.isFinite(capexRub) ||
    !Number.isFinite(totalTcoRub) ||
    capexRub < 0 ||
    totalTcoRub < capexRub
  ) {
    return null;
  }
  return [capexRub / rublesPerMillion, (totalTcoRub - capexRub) / rublesPerMillion];
}

function estimatedCumulativeCosts(
  candidate: CandidateRow,
  horizon?: number | null,
  warrantyRate?: number
) {
  const costs = costBreakdown(candidate);
  if (
    !costs ||
    horizon == null ||
    !Number.isInteger(horizon) ||
    horizon < 1 ||
    warrantyRate == null
  ) {
    return null;
  }

  const [capex, totalOpex] = costs;
  const annualWarranty = capex * warrantyRate;
  const annualOpex = (totalOpex - annualWarranty * (horizon - 1)) / horizon;
  if (annualOpex < 0) return null;

  return [
    0,
    ...Array.from({ length: horizon }, (_, index) =>
      index + 1 === horizon
        ? capex + totalOpex
        : capex + annualOpex * (index + 1) + annualWarranty * index
    ),
  ];
}

function ComparisonCharts({
  a,
  b,
  period,
}: {
  a: LoadedVariant;
  b: LoadedVariant;
  period: string;
}) {
  const variants = [
    { ...a, label: 'A', color: 'var(--primary)' },
    { ...b, label: 'B', color: 'var(--muted-foreground)' },
  ].map((variant) => ({
    ...variant,
    name: variant.label + ': ' + (displayText(variant.candidate.gpuName) ?? 'GPU не указана'),
  }));
  const annualCosts = variants.map(({ label, name, candidate, color, horizon, settings }) => {
    const saved = cumulativeCosts(candidate, horizon);
    const estimated = saved
      ? null
      : estimatedCumulativeCosts(candidate, horizon, warrantyRate(settings));
    return { label, name, values: saved ?? estimated, color, estimated: estimated != null };
  });
  const yearCount = Math.max(0, ...annualCosts.map(({ values }) => (values?.length ?? 0) - 1));
  const showStart = yearCount <= 1;
  const series = annualCosts.flatMap(({ name, values, color, estimated }) =>
    values
      ? [
          {
            name: estimated ? name + ' (оценка)' : name,
            color,
            values: showStart ? values : values.slice(1),
          },
        ]
      : []
  );
  const years = Array.from({ length: yearCount }, (_, index) => index + 1 + '-й год');
  const labels = showStart ? ['Начало', ...years] : years;

  const split = variants.map(({ label, name, candidate, horizon }) => ({
    label,
    name:
      a.horizon !== b.horizon
        ? label +
          ' (' +
          (horizon == null ? 'срок неизвестен' : horizon + ' г.') +
          ')' +
          name.slice(1)
        : name,
    values: costBreakdown(candidate),
  }));
  const bars = split.flatMap(({ name, values }) => (values ? [{ name, values }] : []));
  const hasPositiveCosts = bars.some(({ values }) => values.some((value) => value > 0));

  const costsTitle = 'Структура CAPEX и OPEX' + (period ? ' ' + period : '') + ', млн ₽';

  return (
    <div className="grid min-w-0 content-start gap-5">
      <section className="min-w-0 rounded-2xl border border-border p-4 sm:p-5">
        <h2 className="mb-4 text-base font-semibold sm:text-lg">
          TCO накопительно по годам, млн ₽
        </h2>
        {series.length ? (
          <LineChart
            title="TCO накопительно по годам, млн ₽"
            labels={labels}
            series={series}
            yMin={showStart ? 0 : undefined}
            tickEvery={Math.max(1, Math.ceil(yearCount / 8))}
            digits={2}
            showValues={yearCount <= 6}
          />
        ) : (
          <p className="text-sm text-muted-foreground">нет данных</p>
        )}
        {series.length === 1 && (
          <p className="mt-2 text-sm text-muted-foreground">
            {annualCosts.find(({ values }) => values == null)?.label}: нет данных
          </p>
        )}
      </section>
      <section className="min-w-0 rounded-2xl border border-border p-4 sm:p-5 [&_figure>div]:text-base [&_svg_text]:text-[14px] [&_svg_foreignObject_span]:text-[14px]">
        <h2 className="mb-4 text-base font-semibold sm:text-lg">{costsTitle}</h2>
        {a.horizon !== b.horizon && (
          <p className="mb-2 text-sm text-muted-foreground">
            Сроки владения различаются. Сравнивайте расходы за одинаковые годы на графике выше.
          </p>
        )}
        {hasPositiveCosts ? (
          <StackedBarChart
            title={costsTitle}
            labelWidth={208}
            digits={2}
            rows={bars}
            parts={[
              { name: 'CAPEX (оборудование)', color: 'var(--primary)' },
              { name: 'Эксплуатация' + (period ? ' ' + period : ''), color: 'var(--brand-sky)' },
            ]}
            unit="млн ₽"
          />
        ) : (
          <p className="text-sm text-muted-foreground">
            {bars.length ? 'Совокупные затраты составляют 0 ₽.' : 'нет данных'}
          </p>
        )}
        {hasPositiveCosts && (
          <p className="mt-2 text-xs text-muted-foreground">
            Суммы округлены отдельно. Наведите на сегмент, чтобы увидеть точную сумму.
          </p>
        )}
        {bars.length === 1 && (
          <p className="mt-2 text-sm text-muted-foreground">
            {split.find(({ values }) => values == null)?.label}: нет данных
          </p>
        )}
      </section>
    </div>
  );
}

async function copyComparisonLink() {
  try {
    await navigator.clipboard.writeText(window.location.href);
    toast.success('Ссылка скопирована');
  } catch {
    toast.error('Скопируйте ссылку из адресной строки браузера.');
  }
}

/** Публичная ссылка на сравнение: открывается без входа, только просмотр. */
function sharedComparisonUrl(token: string) {
  return window.location.origin + '/shared/compare/' + encodeURIComponent(token);
}

interface LoadedCalculation {
  response: CalculationResponse;
  settings: SettingsVersion | null;
}

interface LoadedVariant extends LoadedCalculation {
  candidate: CandidateRow;
  horizon?: number | null;
}

interface ComparisonData {
  a: LoadedVariant;
  b: LoadedVariant;
  comparison?: CalculationComparison;
}

async function loadCalculation(
  id: string | number,
  signal: AbortSignal,
  candidateIndexes?: number[]
): Promise<LoadedCalculation> {
  // Сравнению нужны только его варианты, а не все тысячи сборок расчёта
  const response = await api.getCalculation(
    id,
    signal,
    candidateIndexes ? { candidateIndexes } : undefined
  );
  if (!response) throw new Error('Сохранённый расчёт не найден.');

  const settings =
    response.settingsVersionId == null
      ? null
      : await api.getSettingsVersion(response.settingsVersionId, signal).catch(() => null);
  return { response, settings };
}

function withCandidate(calculation: LoadedCalculation, candidate: CandidateRow): LoadedVariant {
  return {
    ...calculation,
    candidate,
    horizon: candidate.cost?.horizonYears ?? calculation.response.result?.cost?.horizonYears,
  };
}

function loadSavedVariant(calculation: LoadedCalculation, snapshot: ComparisonVariant) {
  const candidates = resultRows(calculation.response);
  const row =
    snapshot.candidateIndex == null
      ? (candidates.find(({ isSelected }) => isSelected) ??
        candidates.find(({ candidateIndex }) => candidateIndex === 0))
      : candidates.find(({ candidateIndex }) => candidateIndex === snapshot.candidateIndex);
  if (!row) throw new Error('Кандидат из сравнения не найден в сохранённом расчёте.');

  return withCandidate(calculation, {
    ...row,
    modelName: displayText(snapshot.modelName) ?? displayText(row.modelName),
    gpuName: displayText(snapshot.gpuName) ?? row.gpuName,
    platformName: displayText(snapshot.platformName),
    tp: snapshot.tp,
    gpuCount: snapshot.gpuCount,
    totalCards: snapshot.totalCards,
    servers: snapshot.servers,
    racks: snapshot.racks,
    totalPowerKw: snapshot.totalPowerKw,
    ttftMs: snapshot.ttftP99Ms,
    tpotMs: snapshot.tpotP99Ms,
    achievedRps: snapshot.achievedRps,
    capexRub: snapshot.capexRub,
    totalTcoRub: snapshot.totalTcoRub,
  });
}

async function loadSavedComparison(id: string, signal: AbortSignal): Promise<ComparisonData> {
  const comparison = await api.getComparison(id, signal);
  const { variantA, variantB } = comparison;
  const indexes = (variant: ComparisonVariant) =>
    variant.candidateIndex == null ? [0] : [variant.candidateIndex];
  const sameCalculation = variantA.calculationId === variantB.calculationId;
  const first = loadCalculation(
    variantA.calculationId,
    signal,
    sameCalculation ? [...indexes(variantA), ...indexes(variantB)] : indexes(variantA)
  );
  const second = sameCalculation
    ? first
    : loadCalculation(variantB.calculationId, signal, indexes(variantB));
  const [a, b] = await Promise.all([first, second]);

  return {
    a: loadSavedVariant(a, variantA),
    b: loadSavedVariant(b, variantB),
    comparison,
  };
}

async function loadPublicComparison(token: string, signal: AbortSignal): Promise<ComparisonData> {
  const shared = await api.getPublicComparison(token, signal);
  const { comparison } = shared;
  return {
    a: loadSavedVariant(
      { response: shared.calculationA, settings: shared.settingsA ?? null },
      comparison.variantA
    ),
    b: loadSavedVariant(
      { response: shared.calculationB, settings: shared.settingsB ?? null },
      comparison.variantB
    ),
    comparison,
  };
}

async function loadLegacyComparison(
  id: string,
  aKey: string,
  bKey: string,
  signal: AbortSignal
): Promise<ComparisonData> {
  const calculation = await loadCalculation(id, signal);
  const candidates = resultRows(calculation.response);
  const a = candidates.find(({ key }) => String(key) === aKey);
  const b = candidates.find(({ key }) => String(key) === bKey);
  if (!a || !b) throw new Error('Кандидаты из ссылки не найдены в сохранённом расчёте.');

  return { a: withCandidate(calculation, a), b: withCandidate(calculation, b) };
}

function warrantyRate(settings: SettingsVersion | null) {
  if (!settings) return undefined;
  const rate =
    settings.settings.find(({ settingKey }) => settingKey === 'warranty_rate')?.value ??
    settings.settings.find(({ settingKey }) => settingKey === 'warranty_percent')?.value ??
    0.1;
  if (!Number.isFinite(rate) || rate < 0) return undefined;
  return rate > 1 ? rate / 100 : rate;
}

type ComparisonSource =
  | { id: string; aKey?: never; bKey?: never; token?: never }
  | { id: string; aKey: string; bKey: string; token?: never }
  | { token: string; id?: never; aKey?: never; bKey?: never };

interface ShareControls {
  busy: boolean;
  /** Только что скопировали – пару секунд показываем «Скопировано». */
  copied: boolean;
  /** Доступ по ссылке включён – рядом кнопка «Закрыть доступ». */
  shared: boolean;
  onShare: () => void;
  onUnshare: () => void;
}

function ComparisonHeader({
  variants,
  share,
  readOnly,
  favorite,
}: {
  /** Сохранённое сравнение – звёздочка «в избранное» у заголовка. */
  favorite?: { id: number; name: string };
  variants?: {
    a: CandidateRow;
    b: CandidateRow;
    exporting: boolean;
    exportCsv: () => void;
    openOffer: () => void;
  };
  /** Сохранённое сравнение: ссылка без входа. Нет – копируем адрес страницы (нужен вход). */
  share?: ShareControls;
  /** Открыто по публичной ссылке: только просмотр, без выгрузок. */
  readOnly?: boolean;
}) {
  return (
    <header className="grid min-w-0 items-center gap-x-4 gap-y-2 @min-[720px]:grid-cols-[minmax(0,1fr)_auto]">
      <h1 className="flex min-h-8 items-center gap-1.5 text-xl font-bold">
        Сравнение конфигураций
        {favorite && <FavoriteStar kind="comparison" id={favorite.id} name={favorite.name} />}
      </h1>
      {variants && (
        <>
          <p className="text-sm font-semibold text-muted-foreground @min-[720px]:col-span-2">
            {configurationLabel(variants.a)} vs {configurationLabel(variants.b)}
          </p>
          {!readOnly && (
            <div className="flex flex-wrap gap-2 @min-[720px]:col-start-2 @min-[720px]:row-start-1">
              {share ? (
                <Button
                  type="button"
                  variant="outline"
                  disabled={share.busy}
                  onClick={share.onShare}
                  title="Ссылка откроется без входа, только для просмотра. Закрыть доступ – в истории сравнений"
                >
                  {share.copied ? (
                    <CheckCircle2 aria-hidden="true" className="text-green-700" />
                  ) : (
                    <Link2 aria-hidden="true" />
                  )}
                  {share.copied ? 'Скопировано' : 'Ссылка'}
                </Button>
              ) : (
                <Button type="button" variant="outline" onClick={() => void copyComparisonLink()}>
                  <Copy aria-hidden="true" /> Скопировать ссылку
                </Button>
              )}
              {share?.shared && (
                <Button
                  type="button"
                  variant="ghost"
                  disabled={share.busy}
                  onClick={share.onUnshare}
                  title="Старая ссылка перестанет открываться"
                >
                  <Link2Off aria-hidden="true" /> Закрыть доступ
                </Button>
              )}
              <Button
                type="button"
                variant="outline"
                disabled={variants.exporting}
                onClick={variants.exportCsv}
              >
                <Download aria-hidden="true" /> {variants.exporting ? 'Скачиваем…' : 'Экспорт CSV'}
              </Button>
              <Button
                type="button"
                className="bg-primary text-primary-foreground hover:bg-primary/90"
                onClick={variants.openOffer}
              >
                <Printer aria-hidden="true" /> КП в PDF
              </Button>
            </div>
          )}
        </>
      )}
    </header>
  );
}

function makeReportVariant(
  variant: LoadedVariant,
  calculationId: string | number,
  archive: CalculationArchive
): ReportVariant {
  return {
    candidate: variant.candidate,
    calculationId,
    archive,
    request: variant.response.request,
    settingsVersion: variant.response.settingsVersionNumber ?? variant.settings?.versionNumber,
    settingsVersionId: variant.response.settingsVersionId,
    settingsVersionDate: variant.settings?.createdAt,
    catalogSnapshotDate: variant.response.createdAt,
  };
}

interface ComparisonOfferReport {
  a: ReportVariant;
  b: ReportVariant;
}

function offerTcoLabel(horizon?: number | null) {
  return candidateColumns(horizon).find((column) => column.field === 'totalTcoRub')?.label ?? 'TCO';
}

function offerOption(candidate: CandidateRow) {
  const price = candidate.totalTcoRub == null ? 'без цены' : formatMoney(candidate.totalTcoRub);
  return configurationLabel(candidate) + ' (' + price + ')';
}

function offerAlternatives(selected: LoadedVariant, other: LoadedVariant) {
  const options = [
    other,
    ...resultRows(selected.response).map((candidate) => withCandidate(selected, candidate)),
    ...(selected.response === other.response
      ? []
      : resultRows(other.response).map((candidate) => withCandidate(other, candidate))),
  ];
  const picked = [selected];
  for (const option of options) {
    const index = option.candidate.candidateIndex ?? option.candidate.key;
    if (
      picked.some(
        (variant) =>
          variant.response === option.response &&
          (variant.candidate.candidateIndex ?? variant.candidate.key) === index
      )
    ) {
      continue;
    }
    picked.push(option);
    if (picked.length === 3) break;
  }
  return picked.slice(1);
}

function OfferDocument({
  data,
  report,
  form,
  shareUrl,
}: {
  data: ComparisonData;
  report: ComparisonOfferReport;
  form: OfferForm;
  /** Публичная ссылка на сравнение; null – ещё не включили или сравнение не сохранено. */
  shareUrl?: string | null;
}) {
  const { username, department } = useOutletContext<AuthUser>();
  const selected = form.variant === 'A' ? data.a : data.b;
  const other = form.variant === 'A' ? data.b : data.a;
  const selectedReport = form.variant === 'A' ? report.a : report.b;
  const { candidate } = selected;
  const model =
    displayText(selectedReport.archive.model.get('name')) ??
    displayText(candidate.modelName) ??
    'модели';
  const customer = form.customer.trim();
  const validUntil = new Date(form.issuedAt);
  validUntil.setDate(validUntil.getDate() + form.validDays);

  const limits = offerLimits(selectedReport.archive, selectedReport.request?.load);
  const storedYears = cumulativeCosts(candidate, selected.horizon);
  const estimatedYears = storedYears
    ? null
    : estimatedCumulativeCosts(candidate, selected.horizon, warrantyRate(selected.settings));
  const yearlyTotals = (storedYears ?? estimatedYears ?? []).slice(1);
  const yearGroups = Array.from({ length: Math.ceil(yearlyTotals.length / 5) }, (_, index) =>
    yearlyTotals.slice(index * 5, (index + 1) * 5)
  );

  const alternatives = form.includeAlternative ? offerAlternatives(selected, other) : [];
  const priceNote =
    form.vat === 0
      ? 'Цены без НДС'
      : 'Цены с НДС ' + form.vat.toLocaleString('ru-RU', { maximumFractionDigits: 1 }) + ' %';
  const multiplier = 1 + form.vat / 100;
  /** Миллионы рублей с НДС, без подписи: единица – в заголовке столбца. */
  const millions = (value: number | null | undefined) =>
    value == null ? 'нет данных' : formatNumber((value * multiplier) / rublesPerMillion, 2);
  const money = (value: number | null | undefined) =>
    value == null ? 'нет данных' : formatMoney(value * multiplier);
  const tcoTitle = offerTcoLabel(selected.horizon);
  const gpuLine = [
    candidate.totalCards != null ? formatNumber(candidate.totalCards) + ' ×' : null,
    displayText(candidate.gpuName),
  ]
    .filter(Boolean)
    .join(' ');
  const speedText = (status: CandidateRow['speed']['ttft']) =>
    ({
      'подтверждено тестом': 'подтверждена тестом на стенде',
      'с поправкой': 'расчётная оценка с поправкой по тестам',
      оценка: 'расчётная оценка, без теста на стенде',
    })[status.text] ?? status.text;
  const speedSource =
    candidate.speed.ttft === candidate.speed.tpot
      ? speedText(candidate.speed.ttft)
      : 'TTFT – ' + speedText(candidate.speed.ttft) + ', TPOT – ' + speedText(candidate.speed.tpot);
  const solution: [string, string][] = [
    ['Ускорители', gpuLine || 'нет данных'],
    ['Сборка', displayText(candidate.platformName) ?? 'нет данных'],
    [
      'Размещение',
      [
        candidate.servers != null && 'серверов: ' + formatNumber(candidate.servers),
        candidate.racks != null && 'стоек: ' + formatNumber(candidate.racks),
        candidate.tp != null && 'TP ' + formatNumber(candidate.tp),
      ]
        .filter(Boolean)
        .join(', ') || 'нет данных',
    ],
    [
      'Потребляемая мощность',
      candidate.totalPowerKw == null
        ? 'нет данных'
        : formatNumber(candidate.totalPowerKw, 1) + ' кВт',
    ],
    ['Скорость', speedSource],
  ];
  const keyFigures = [
    { label: 'Вложения (CAPEX)', value: money(candidate.capexRub) },
    { label: tcoTitle, value: money(candidate.totalTcoRub) },
    { label: 'TTFT p99', value: offerMs(candidate.ttftMs), limit: limits.ttft },
    { label: 'TPOT p99', value: offerMs(candidate.tpotMs), limit: limits.tpot },
  ];
  let section = 1;
  const heading = (title: string) => <h2>{section++ + '. ' + title}</h2>;

  return (
    <article className="comparison-offer-document">
      <header className="offer-head">
        <ConfiguratorBrand />
        <dl className="offer-meta">
          <dt>Номер</dt>
          <dd>
            КП-{data.comparison?.id ?? selectedReport.calculationId}-{form.variant}
          </dd>
          <dt>Дата</dt>
          <dd>{form.issuedAt.toLocaleDateString('ru-RU')}</dd>
          <dt>Действует до</dt>
          <dd>{validUntil.toLocaleDateString('ru-RU')}</dd>
        </dl>
      </header>

      <div className="offer-title">
        <h1>Коммерческое предложение</h1>
        <p>
          Инфраструктура для инференса модели <strong>{model}</strong>
        </p>
        {customer && (
          <p className="offer-to">
            Для: <strong>{customer}</strong>
          </p>
        )}
      </div>

      <OfferTask variant={selectedReport} heading={heading('Задача')} />

      <section>
        {heading('Предлагаемое решение')}
        <table className="offer-kv">
          <tbody>
            {solution.map(([label, value]) => (
              <tr key={label}>
                <th scope="row">{label}</th>
                <td>{value}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <dl className="offer-figures">
          {keyFigures.map(({ label, value, limit }) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd className="offer-figure">{value}</dd>
              {limit != null && <dd className="offer-limit">требование ≤ {offerMs(limit)}</dd>}
            </div>
          ))}
        </dl>
      </section>

      {yearGroups.length > 0 && (
        <section>
          {heading(
            'Стоимость владения нарастающим итогом, млн ₽' + (estimatedYears ? ' (оценка)' : '')
          )}
          {yearGroups.map((years, group) => (
            <table className="offer-table offer-years" key={group}>
              <thead>
                <tr>
                  {years.map((_, index) => (
                    <th scope="col" key={index}>
                      {group * 5 + index + 1}-й год
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr>
                  {years.map((value, index) => (
                    <td key={index}>{millions(value * rublesPerMillion)}</td>
                  ))}
                </tr>
              </tbody>
            </table>
          ))}
        </section>
      )}

      {alternatives.length > 0 && (
        <section>
          {heading('Рассмотренные варианты')}
          <p className="offer-unit">Суммы в млн ₽{form.vat ? ' с НДС' : ''}</p>
          <table className="offer-table offer-alternatives">
            <thead>
              <tr>
                <th scope="col">Конфигурация</th>
                <th scope="col">Серверов</th>
                <th scope="col">CAPEX</th>
                <th scope="col">{tcoTitle}</th>
                <th scope="col">Разница TCO</th>
              </tr>
            </thead>
            <tbody>
              <tr className="offer-selected">
                <th scope="row">
                  {offerConfiguration(candidate)}
                  <small>предлагаемый</small>
                </th>
                <td>
                  {candidate.servers == null ? 'нет данных' : formatNumber(candidate.servers)}
                </td>
                <td>{millions(candidate.capexRub)}</td>
                <td>{millions(candidate.totalTcoRub)}</td>
                <td className="offer-muted">база</td>
              </tr>
              {alternatives.map(({ candidate: alternative, horizon }, index) => {
                const delta =
                  horizon === selected.horizon &&
                  alternative.totalTcoRub != null &&
                  candidate.totalTcoRub != null
                    ? ((alternative.totalTcoRub - candidate.totalTcoRub) * multiplier) /
                      rublesPerMillion
                    : null;
                return (
                  <tr key={index}>
                    <th scope="row">
                      {offerConfiguration(alternative)}
                      {horizon !== selected.horizon && <small>{offerTcoLabel(horizon)}</small>}
                    </th>
                    <td>
                      {alternative.servers == null
                        ? 'нет данных'
                        : formatNumber(alternative.servers)}
                    </td>
                    <td>{millions(alternative.capexRub)}</td>
                    <td>{millions(alternative.totalTcoRub)}</td>
                    <td>{formatDifference(delta, 2)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      )}

      {form.comment.trim() && (
        <section>
          {heading('Условия и комментарий')}
          <p className="whitespace-pre-line">{form.comment.trim()}</p>
        </section>
      )}

      {form.includeLink && shareUrl && (
        <div className="offer-link">
          <p>
            <span>Сравнение вариантов онлайн</span>
            <span className="offer-link-hint">
              Таблица, графики и выводы – откроется без входа. Отсканируйте код или перейдите по
              ссылке:
            </span>
            <a href={shareUrl}>{shareUrl}</a>
          </p>
          <OfferQr url={shareUrl} label="QR-код ссылки на сравнение" />
        </div>
      )}

      <footer className="offer-foot">
        <div className="offer-notes">
          <OfferSources variant={selectedReport} priceNote={priceNote} />
        </div>
        <div className="offer-sign">
          <p className="offer-sign-name">{username}</p>
          {department?.trim() && <p>{department.trim()}</p>}
          <p className="offer-sign-line">подпись</p>
        </div>
      </footer>
    </article>
  );
}

/** Задержка для КП: 103 мс, 13,7 мс, 4,25 мс – без хвоста нулей. */
function offerMs(value: number | null | undefined) {
  if (value == null) return 'нет данных';
  const digits = value >= 100 ? 0 : value >= 10 ? 1 : 2;
  return value.toLocaleString('ru-RU', { maximumFractionDigits: digits }) + ' мс';
}

/** «4 × NVIDIA A100 PCIe 40GB» и отдельной строкой платформа – без TP, он в характеристиках. */
function offerConfiguration(candidate: CandidateRow) {
  const gpu = [
    candidate.totalCards != null ? formatNumber(candidate.totalCards) + ' ×' : null,
    displayText(candidate.gpuName),
  ]
    .filter(Boolean)
    .join(' ');
  const platform = displayText(candidate.platformName);
  if (!gpu && !platform) return configurationLabel(candidate);
  return (
    <span className="offer-config">
      {gpu && <span className="offer-config-gpu">{gpu}</span>}
      {platform && <span className="offer-config-platform">{platform}</span>}
    </span>
  );
}

/** Появились замеры со стендов после расчёта – прогноз скорости в сравнении и КП можно уточнить. */
function NewTestsBanner({ comparison }: { comparison: CalculationComparison }) {
  const navigate = useNavigate();
  const [count, setCount] = useState(0);
  const [busy, setBusy] = useState(false);
  const ids = [...new Set([comparison.variantA.calculationId, comparison.variantB.calculationId])];

  useEffect(() => {
    const controller = new AbortController();
    Promise.all(
      ids.map((id) =>
        api.getCalculationNewTests(id, controller.signal).then(
          ({ count }) => count,
          () => 0
        )
      )
    ).then((counts) => {
      if (!controller.signal.aborted) setCount(counts.reduce((sum, value) => sum + value, 0));
    });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [comparison.id]);

  if (count === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm dark:border-sky-900 dark:bg-sky-950/40">
      <Icon icon="solar:stopwatch-linear" className="size-5 text-link" aria-hidden />
      <span className="min-w-0 flex-1">
        После расчёта появились новые тесты на стендах: {count}. Скорость в сравнении и КП можно
        уточнить.
      </span>
      <Button
        size="sm"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          try {
            const fresh = await api.refreshComparison(comparison.id);
            toast.success('Сравнение пересчитано с новыми тестами');
            navigate('/compare/' + fresh.id);
          } catch (cause) {
            toast.error(getApiError(cause).message || 'Не удалось обновить сравнение');
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? 'Считаем…' : 'Обновить сравнение'}
      </Button>
    </div>
  );
}

/** Выполнить действие один раз после показа: КП по ссылке из профиля открывается само. */
function RunOnce({ run }: { run: () => void }) {
  useEffect(() => {
    run();
    // Действие нужно ровно один раз, при появлении
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return null;
}

function SavedComparison({ id, aKey, bKey, token, isDemo = false }: ComparisonSource & { isDemo?: boolean }) {
  const readOnly = token != null;
  const [state, setState] = useState<ComparisonData | { error: string; notFound?: boolean } | null>(
    null
  );
  const [shareBusy, setShareBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);
  const [exporting, setExporting] = useState(false);
  const [offerOpen, setOfferOpen] = useState(false);
  // ?offer=1 – пришли из профиля за КП: открыть его сразу, как загрузится сравнение
  const [searchParams, setSearchParams] = useSearchParams();
  const [autoOffer, setAutoOffer] = useState(() => searchParams.get('offer') === '1');
  const [report, setReport] = useState<ComparisonOfferReport | { error: string } | null>(null);
  const reportRequest = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => reportRequest.current?.abort();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const pending =
      token != null
        ? loadPublicComparison(token, signal)
        : aKey != null && bKey != null
          ? loadLegacyComparison(id, aKey, bKey, signal)
          : loadSavedComparison(id, signal);
    pending.then(
      (data) => {
        if (!signal.aborted) setState(data);
      },
      (cause: unknown) => {
        if (!signal.aborted) {
          const error = getApiError(cause);
          setState({
            error: error.message || 'Не удалось загрузить сравнение.',
            notFound: error.status === 404,
          });
        }
      }
    );
    return () => controller.abort();
  }, [id, aKey, bKey, token]);

  if (readOnly && state && 'error' in state && state.notFound) {
    return <BrokenLink />;
  }

  if (!state || 'error' in state) {
    return (
      <>
        <ComparisonHeader />
        {state ? (
          <p role="alert" className="text-destructive">
            {state.error}
          </p>
        ) : (
          <p role="status">Загружаем сравнение…</p>
        )}
      </>
    );
  }

  const { a, b, comparison } = state;
  const horizon = a.horizon === b.horizon ? a.horizon : null;
  const tcoLabel = offerTcoLabel(horizon);
  const period = tcoLabel.slice('TCO'.length).trim();
  const hasMissingMetrics = metrics.some(
    (metric) => metric.read(a.candidate) == null || metric.read(b.candidate) == null
  );

  /** Включает доступ по ссылке (если ещё нет) и возвращает сравнение с токеном. */
  async function enableShare() {
    if (!comparison) return null;
    if (comparison.shareToken) return comparison;
    const shared = await api.shareComparison(comparison.id);
    setState((current) =>
      current && !('error' in current) ? { ...current, comparison: shared } : current
    );
    return shared;
  }

  // Для КП: ссылка нужна, пока стоит галочка; занятость не даёт отправить запрос дважды
  function ensureShared() {
    if (shareBusy || !comparison || comparison.shareToken) return;
    setShareBusy(true);
    enableShare()
      .catch((cause: unknown) =>
        toast.error(getApiError(cause).message || 'Не удалось включить доступ по ссылке.')
      )
      .finally(() => setShareBusy(false));
  }

  async function unshareComparison() {
    if (!comparison || shareBusy) return;
    setShareBusy(true);
    try {
      await api.unshareComparison(comparison.id);
      setState((current) =>
        current && !('error' in current)
          ? { ...current, comparison: { ...comparison, shareToken: null } }
          : current
      );
      setCopied(false);
      toast.success('Доступ по ссылке закрыт');
    } catch (cause) {
      toast.error(getApiError(cause).message || 'Не удалось закрыть доступ.');
    } finally {
      setShareBusy(false);
    }
  }

  async function shareComparison() {
    if (!comparison || shareBusy) return;
    setShareBusy(true);
    try {
      const shared = await enableShare();
      if (!shared) return;
      if (shared.shareToken) {
        const url = sharedComparisonUrl(shared.shareToken);
        try {
          await navigator.clipboard.writeText(url);
          setCopied(true);
        } catch {
          toast.error('Не удалось скопировать. Ссылка: ' + url);
        }
      }
    } catch (cause) {
      toast.error(getApiError(cause).message || 'Не удалось включить доступ по ссылке.');
    } finally {
      setShareBusy(false);
    }
  }

  async function exportComparison() {
    if (!comparison) {
      downloadCalculationCsv(
        'comparison-' + id + '.csv',
        comparisonRecords(a.candidate, b.candidate, tcoLabel),
        {
          createdAt: a.response.createdAt,
          settingsVersionNumber: a.response.settingsVersionNumber ?? a.settings?.versionNumber,
        }
      );
      return;
    }
    if (exporting) return;

    setExporting(true);
    try {
      const file = await api.exportComparisonCsv(comparison.id);
      downloadBlob('comparison-' + comparison.id + '.csv', file);
    } catch (cause) {
      toast.error(getApiError(cause).message || 'Не удалось скачать CSV сравнения.');
    } finally {
      setExporting(false);
    }
  }

  async function prepareOffer() {
    if (reportRequest.current) return;

    const controller = new AbortController();
    const { signal } = controller;
    reportRequest.current = controller;
    setReport(null);
    try {
      const firstId = comparison?.variantA.calculationId ?? id ?? '';
      const secondId = comparison?.variantB.calculationId ?? id ?? '';
      const first = loadCalculationArchive(firstId, signal);
      const second = firstId === secondId ? first : loadCalculationArchive(secondId, signal);
      const [firstArchive, secondArchive] = await Promise.all([first, second]);
      if (signal.aborted) return;

      setReport({
        a: makeReportVariant(a, firstId, firstArchive),
        b: makeReportVariant(b, secondId, secondArchive),
      });
    } catch (cause) {
      if (!signal.aborted) {
        setReport({ error: getApiError(cause).message || 'Не удалось подготовить предложение.' });
      }
      controller.abort();
    } finally {
      if (reportRequest.current === controller) reportRequest.current = null;
    }
  }

  function openOffer() {
    setOfferOpen(true);
    if (!report || 'error' in report) void prepareOffer();
  }

  function closeOffer() {
    const pending = reportRequest.current;
    reportRequest.current = null;
    pending?.abort();
    setOfferOpen(false);
  }

  const offerReport = report && !('error' in report) ? report : null;

  return (
    <>
      <ComparisonHeader
        readOnly={readOnly}
        favorite={
          comparison && !readOnly ? { id: Number(comparison.id), name: comparison.name } : undefined
        }
        share={
          comparison && !readOnly && !isDemo
            ? {
                busy: shareBusy,
                copied,
                shared: Boolean(comparison.shareToken),
                onShare: () => void shareComparison(),
                onUnshare: () => void unshareComparison(),
              }
            : undefined
        }
        variants={{
          a: a.candidate,
          b: b.candidate,
          exporting,
          exportCsv: exportComparison,
          openOffer,
        }}
      />
      {!readOnly && comparison && <NewTestsBanner comparison={comparison} />}
      {readOnly && comparison && (
        <p className="-mt-2 text-sm text-muted-foreground">
          Только просмотр · сохранено {new Date(comparison.createdAt).toLocaleDateString('ru-RU')} ·{' '}
          {comparison.author}. Цены и характеристики – на дату расчёта.
        </p>
      )}
      <ComparisonSummary a={a} b={b} period={period} />
      <div className="grid min-w-0 gap-5 @min-[1020px]:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]">
        <section className="min-w-0 rounded-2xl border border-border p-4 sm:p-5">
          <h2 className="mb-4 text-base font-semibold sm:text-lg">Сводная таблица показателей</h2>
          <ComparisonTable a={a.candidate} b={b.candidate} tcoLabel={tcoLabel} />
          {hasMissingMetrics && (
            <p className="mt-3 text-sm text-muted-foreground">
              Часть показателей отсутствует в сохранённом расчёте.
            </p>
          )}
        </section>
        <ComparisonCharts a={a} b={b} period={period} />
      </div>
      {autoOffer && (
        <RunOnce
          run={() => {
            setAutoOffer(false);
            setSearchParams({}, { replace: true });
            openOffer();
          }}
        />
      )}
      {offerOpen && (
        <ComparisonOfferDialog
          variants={{ A: offerOption(a.candidate), B: offerOption(b.candidate) }}
          ready={Boolean(offerReport)}
          error={report && 'error' in report ? report.error : undefined}
          onClose={closeOffer}
          onRetry={prepareOffer}
          hasShareLink={Boolean(comparison?.shareToken)}
          onIncludeLink={comparison && !readOnly && !isDemo ? ensureShared : undefined}
          renderDocument={(form) =>
            offerReport && (
              <OfferDocument
                data={state}
                report={offerReport}
                form={form}
                shareUrl={
                  comparison?.shareToken ? sharedComparisonUrl(comparison.shareToken) : null
                }
              />
            )
          }
        />
      )}
    </>
  );
}

function BrokenLink() {
  return (
    <div className="mx-auto mt-8 flex max-w-md flex-col items-center gap-2 rounded-2xl border border-border bg-background p-10 text-center">
      <Link2Off aria-hidden="true" className="size-8 text-muted-foreground" />
      <p className="font-semibold">Ссылка не работает</p>
      <p className="text-sm text-muted-foreground">
        Автор закрыл доступ к сравнению или ссылка скопирована не полностью. Попросите прислать её
        ещё раз.
      </p>
    </div>
  );
}

/** Сравнение по публичной ссылке: без входа и без меню, только просмотр. */
export function SharedComparePage() {
  const { token } = useParams();
  return (
    <div className="min-h-screen bg-muted/40">
      <header className="border-b border-border bg-background">
        <div className="mx-auto flex max-w-[1680px] items-center justify-between gap-3 px-4 py-3 md:px-6">
          <ConfiguratorBrand />
          <a href="/login" className="text-sm font-medium text-link hover:underline">
            Войти
          </a>
        </div>
      </header>
      <section className="@container mx-auto grid w-full min-w-0 max-w-[1680px] gap-5 p-4 md:p-6">
        {token ? <SavedComparison key={token} token={token} /> : <BrokenLink />}
      </section>
    </div>
  );
}

export default function ComparePage() {
  const { role } = useOutletContext<AuthUser>();
  const { calculationId, comparisonId } = useParams();
  const [params] = useSearchParams();
  const aKey = params.get('a');
  const bKey = params.get('b');
  const validId = /^[1-9]\d*$/;
  let source: ComparisonSource | null = null;
  if (comparisonId && validId.test(comparisonId)) {
    source = { id: comparisonId };
  } else if (calculationId && validId.test(calculationId) && aKey && bKey && aKey !== bKey) {
    source = { id: calculationId, aKey, bKey };
  }

  return (
    <section className="@container mx-auto grid w-full min-w-0 max-w-[1680px] gap-5 p-4 md:p-6">
      {source ? (
        <SavedComparison key={JSON.stringify(source)} {...source} isDemo={role === 'DEMO'} />
      ) : (
        <>
          <ComparisonHeader />
          <p role="alert">
            {comparisonId
              ? 'Некорректный номер сравнения.'
              : 'В ссылке укажите расчёт и двух разных кандидатов.'}
          </p>
        </>
      )}
    </section>
  );
}
