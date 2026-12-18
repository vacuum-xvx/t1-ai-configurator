// Публичные ссылки (ТЗ 4.3): результат расчёта и карточка бенчмарка без входа, только просмотр.
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useParams } from 'react-router';
import { api, getApiError } from '@/api';
import type { BenchmarkTest, CalculationCandidate, CalculationResponse } from '@/api-types';
import ConfiguratorBrand from '@/components/ui/ConfiguratorBrand';
import { TestLatencies, TestPassport } from '@/components/tests/TestDetailsDialog';
import { cn } from '@/lib/utils';
import { Input } from '@/components/ui/input';
import PaginationBar from '@/components/ui/pagination-bar';

const num = (value?: number | null, digits = 1) =>
  value == null ? '–' : value.toLocaleString('ru-RU', { maximumFractionDigits: digits });
const rub = (value?: number | null) =>
  value == null ? '–' : Math.round(value).toLocaleString('ru-RU') + ' ₽';

function Shell({ children, wide = false }: { children: ReactNode; wide?: boolean }) {
  const width = wide ? 'max-w-[1680px]' : 'max-w-[1200px]';
  return (
    <div className="min-h-screen bg-muted/40">
      <header className="border-b border-border bg-background">
        <div
          className={cn('mx-auto flex items-center justify-between gap-3 px-4 py-3 md:px-6', width)}
        >
          <ConfiguratorBrand />
          <a href="/login" className="text-sm font-medium text-link hover:underline">
            Войти
          </a>
        </div>
      </header>
      <main className={cn('mx-auto grid w-full grid-cols-1 gap-5 p-4 md:p-6', width)}>
        {children}
      </main>
    </div>
  );
}

/** Загрузка по токену: null – грузится, error – ссылка закрыта или неверная. */
function usePublic<T>(
  token: string | undefined,
  load: (token: string, signal: AbortSignal) => Promise<T>
) {
  const [state, setState] = useState<{ data?: T; error?: string } | null>(null);
  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();
    load(token, controller.signal).then(
      (data) => !controller.signal.aborted && setState({ data }),
      (cause: unknown) =>
        !controller.signal.aborted &&
        setState({ error: getApiError(cause).message || 'Ссылка не работает' })
    );
    return () => controller.abort();
  }, [token, load]);
  return token ? state : { error: 'Ссылка неполная' };
}

function Status({ state }: { state: { error?: string } | null }) {
  return (
    <section className="rounded-2xl border bg-background p-6">
      {state?.error ? (
        <>
          <h1 className="text-xl font-bold">Ссылка не работает</h1>
          <p role="alert" className="mt-2 text-muted-foreground">
            {state.error}. Попросите автора прислать новую.
          </p>
        </>
      ) : (
        <p role="status">Загружаем…</p>
      )}
    </section>
  );
}

function Metric({ label, value, tone }: { label: string; value: ReactNode; tone?: string }) {
  return (
    <div className="rounded-xl border bg-background p-4">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className={cn('mt-1 text-xl font-semibold whitespace-nowrap tabular-nums', tone)}>
        {value}
      </dd>
    </div>
  );
}

const loadCalculation = (token: string, signal: AbortSignal) =>
  api.getPublicCalculation(token, signal);
const loadTest = (token: string, signal: AbortSignal) => api.getPublicTest(token, signal);

const VARIANTS_PAGE = 10;
const columns: {
  title: string;
  numeric?: boolean;
  value: (row: CalculationCandidate) => ReactNode;
}[] = [
  { title: 'Карт', numeric: true, value: (row) => num(row.totalCards, 0) },
  { title: 'Серверов', numeric: true, value: (row) => num(row.servers, 0) },
  { title: 'TTFT, мс', numeric: true, value: (row) => num(row.ttftMs ?? row.ttftP99Ms, 0) },
  { title: 'Запр/с', numeric: true, value: (row) => num(row.achievedRps) },
  { title: 'CAPEX', numeric: true, value: (row) => rub(row.capexRub) },
  { title: 'TCO', numeric: true, value: (row) => rub(row.totalTcoRub) },
];

