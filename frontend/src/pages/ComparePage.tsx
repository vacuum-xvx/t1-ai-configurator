import { useEffect, useState } from 'react';
import { useParams, useSearchParams } from 'react-router';
import { Copy, Download } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { api, getApiError } from '@/api';
import type { CalculationResponse } from '@/api-types';
import {
  candidateColumns,
  downloadCalculationCsv,
  formatMoney,
  formatNumber,
  resultRows,
  type CandidateRow,
} from '@/components/result/result-data';
import demoCalculation from '@/mocks/calculationResult';
import { LineChart, StackedBarChart } from '@/mockup/components/Charts';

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
  { label: 'TTFT p99, мс', read: (row) => row.ttftMs, better: 'lower' },
  { label: 'TPOT p99, мс', read: (row) => row.tpotMs, better: 'lower' },
  { label: 'Достигаемый RPS', read: (row) => row.achievedRps, better: 'higher', digits: 1 },
  { label: 'Карт', read: (row) => row.totalCards, better: 'lower' },
  { label: 'Серверов', read: (row) => row.servers, better: 'lower' },
  { label: 'Стоек', read: (row) => row.racks, better: 'lower' },
  { label: 'Мощность, кВт', read: (row) => row.totalPowerKw, better: 'lower', digits: 1 },
  { label: 'CAPEX', read: (row) => row.capexRub, better: 'lower', money: true },
  { label: 'TCO', read: (row) => row.totalTcoRub, better: 'lower', money: true },
];

function formatMetric(metric: Metric, value: number | null | undefined) {
  if (value == null) return 'нет данных';
  return metric.money ? formatMoney(value) : formatNumber(value, metric.digits);
}

function differenceValues(a: number | null | undefined, b: number | null | undefined) {
  if (a == null || b == null) return { delta: null, percent: null };

  const delta = b - a;
  return { delta, percent: a === 0 ? null : (delta / Math.abs(a)) * 100 };
}

function difference(metric: Metric, a: number | null | undefined, b: number | null | undefined) {
  const { delta, percent } = differenceValues(a, b);
  if (delta == null) return 'нет данных';

  const sign = delta > 0 ? '+' : '';
  const amount = sign + formatMetric(metric, delta);
  return percent == null
    ? amount + ' (нет данных для %)'
    : amount + ' (' + sign + formatNumber(percent, 1) + ' %)';
}

function candidatePlatform(candidate: CandidateRow) {
  return [candidate.platformName, candidate.tp != null ? 'TP ' + candidate.tp : null]
    .filter(Boolean)
    .join(' · ');
}

function metricLabel(metric: Metric, tcoLabel: string) {
  return metric.label === 'TCO' ? tcoLabel : metric.label;
}

