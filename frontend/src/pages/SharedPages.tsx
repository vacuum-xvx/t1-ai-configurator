// Публичные ссылки (ТЗ 4.3): результат расчёта и карточка бенчмарка без входа, только просмотр.
import { useEffect, useState, type ReactNode } from 'react';
import { useParams } from 'react-router';
import { api, getApiError } from '@/api';
import type { BenchmarkTest, CalculationCandidate, CalculationResponse } from '@/api-types';
import ConfiguratorBrand from '@/components/ui/ConfiguratorBrand';
import { TestLatencies, TestPassport } from '@/components/tests/TestDetailsDialog';
import { cn } from '@/lib/utils';

const num = (value?: number | null, digits = 1) =>
  value == null ? '–' : value.toLocaleString('ru-RU', { maximumFractionDigits: digits });
const rub = (value?: number | null) =>
  value == null ? '–' : Math.round(value).toLocaleString('ru-RU') + ' ₽';

function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen bg-muted/40">
      <header className="border-b border-border bg-background">
        <div className="mx-auto flex max-w-[1200px] items-center justify-between gap-3 px-4 py-3 md:px-6">
          <ConfiguratorBrand />
          <a href="/login" className="text-sm font-medium text-link hover:underline">
            Войти
          </a>
        </div>
      </header>
      <main className="mx-auto grid w-full max-w-[1200px] gap-5 p-4 md:p-6">{children}</main>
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
  const rows = (result.candidates ?? []).slice(0, 10);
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

      {rows.length > 1 && (
        <section className="overflow-x-auto rounded-2xl border bg-background">
          <table className="w-full text-sm">
            <caption className="px-4 pt-4 text-left font-semibold">
              Варианты, дешевле – выше
            </caption>
            <thead className="text-left text-muted-foreground">
              <tr>
                {['GPU', 'Сервер', 'Карт', 'Серверов', 'TTFT, мс', 'Запр/с', 'CAPEX', 'TCO'].map(
                  (h) => (
                    <th key={h} scope="col" className="px-4 py-2 font-medium whitespace-nowrap">
                      {h}
                    </th>
                  )
                )}
              </tr>
            </thead>
            <tbody className="divide-y">
              {rows.map((row, index) => (
                <tr key={index}>
                  <td className="px-4 py-2 font-medium">{row.gpuName}</td>
                  <td className="px-4 py-2">{row.platformName ?? '–'}</td>
                  <td className="px-4 py-2 tabular-nums">{num(row.totalCards, 0)}</td>
                  <td className="px-4 py-2 tabular-nums">{num(row.servers, 0)}</td>
                  <td className="px-4 py-2 tabular-nums">{num(row.ttftMs ?? row.ttftP99Ms, 0)}</td>
                  <td className="px-4 py-2 tabular-nums">{num(row.achievedRps)}</td>
                  <td className="px-4 py-2 whitespace-nowrap tabular-nums">{rub(row.capexRub)}</td>
                  <td className="px-4 py-2 whitespace-nowrap tabular-nums">
                    {rub(row.totalTcoRub)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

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
  return (
    <Shell>{state?.data ? <ResultView result={state.data} /> : <Status state={state} />}</Shell>
  );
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