/** Все подходящие варианты: группировка по GPU с выбором платформы + поиск, по 10 на странице. */
function Variants({ rows, best }: { rows: CalculationCandidate[]; best?: CalculationCandidate }) {
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [groupByGpu, setGroupByGpu] = useState(true);
  const [selectedPlatform, setSelectedPlatform] = useState<Record<string, string>>({});
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const found = rows.filter((row) => {
    const text = (row.gpuName + ' ' + (row.platformName ?? '')).toLowerCase();
    return words.every((word) => text.includes(word));
  });
  const gpuGroups = (() => {
    const byGpu = new Map<string, CalculationCandidate[]>();
    for (const row of found) {
      const k = row.gpuId != null ? String(row.gpuId) : row.gpuName;
      const list = byGpu.get(k);
      if (list) list.push(row);
      else byGpu.set(k, [row]);
    }
    return [...byGpu.entries()].map(([gpuKey, variants]) => {
      const choice = selectedPlatform[gpuKey];
      const active =
        variants.find((v) => String(v.platformId ?? v.platformName ?? '') === choice) ??
        variants[0];
      return { gpuKey, variants, active };
    });
  })();
  const isGrouped = groupByGpu && rows.length > 1;
  const shown = isGrouped
    ? gpuGroups.slice((page - 1) * VARIANTS_PAGE, page * VARIANTS_PAGE).map((g) => ({
        row: g.active,
        gpuKey: g.gpuKey,
        variants: g.variants,
      }))
    : found
        .slice((page - 1) * VARIANTS_PAGE, page * VARIANTS_PAGE)
        .map((row) => ({ row, gpuKey: '', variants: [row] }));
  // selected приходит отдельным объектом – сравниваем по сути, а не по ссылке
  const isBest = (row: CalculationCandidate) =>
    best != null &&
    row.gpuId === best.gpuId &&
    row.platformId === best.platformId &&
    row.tp === best.tp &&
    row.totalCards === best.totalCards;
  return (
    <section className="grid gap-3 rounded-2xl border bg-background p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-semibold">
          Все подходящие варианты{' '}
          <span className="font-normal text-muted-foreground">
            · {isGrouped ? `${gpuGroups.length} GPU (${found.length} сборок)` : rows.length},
            дешевле – выше
          </span>
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg bg-muted p-0.5 text-xs">
            <button
              type="button"
              onClick={() => {
                setGroupByGpu(true);
                setPage(1);
              }}
              className={cn(
                'rounded-md px-2.5 py-1 font-medium transition-colors',
                groupByGpu ? 'bg-background text-foreground shadow-xs' : 'text-muted-foreground'
              )}
            >
              По GPU
            </button>
            <button
              type="button"
              onClick={() => {
                setGroupByGpu(false);
                setPage(1);
              }}
              className={cn(
                'rounded-md px-2.5 py-1 font-medium transition-colors',
                !groupByGpu ? 'bg-background text-foreground shadow-xs' : 'text-muted-foreground'
              )}
            >
              Все
            </button>
          </div>
          <Input
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setPage(1);
            }}
            placeholder="GPU или сервер"
            aria-label="Поиск по вариантам"
            className="h-9 w-full sm:w-60"
          />
        </div>
      </div>
      <div className="min-w-0 overflow-x-auto">
        <table className="w-full min-w-[960px] table-fixed text-sm [&_tr>*:first-child]:pl-5 [&_tr>*:last-child]:pr-5">
          <colgroup>
            <col className="w-[18%]" />
            <col className="w-[28%]" />
            <col className="w-[7%]" />
            <col className="w-[8%]" />
            <col className="w-[8%]" />
            <col className="w-[7%]" />
            <col className="w-[12%]" />
            <col className="w-[12%]" />
          </colgroup>
          <thead className="border-b text-muted-foreground">
            <tr>
              <th scope="col" className="py-2 pr-3 text-left font-medium">
                GPU
              </th>
              <th scope="col" className="py-2 pr-3 text-left font-medium">
                Сервер
              </th>
              {columns.map(({ title }) => (
                <th
                  key={title}
                  scope="col"
                  className="py-2 pl-3 text-right font-medium whitespace-nowrap"
                >
                  {title}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y">
            {shown.map(({ row, gpuKey, variants }, index) => (
              <tr
                key={(page - 1) * VARIANTS_PAGE + index}
                className={isBest(row) ? 'bg-emerald-50/60' : undefined}
              >
                <td className="py-2.5 pr-3 align-top font-medium wrap-anywhere">
                  {row.gpuName}
                  {isBest(row) && (
                    <span className="mt-0.5 block text-xs font-normal text-emerald-700">
                      рекомендован
                    </span>
                  )}
                </td>
                <td
                  className="py-2.5 pr-3 align-top wrap-anywhere"
                  title={row.platformName ?? undefined}
                >
                  {isGrouped && variants.length > 1 ? (
                    <select
                      aria-label={`Платформа для ${row.gpuName}`}
                      value={String(row.platformId ?? row.platformName ?? '')}
                      onChange={(event) =>
                        setSelectedPlatform((prev) => ({
                          ...prev,
                          [gpuKey]: event.target.value,
                        }))
                      }
                      className="w-full rounded-lg border border-border bg-background px-2 py-1 text-xs"
                    >
                      {variants.map((variant, i) => (
                        <option
                          key={i}
                          value={String(variant.platformId ?? variant.platformName ?? '')}
                        >
                          {variant.platformName ?? '–'} ({rub(variant.totalTcoRub)})
                        </option>
                      ))}
                    </select>
                  ) : (
                    (row.platformName ?? '–')
                  )}
                </td>
                {columns.map(({ title, value }) => (
                  <td
                    key={title}
                    className="py-2.5 pl-3 text-right align-top whitespace-nowrap tabular-nums"
                  >
                    {value(row)}
                  </td>
                ))}
              </tr>
            ))}
            {!shown.length && (
              <tr>
                <td colSpan={8} className="py-4 text-center text-muted-foreground">
                  Ничего не нашлось
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <PaginationBar
        page={page}
        pageSize={VARIANTS_PAGE}
        total={isGrouped ? gpuGroups.length : found.length}
        onPageChange={setPage}
      />
    </section>
  );
}

function ResultView({ result }: { result: CalculationResponse }) {
  const own = result.scenario === 'OWN_EQUIPMENT';
  const best: CalculationCandidate | undefined =
    result.selected ?? result.candidates?.[0] ?? undefined;
  // Детали лежат то в кандидате, то в его result, то в общем result – как в resultRows
  const pick = <K extends 'memory' | 'performance' | 'placement' | 'cost' | 'warnings'>(key: K) =>
    best?.result?.[key] ?? best?.[key] ?? result.result?.[key];
  const memory = pick('memory');
  const performance = pick('performance');
  const placement = pick('placement');
  const cost = pick('cost');
  const warnings = pick('warnings');
  const details = memory || performance || placement || cost;
  const load = result.request?.load;
  const fits =
    memory?.totalGb != null && memory.availableGb != null && memory.totalGb <= memory.availableGb;
  const sufficient = own ? placement?.equipmentSufficient : best != null;
  const rows = result.candidates ?? [];
  const model = best?.modelName ?? result.request?.model?.modelName ?? 'Модель';

  return (
    <>
      <section className="rounded-2xl border bg-background p-6">
        <p className="text-sm text-muted-foreground">
          {own ? 'Проверка оборудования' : 'Подбор конфигурации'} · расчёт №
          {result.calculationId ?? result.id}
          {result.createdAt && ' от ' + new Date(result.createdAt).toLocaleDateString('ru-RU')}
          {result.settingsVersionNumber != null && ' · настройки v' + result.settingsVersionNumber}
        </p>
        <h1 className="mt-1 text-2xl font-bold">{model}</h1>
        <p className="mt-2 text-muted-foreground">
          {[
            load?.targetRps != null && `${num(load.targetRps)} запр/с`,
            load?.inputTokens != null && `запрос ${num(load.inputTokens, 0)} ток.`,
            load?.outputTokens != null && `ответ ${num(load.outputTokens, 0)} ток.`,
            load?.targetTtftSeconds != null &&
              `первый токен до ${num(load.targetTtftSeconds, 2)} с`,
            result.request?.weightsPrecision && `веса ${result.request.weightsPrecision}`,
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
        <p
          className={cn(
            'mt-4 inline-flex items-center gap-2 rounded-full px-3 py-1 text-sm font-medium',
            sufficient ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'
          )}
        >
          <span
            className={cn('size-2 rounded-full', sufficient ? 'bg-emerald-500' : 'bg-rose-500')}
          />
          {own
            ? sufficient
              ? 'Оборудования хватает'
              : `Не хватает: докупить серверов – ${num(placement?.additionalServers, 0)}`
            : sufficient
              ? 'Конфигурация подобрана'
              : 'Подходящих конфигураций нет'}
        </p>
      </section>

      {details && (
        <h2 className="-mb-2 text-lg font-semibold">
          {own ? 'Оборудование заказчика' : 'Рекомендованный вариант'}
          {best && (
            <span className="font-normal text-muted-foreground">
              {' '}
              · {best.gpuName} × {num(best.totalCards ?? placement?.totalCards, 0)}
              {best.platformName ? ' · ' + best.platformName : ''}
            </span>
          )}
        </h2>
      )}
      {details && (
        <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Metric
            label="Видеопамять: нужно / есть"
            value={`${num(memory?.totalGb)} / ${num(memory?.availableGb)} ГБ`}
            tone={fits ? undefined : 'text-rose-600'}
          />
          <Metric
            label="Первый токен (TTFT)"
            value={`${num(best?.ttftMs ?? performance?.ttftMs, 0)} мс`}
          />
          <Metric
            label="Держит запросов в секунду"
            value={num(best?.achievedRps ?? performance?.achievedRps ?? performance?.rps)}
          />
          <Metric label="Генерация, ток/с" value={num(performance?.throughput, 0)} />
          <Metric
            label="Карт / серверов"
            value={`${num(best?.totalCards ?? placement?.totalCards, 0)} / ${num(best?.servers ?? placement?.servers, 0)}`}
          />
          <Metric
            label="Потребление"
            value={`${num(best?.totalPowerKw ?? placement?.totalPowerKw)} кВт`}
          />
          <Metric label="Покупка (CAPEX)" value={rub(best?.capexRub ?? cost?.capexRub)} />
          <Metric
            label={`Владение за ${num(cost?.horizonYears, 0)} г. (TCO)`}
            value={rub(best?.totalTcoRub ?? cost?.totalTcoRub)}
          />
        </dl>
      )}

      {rows.length > 1 && <Variants rows={rows} best={best} />}

      {(warnings?.length ?? 0) > 0 && (
        <section className="rounded-2xl border bg-background p-5 text-sm">
          <h2 className="font-semibold">Обратите внимание</h2>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-muted-foreground">
            {warnings?.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        </section>
      )}
      <p className="text-xs text-muted-foreground">
        Расчёт воспроизводим: те же входные данные и версия настроек дают тот же результат.
      </p>
    </>
  );
}

export function SharedResultPage() {
  const { token } = useParams();
  const state = usePublic(token, loadCalculation);
  // Догруженные варианты – вместе с ответом, к которому они относятся
  const [more, setMore] = useState<{ for: CalculationResponse; items: CalculationCandidate[] }>();
  const first = state?.data;

  // Сразу приходят первые варианты (по одному на GPU), остальные догружаем частями
  useEffect(() => {
    if (!token || !first || (first.candidates?.length ?? 0) >= (first.totalCandidates ?? 0)) return;
    const controller = new AbortController();
    (async () => {
      const loaded: CalculationCandidate[] = [];
      for (let offset = 0; offset < (first.totalCandidates ?? 0); offset += 1000) {
        const page = await api.getPublicCalculationCandidates(token, offset, controller.signal);
        loaded.push(...page.candidates);
        if (!page.hasMoreCandidates) break;
      }
      if (!controller.signal.aborted) setMore({ for: first, items: loaded });
    })().catch(() => undefined);
    return () => controller.abort();
  }, [token, first]);

  const result = useMemo(() => {
    if (!first || more?.for !== first) return first;
    const byIndex = new Map<number | string, CalculationCandidate>();
    for (const item of [...(first.candidates ?? []), ...more.items]) {
      byIndex.set(item.candidateIndex ?? `${item.gpuId}:${item.platformId}:${item.tp}`, item);
    }
    const candidates = [...byIndex.values()].sort(
      (a, b) => (a.candidateIndex ?? 999_999) - (b.candidateIndex ?? 999_999)
    );
    return { ...first, candidates };
  }, [first, more]);

  return <Shell wide>{result ? <ResultView result={result} /> : <Status state={state} />}</Shell>;
}

function TestView({ test }: { test: BenchmarkTest }) {
  return (
    <section className="space-y-5 rounded-2xl border bg-background p-6">
      <div>
        <p className="text-sm text-muted-foreground">Результат бенчмарка</p>
        <h1 className="mt-1 text-2xl font-bold">
          {test.modelName} · {test.gpuCount ?? ''}× {test.gpuName}
        </h1>
      </div>
      <TestPassport test={test} />
      <TestLatencies test={test} />
    </section>
  );
}

export function SharedTestPage() {
  const { token } = useParams();
  const state = usePublic(token, loadTest);
  return <Shell>{state?.data ? <TestView test={state.data} /> : <Status state={state} />}</Shell>;
}