function comparisonRecords(a: CandidateRow, b: CandidateRow, tcoLabel: string) {
  const candidates = [a, b].map((candidate, index) =>
    [index === 0 ? 'A' : 'B', candidate.gpuName, candidatePlatform(candidate)]
      .filter(Boolean)
      .join(' · ')
  );
  return [
    ['Показатель', ...candidates, 'Разница B − A', 'Разница B − A, %'],
    ...metrics.map((metric) => {
      const left = metric.read(a);
      const right = metric.read(b);
      const { delta, percent } = differenceValues(left, right);
      return [
        metricLabel(metric, tcoLabel) + (metric.money ? ', ₽' : ''),
        left ?? 'нет данных',
        right ?? 'нет данных',
        delta == null
          ? 'нет данных'
          : Number(delta.toFixed(metric.money ? 2 : (metric.digits ?? 0))),
        percent == null ? 'нет данных' : Number(percent.toFixed(1)),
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
  const betterClassName =
    'bg-green-100 font-semibold text-green-950 dark:bg-green-950 dark:text-green-100';

  return (
    <div className="overflow-x-auto rounded-xl border border-border">
      <table aria-label="Показатели сравнения" className="w-full text-sm">
        <thead className="bg-muted/60 text-left">
          <tr>
            <th scope="col" className="px-4 py-3">
              Показатель
            </th>
            {[a, b].map((candidate, index) => (
              <th scope="col" key={candidate.key} className="px-4 py-3">
                {index === 0 ? 'A' : 'B'} · {candidate.gpuName}
                <span className="block text-xs font-normal text-muted-foreground">
                  {candidatePlatform(candidate)}
                </span>
              </th>
            ))}
            <th scope="col" className="px-4 py-3">
              Разница B − A
            </th>
          </tr>
        </thead>
        <tbody>
          {metrics.map((metric) => {
            const left = metric.read(a);
            const right = metric.read(b);
            const winner =
              left == null || right == null || left === right
                ? null
                : left < right === (metric.better === 'lower')
                  ? 'a'
                  : 'b';

            return (
              <tr key={metric.label} className="border-t border-border">
                <th scope="row" className="px-4 py-2.5 text-left font-medium">
                  {metricLabel(metric, tcoLabel)}
                </th>
                <td
                  className={'px-4 py-2.5 tabular-nums ' + (winner === 'a' ? betterClassName : '')}
                >
                  {winner === 'a' && <span className="sr-only">Лучшее значение. </span>}
                  {formatMetric(metric, left)}
                </td>
                <td
                  className={'px-4 py-2.5 tabular-nums ' + (winner === 'b' ? betterClassName : '')}
                >
                  {winner === 'b' && <span className="sr-only">Лучшее значение. </span>}
                  {formatMetric(metric, right)}
                </td>
                <td className="px-4 py-2.5 tabular-nums">{difference(metric, left, right)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

const rublesPerMillion = 1_000_000;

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

function ComparisonCharts({
  a,
  b,
  horizon,
}: {
  a: CandidateRow;
  b: CandidateRow;
  horizon?: number | null;
}) {
  const variants = [
    { name: 'A', candidate: a, color: 'var(--chart-1)' },
    { name: 'B', candidate: b, color: 'var(--foreground)' },
  ];
  const annualCosts = variants.map(({ name, candidate, color }) => ({
    name,
    color,
    values: cumulativeCosts(candidate, horizon),
  }));
  const series = annualCosts.flatMap(({ name, color, values }) =>
    values ? [{ name, color, values }] : []
  );
  const yearCount = Math.max(0, ...series.map(({ values }) => values.length - 1));
  const labels = [
    'Начало',
    ...Array.from({ length: yearCount }, (_, index) => index + 1 + '-й год'),
  ];

  const split = variants.map(({ name, candidate }) => ({ name, values: costBreakdown(candidate) }));
  const bars = split.flatMap(({ name, values }) => (values ? [{ name, values }] : []));
  const hasPositiveCosts = bars.some(({ values }) => values.some((value) => value > 0));

  return (
    <div className="grid min-w-0 gap-4 xl:grid-cols-2">
      <section className="min-w-0 rounded-xl border border-border p-4">
        <h2 className="mb-2 font-semibold">TCO накопительно по годам, млн ₽</h2>
        {series.length ? (
          <LineChart
            title="TCO накопительно по годам, млн ₽"
            labels={labels}
            series={series}
            yMin={0}
            tickEvery={Math.max(1, Math.ceil(yearCount / 8))}
            digits={1}
            showValues={yearCount <= 6}
          />
        ) : (
          <p className="text-sm text-muted-foreground">нет данных</p>
        )}
        {series.length === 1 && (
          <p className="mt-2 text-sm text-muted-foreground">
            {annualCosts.find(({ values }) => values == null)?.name} · нет данных
          </p>
        )}
      </section>
      <section className="min-w-0 rounded-xl border border-border p-4">
        <h2 className="mb-2 font-semibold">CAPEX и эксплуатация, млн ₽</h2>
        {hasPositiveCosts ? (
          <StackedBarChart
            title="CAPEX и эксплуатация, млн ₽"
            rows={bars}
            parts={[
              { name: 'CAPEX', color: 'var(--primary)' },
              { name: 'Эксплуатация', color: 'var(--brand-sky)' },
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
            {split.find(({ values }) => values == null)?.name} · нет данных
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

type LoadState = { response: CalculationResponse } | { error: string } | null;

function SavedComparison({
  calculationId,
  aKey,
  bKey,
}: {
  calculationId: string;
  aKey: string;
  bKey: string;
}) {
  const demo = calculationId === 'demo';
  const [state, setState] = useState<LoadState>(demo ? { response: demoCalculation.result } : null);

  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    if (demo) return;

    const controller = new AbortController();
    const { signal } = controller;
    api.getCalculation(calculationId, signal).then(
      (response) => {
        if (signal.aborted) return;
        setState(response ? { response } : { error: 'Сохранённый расчёт не найден.' });
      },
      (cause: unknown) => {
        if (!signal.aborted) {
          setState({ error: getApiError(cause).message || 'Не удалось загрузить расчёт.' });
        }
      }
    );
    return () => controller.abort();
  }, [calculationId, demo]);

  if (!state) return <p role="status">Загружаем сохранённый расчёт…</p>;
  if ('error' in state)
    return (
      <p role="alert" className="text-destructive">
        {state.error}
      </p>
    );

  const { response } = state;
  const candidates = resultRows(response);
  const a = candidates.find(({ key }) => String(key) === aKey);
  const b = candidates.find(({ key }) => String(key) === bKey);
  if (!a || !b) return <p role="alert">Кандидаты из ссылки не найдены в сохранённом расчёте.</p>;

  const horizon =
    response.result?.cost?.horizonYears ?? a.cost?.horizonYears ?? b.cost?.horizonYears;
  const tcoLabel =
    candidateColumns(horizon).find((column) => column.field === 'totalTcoRub')?.label ?? 'TCO';

  async function exportComparison(a: CandidateRow, b: CandidateRow) {
    setExporting(true);
    try {
      let settingsVersionNumber = response.settingsVersionNumber;
      if (settingsVersionNumber == null && response.settingsVersionId != null) {
        const version = await api.getSettingsVersion(response.settingsVersionId).catch(() => null);
        settingsVersionNumber = version?.versionNumber;
      }
      downloadCalculationCsv(
        'comparison-' + calculationId + '.csv',
        comparisonRecords(a, b, tcoLabel),
        { createdAt: response.createdAt, settingsVersionNumber }
      );
    } catch {
      toast.error('Не удалось выгрузить сравнение.');
    } finally {
      setExporting(false);
    }
  }

  return (
    <>
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="outline" onClick={copyComparisonLink}>
          <Copy aria-hidden="true" /> Скопировать ссылку
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={exporting}
          onClick={() => exportComparison(a, b)}
        >
          <Download aria-hidden="true" /> {exporting ? 'Готовим CSV…' : 'Экспорт CSV'}
        </Button>
      </div>
      <ComparisonTable a={a} b={b} tcoLabel={tcoLabel} />
      <ComparisonCharts a={a} b={b} horizon={horizon} />
    </>
  );
}

export default function ComparePage() {
  const { calculationId } = useParams();
  const [params] = useSearchParams();
  const aKey = params.get('a');
  const bKey = params.get('b');
  const validCalculation =
    calculationId && (calculationId === 'demo' || /^[1-9]\d*$/.test(calculationId));

  return (
    <section className="mx-auto grid w-full min-w-0 max-w-[1440px] gap-4 p-4 md:p-6">
      <h1 className="text-xl font-bold">Сравнение конфигураций</h1>
      {validCalculation && aKey && bKey && aKey !== bKey ? (
        <SavedComparison
          key={calculationId}
          calculationId={calculationId}
          aKey={aKey}
          bKey={bKey}
        />
      ) : (
        <p role="alert">В ссылке укажите расчёт и двух разных кандидатов.</p>
      )}
    </section>
  );
}
