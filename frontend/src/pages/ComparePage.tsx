import { useEffect, useId, useRef, useState } from 'react';
import { createPortal, flushSync } from 'react-dom';
import { useParams, useSearchParams } from 'react-router';
import { CheckCircle2, Copy, Download, Printer } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { api, getApiError } from '@/api';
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
import ComparisonReportDetails, {
  type ReportVariant,
} from '@/components/result/ComparisonReportDetails';
import {
  loadCalculationArchive,
  type CalculationArchive,
} from '@/components/result/calculation-archive';
import { LineChart, StackedBarChart } from '@/mockup/components/Charts';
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
  { label: 'Throughput, ток/с', read: (row) => row.performance?.throughput, better: 'higher' },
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
  return [candidate.platformName, candidate.tp != null ? 'TP ' + candidate.tp : null]
    .filter(Boolean)
    .join(' · ');
}

function metricLabel(metric: Metric, tcoLabel: string) {
  return metric.label === 'TCO' ? tcoLabel : metric.label;
}

function variantLabel(letter: 'A' | 'B', candidate: CandidateRow) {
  return [letter, candidate.gpuName, candidatePlatform(candidate)].filter(Boolean).join(' · ');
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
                <span className="block font-normal text-foreground">{candidate.gpuName}</span>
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
          Вариант <strong>{winner === a ? 'A' : 'B'}</strong> ({winner.candidate.gpuName}) выгоднее
          на <strong>{savingsLabel}</strong>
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
    name: variant.label + ': ' + variant.candidate.gpuName,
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

  const split = variants.map(({ label, name, candidate }) => ({
    label,
    name,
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
            digits={1}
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
        {hasPositiveCosts ? (
          <StackedBarChart
            title={costsTitle}
            labelWidth={208}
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
  signal: AbortSignal
): Promise<LoadedCalculation> {
  const response = await api.getCalculation(id, signal);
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
    modelName: snapshot.modelName,
    gpuName: snapshot.gpuName ?? row.gpuName,
    platformName: snapshot.platformName,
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
  const first = loadCalculation(variantA.calculationId, signal);
  const second =
    variantA.calculationId === variantB.calculationId
      ? first
      : loadCalculation(variantB.calculationId, signal);
  const [a, b] = await Promise.all([first, second]);

  return {
    a: loadSavedVariant(a, variantA),
    b: loadSavedVariant(b, variantB),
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
  { id: string; aKey?: never; bKey?: never } | { id: string; aKey: string; bKey: string };

function ComparisonHeader({
  variants,
}: {
  variants?: {
    a: CandidateRow;
    b: CandidateRow;
    exporting: boolean;
    exportCsv: () => void;
    preparingReport: boolean;
    printReport: () => void;
  };
}) {
  return (
    <header className="grid min-w-0 items-center gap-x-4 gap-y-2 @min-[720px]:grid-cols-[minmax(0,1fr)_auto]">
      <h1 className="flex min-h-8 items-center text-xl font-bold">Сравнение конфигураций</h1>
      {variants && (
        <>
          <p className="text-sm font-semibold text-muted-foreground @min-[720px]:col-span-2">
            {configurationLabel(variants.a)} vs {configurationLabel(variants.b)}
          </p>
          <div className="flex flex-wrap gap-2 @min-[720px]:col-start-2 @min-[720px]:row-start-1">
            <Button type="button" variant="outline" onClick={copyComparisonLink}>
              <Copy aria-hidden="true" /> Скопировать ссылку
            </Button>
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
              disabled={variants.preparingReport}
              onClick={variants.printReport}
            >
              <Printer aria-hidden="true" />{' '}
              {variants.preparingReport ? 'Готовим отчёт…' : 'КП в PDF'}
            </Button>
          </div>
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
    settingsVersion: variant.response.settingsVersionNumber ?? variant.settings?.versionNumber,
    settingsVersionId: variant.response.settingsVersionId,
  };
}

function SavedComparison({ id, aKey, bKey }: ComparisonSource) {
  const [state, setState] = useState<ComparisonData | { error: string } | null>(null);
  const [exporting, setExporting] = useState(false);
  const [preparingReport, setPreparingReport] = useState(false);
  const [report, setReport] = useState<{ a: ReportVariant; b: ReportVariant } | null>(null);
  const reportRequest = useRef<AbortController | null>(null);

  useEffect(() => {
    const clearReport = () => setReport(null);
    window.addEventListener('afterprint', clearReport);
    return () => {
      window.removeEventListener('afterprint', clearReport);
      const pending = reportRequest.current;
      reportRequest.current = null;
      pending?.abort();
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const pending =
      aKey != null && bKey != null
        ? loadLegacyComparison(id, aKey, bKey, signal)
        : loadSavedComparison(id, signal);
    pending.then(
      (data) => {
        if (!signal.aborted) setState(data);
      },
      (cause: unknown) => {
        if (!signal.aborted) {
          setState({ error: getApiError(cause).message || 'Не удалось загрузить сравнение.' });
        }
      }
    );
    return () => controller.abort();
  }, [id, aKey, bKey]);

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
  const tcoLabel =
    candidateColumns(horizon).find((column) => column.field === 'totalTcoRub')?.label ?? 'TCO';
  const period = tcoLabel.slice('TCO'.length).trim();
  const hasMissingMetrics = metrics.some(
    (metric) => metric.read(a.candidate) == null || metric.read(b.candidate) == null
  );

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

  async function printReport() {
    if (reportRequest.current) return;

    const controller = new AbortController();
    const { signal } = controller;
    reportRequest.current = controller;
    setPreparingReport(true);
    try {
      const firstId = comparison?.variantA.calculationId ?? id;
      const secondId = comparison?.variantB.calculationId ?? id;
      const first = loadCalculationArchive(firstId, signal);
      const second = firstId === secondId ? first : loadCalculationArchive(secondId, signal);
      const [firstArchive, secondArchive] = await Promise.all([first, second]);
      if (signal.aborted) return;

      flushSync(() =>
        setReport({
          a: makeReportVariant(a, firstId, firstArchive),
          b: makeReportVariant(b, secondId, secondArchive),
        })
      );
      window.print();
    } catch (cause) {
      if (!signal.aborted) {
        setReport(null);
        toast.error(getApiError(cause).message || 'Не удалось подготовить отчёт.');
      }
      controller.abort();
    } finally {
      if (reportRequest.current === controller) {
        reportRequest.current = null;
        setPreparingReport(false);
      }
    }
  }

  return (
    <>
      <ComparisonHeader
        variants={{
          a: a.candidate,
          b: b.candidate,
          exporting,
          exportCsv: exportComparison,
          preparingReport,
          printReport,
        }}
      />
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
      {report &&
        createPortal(
          <article className="comparison-report">
            <h1>
              {comparison ? 'Сравнение конфигураций № ' + comparison.id : 'Сравнение конфигураций'}
            </h1>
            <p>
              <a href={window.location.href}>{window.location.href}</a>
            </p>
            <section className="comparison-report-metrics">
              <h2>Сводная таблица показателей</h2>
              <ComparisonTable a={a.candidate} b={b.candidate} tcoLabel={tcoLabel} />
            </section>
            <section className="comparison-report-charts">
              <ComparisonCharts a={a} b={b} period={period} />
            </section>
            <ComparisonReportDetails a={report.a} b={report.b} />
          </article>,
          document.body
        )}
    </>
  );
}

export default function ComparePage() {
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
        <SavedComparison key={JSON.stringify(source)} {...source} />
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
