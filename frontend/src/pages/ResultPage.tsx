import { Fragment, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useOutletContext, useSearchParams } from 'react-router';
import {
  CheckCircle2,
  ChevronDown,
  CircleAlert,
  Columns3,
  Copy,
  Download,
  RotateCw,
} from 'lucide-react';
import { toast } from 'sonner';
import { api, getApiError, type AuthUser } from '@/api';
import type { CalculationDetails, CalculationInput, RejectedCandidate } from '@/api-types';
import type { CalculationForm, ResultState } from '@/calculation-form';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import OwnEquipmentResult from '@/components/result/OwnEquipmentResult';
import CandidateDetails from '@/components/result/CandidateDetails';
import StandTestButton from '@/components/result/StandTestButton';
import {
  candidateColumns,
  displayCandidateValue,
  exportCandidates,
  formatMoney,
  formatNumber,
  formatRejectionReason,
  resultRows,
  type CandidateRow,
  testLabel,
} from '@/components/result/result-data';

function SpeedBadge({ row }: { row: CandidateRow }) {
  const statuses =
    row.speed.ttft === row.speed.tpot
      ? [{ label: '', ...row.speed.ttft }]
      : [
          { label: 'TTFT', ...row.speed.ttft },
          { label: 'TPOT', ...row.speed.tpot },
        ];

  return (
    <div className="flex flex-col items-start gap-1">
      {statuses.map(({ label, style, text }) => (
        <Badge
          key={label}
          variant="outline"
          className={'h-auto min-h-5 whitespace-normal leading-tight ' + style}
        >
          {label ? label + ' · ' : ''}
          {text}
        </Badge>
      ))}
      {row.tests.length > 0 && (
        <ul className="space-y-1">
          {row.tests.map((test, index) => (
            <li key={test.id ?? index}>
              {test.id != null ? (
                <Link
                  to={'/tests/' + encodeURIComponent(test.id)}
                  title={testLabel(test)}
                  className="text-link hover:underline"
                >
                  Тест № {test.id}
                </Link>
              ) : (
                <span className="text-muted-foreground">{testLabel(test)}</span>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function workloadLabel(
  form?: Partial<CalculationForm>,
  input?: CalculationInput,
  result?: CalculationDetails | null
) {
  const load = input?.load;
  const rps = load?.targetRps ?? form?.rps ?? result?.performance?.targetRps;
  const sessions = load?.totalSessions ?? form?.sessions;
  const inputTokens = load?.inputTokens ?? form?.request;
  const outputTokens = load?.outputTokens ?? form?.response;
  const ttft =
    load?.targetTtftSeconds == null ? (form?.ttft_ms ?? form?.ttft) : load.targetTtftSeconds * 1000;
  const tpot = load?.targetTpotMs ?? form?.tpot_ms;
  return [
    rps != null ? formatNumber(rps, 1) + ' RPS' : null,
    sessions != null ? formatNumber(sessions) + ' сессий' : null,
    inputTokens != null && outputTokens != null
      ? formatNumber(inputTokens) + ' → ' + formatNumber(outputTokens) + ' токенов'
      : null,
    ttft != null ? 'TTFT ≤ ' + formatNumber(ttft) + ' мс' : null,
    tpot != null ? 'TPOT ≤ ' + formatNumber(tpot) + ' мс' : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

function RejectedCandidates({ rows }: { rows: RejectedCandidate[] }) {
  return (
    <details className="group rounded-xl border border-border">
      <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 font-semibold">
        <ChevronDown
          aria-hidden="true"
          className="size-4 -rotate-90 transition-transform group-open:rotate-0"
        />
        Отсеянные варианты ({rows.length})
      </summary>
      {rows.length ? (
        <div className="overflow-x-auto border-t border-border">
          <table className="w-full min-w-96 text-left text-sm">
            <thead className="bg-muted/50 text-muted-foreground">
              <tr>
                {['GPU', 'Платформа', 'Причина'].map((label) => (
                  <th key={label} scope="col" className="px-4 py-2 font-medium">
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, index) => (
                <tr key={index} className="border-t border-border align-top">
                  <th scope="row" className="px-4 py-2 font-medium">
                    {row.gpuName ?? '—'}
                  </th>
                  <td className="px-4 py-2">{row.platformName ?? '—'}</td>
                  <td className="px-4 py-2">
                    {formatRejectionReason(row.reason ?? row.code ?? 'Причина не указана')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="border-t border-border px-4 py-3 text-sm text-muted-foreground">
          Отсеянных вариантов нет.
        </p>
      )}
    </details>
  );
}

function ResultContent({ data }: { data: ResultState }) {
  const navigate = useNavigate();
  const { username } = useOutletContext<AuthUser>();
  const [response, setResponse] = useState(data.result);
  const [checked, setChecked] = useState<CandidateRow['key'][]>([]);
  const [expanded, setExpanded] = useState<CandidateRow['key'] | null>(null);
  const [rerunning, setRerunning] = useState(false);
  const [savingComparison, setSavingComparison] = useState(false);
  const [matchesSavedResult, setMatchesSavedResult] = useState(true);
  const [version, setVersion] = useState<{ id: number; number: number | null } | null>(null);

  const { formData, calculationInput } = data;
  const ownEquipment = (response.scenario ?? calculationInput?.scenario) === 'OWN_EQUIPMENT';
  const warnings = response.result?.warnings ?? [];
  const calculationId = response.calculationId ?? response.id;
  const canCompare = calculationId != null && matchesSavedResult && !rerunning && !savingComparison;
  const versionId = response.settingsVersionId;
  const versionLoading =
    versionId != null && response.settingsVersionNumber == null && version?.id !== versionId;
  const versionNumber =
    response.settingsVersionNumber ?? (version?.id === versionId ? version?.number : null);
  useEffect(() => {
    if (versionId == null || response.settingsVersionNumber != null) return;
    let active = true;
    api.getSettingsVersion(versionId).then(
      (snapshot) => {
        if (active) setVersion({ id: versionId, number: snapshot?.versionNumber ?? null });
      },
      () => {
        if (active) setVersion({ id: versionId, number: null });
      }
    );
    return () => {
      active = false;
    };
  }, [versionId, response.settingsVersionNumber]);

  const rows = resultRows(response);
  const best = rows.find((row) => row.isSelected) ?? rows[0];
  const rejected = response.rejectedCandidates ?? [];
  const onlyMemoryRejections =
    rejected.length > 0 && rejected.every(({ code }) => code === 'MEMORY_NOT_FIT');
  const horizon = best?.cost?.horizonYears ?? response.result?.cost?.horizonYears;
  const columns = candidateColumns(horizon);
  const checkedRows = rows.filter((row) => checked.includes(row.key));
  const showExportHint = rows.length > 0 && checkedRows.length === 0;
  const modelName =
    data.modelName ?? best?.modelName ?? calculationInput?.model?.modelName ?? 'Результат подбора';
  const workload = workloadLabel(formData, calculationInput, response.result);
  const timestamp = response.createdAt ? new Date(response.createdAt) : null;
  const hasDate = timestamp && !Number.isNaN(timestamp.getTime());

  async function openComparison(candidates: CandidateRow[]) {
    if (!canCompare || calculationId == null || candidates.length !== 2) return;

    const [a, b] = candidates;
    const tab = window.open('about:blank', '_blank');
    if (tab) tab.opener = null;

    setSavingComparison(true);
    try {
      const comparison = await api.createComparison({
        name: 'Расчёт № ' + calculationId,
        author: username,
        variantA: { calculationId, candidateIndex: a.candidateIndex },
        variantB: { calculationId, candidateIndex: b.candidateIndex },
      });
      const path = '/compare/' + comparison.id;
      if (tab && !tab.closed) tab.location.replace(path);
      else navigate(path);
    } catch (cause) {
      tab?.close();
      toast.error(getApiError(cause).message || 'Не удалось сохранить сравнение.');
    } finally {
      setSavingComparison(false);
    }
  }

  async function rerun() {
    if (calculationId == null) return;
    setRerunning(true);
    try {
      const repeated = await api.rerunCalculation(calculationId);
      setResponse((previous) => ({
        ...previous,
        ...repeated.rerunResult,
        settingsVersionId: repeated.settingsVersionId ?? previous.settingsVersionId,
      }));
      setMatchesSavedResult(repeated.identical);
      setChecked([]);
      setExpanded(null);
      toast.success(
        repeated.identical
          ? 'Повторный расчёт совпал с сохранённым'
          : 'Получен результат повторного расчёта'
      );
    } catch (cause) {
      const error = getApiError(cause);
      toast.error(error.message || 'Не удалось повторить расчёт');
    } finally {
      setRerunning(false);
    }
  }

  return (
    <div className="mx-auto grid w-full min-w-0 max-w-[1680px] grid-cols-1 gap-5 p-4 md:p-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl font-bold">{modelName}</h1>
          {workload && <p className="mt-1 text-sm text-muted-foreground">{workload}</p>}
          <p className="mt-2 text-xs text-muted-foreground">
            {calculationId != null && <>Расчёт № {calculationId} · </>}
            {versionNumber != null
              ? 'Версия настроек № ' + versionNumber
              : versionId != null
                ? 'ID версии настроек ' + versionId
                : 'Версия настроек —'}
            {hasDate && (
              <>
                {' '}
                ·{' '}
                <time dateTime={response.createdAt ?? undefined}>
                  {timestamp.toLocaleString('ru-RU')}
                </time>
              </>
            )}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            type="button"
            disabled={rerunning || savingComparison || calculationId == null}
            onClick={rerun}
          >
            <RotateCw aria-hidden="true" className={rerunning ? 'animate-spin' : ''} />
            {rerunning ? 'Повторяем…' : 'Повторить расчёт'}
          </Button>
          <Button
            variant="outline"
            type="button"
            disabled={!formData}
            onClick={() =>
              navigate(ownEquipment ? '/own' : '/', {
                state: { copiedForm: formData },
              })
            }
          >
            <Copy aria-hidden="true" /> Скопировать в форму
          </Button>
        </div>
      </header>

      {ownEquipment ? (
        <OwnEquipmentResult
          result={response.result}
          input={calculationInput}
          hasCandidate={!!best}
        />
      ) : (
        <>
          <div
            className={
              'flex items-start gap-3 rounded-xl px-4 py-3 ' +
              (best ? 'bg-green-100 text-green-950' : 'bg-amber-100 text-amber-950')
            }
          >
            {best ? (
              <CheckCircle2 aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
            ) : (
              <CircleAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
            )}
            <p className="font-semibold">
              {best
                ? [
                    'Помещается',
                    best.tp != null ? 'TP = ' + formatNumber(best.tp) : null,
                    best.placement?.copiesPerServer != null
                      ? 'копий в сервере — ' + formatNumber(best.placement.copiesPerServer)
                      : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')
                : onlyMemoryRejections
                  ? 'Не помещается ни на одну GPU каталога.'
                  : 'Подходящая конфигурация не найдена.'}
            </p>
          </div>

          {best && (
            <div className="grid gap-3 sm:grid-cols-3">
              {[
                ['Серверов', formatNumber(best.servers), best.gpuName],
                [
                  'Достигаемый RPS',
                  formatNumber(best.achievedRps, 1),
                  workload &&
                    'Цель — ' +
                      formatNumber(
                        calculationInput?.load?.targetRps ??
                          formData?.rps ??
                          best.performance?.targetRps,
                        1
                      ),
                ],
                [
                  columns.at(-1)?.label ?? 'TCO',
                  formatMoney(best.totalTcoRub),
                  'CAPEX ' + formatMoney(best.capexRub),
                ],
              ].map(([label, value, hint]) => (
                <Card key={label} className="gap-1 bg-muted/60 px-4 py-3 shadow-none">
                  <p className="text-sm text-muted-foreground">{label}</p>
                  <p className="text-2xl font-semibold tabular-nums">{value}</p>
                  {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
                </Card>
              ))}
            </div>
          )}
        </>
      )}
      {warnings.length > 0 && (
        <ul className="list-disc space-y-1 rounded-xl border border-border bg-muted/50 py-3 pl-9 pr-4 text-sm">
          {warnings.map((warning, index) => (
            <li key={index}>{formatRejectionReason(warning)}</li>
          ))}
        </ul>
      )}

      <section aria-labelledby="candidate-heading" className="grid min-w-0 grid-cols-1 gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 id="candidate-heading" className="text-lg font-semibold">
              Кандидаты
            </h2>
            <p className="text-xs text-muted-foreground">
              {rows.length} по возрастанию TCO
              {checkedRows.length > 0 && ' · выбрано ' + checkedRows.length}
            </p>
            {!matchesSavedResult && (
              <p className="text-xs text-muted-foreground">
                Повторный расчёт отличается от сохранённого. Создайте новый расчёт для сравнения.
              </p>
            )}
            {showExportHint && (
              <p id="candidate-export-hint" className="text-xs text-muted-foreground">
                Отметьте кандидатов, чтобы скачать CSV.
              </p>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              type="button"
              disabled={!canCompare || checkedRows.length !== 2}
              onClick={() => openComparison(checkedRows)}
            >
              <Columns3 aria-hidden="true" /> Сравнить
            </Button>
            <Button
              variant="outline"
              type="button"
              disabled={!canCompare || rows.length < 2}
              onClick={() => openComparison(rows.slice(0, 2))}
            >
              Сравнить два лучших
            </Button>
            <Button
              variant="outline"
              type="button"
              disabled={!checkedRows.length || versionLoading}
              aria-describedby={showExportHint ? 'candidate-export-hint' : undefined}
              onClick={() =>
                exportCandidates(checkedRows, columns, calculationId, {
                  createdAt: response.createdAt,
                  settingsVersionNumber: versionNumber,
                })
              }
            >
              <Download aria-hidden="true" /> Экспорт CSV
            </Button>
          </div>
        </div>

        {rows.length ? (
          <div
            className="@container relative min-w-0 overflow-x-auto rounded-xl border border-border"
            role="region"
            aria-labelledby="candidate-heading"
            tabIndex={0}
          >
            <table aria-label="Кандидаты по возрастанию TCO" className="w-full text-xs">
              <thead className="whitespace-nowrap bg-muted/60 text-xs text-muted-foreground">
                <tr>
                  <th scope="col" className="p-2">
                    <Checkbox
                      aria-label="Выбрать всех кандидатов"
                      checked={
                        checkedRows.length === rows.length
                          ? true
                          : checkedRows.length > 0
                            ? 'indeterminate'
                            : false
                      }
                      onCheckedChange={(value) =>
                        setChecked(value ? rows.map(({ key }) => key) : [])
                      }
                    />
                  </th>
                  <th scope="col" className="px-1">
                    <span className="sr-only">Детали</span>
                  </th>
                  {columns.map((column) => (
                    <th
                      key={column.field}
                      scope="col"
                      className={
                        'px-1 py-3 font-medium ' +
                        (column.digits != null || column.money ? 'text-right' : 'text-left')
                      }
                    >
                      {column.field === 'achievedRps' ? (
                        <>
                          <span className="sr-only @min-[72rem]:not-sr-only">{column.label}</span>
                          <span
                            aria-hidden="true"
                            title={column.label}
                            className="@min-[72rem]:hidden"
                          >
                            RPS
                          </span>
                        </>
                      ) : (
                        column.label + (column.money ? ', млн ₽' : '')
                      )}
                    </th>
                  ))}
                  <th scope="col" className="px-1 py-3 text-left font-medium">
                    Статус скорости
                  </th>
                  <th scope="col" className="px-2">
                    <span className="sr-only">Действия</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row, index) => {
                  const open = expanded === row.key;
                  const label = [row.gpuName, row.platformName].filter(Boolean).join(' · ');
                  return (
                    <Fragment key={row.key}>
                      <tr
                        className={
                          'border-t border-border ' +
                          (row.isSelected ? 'bg-green-50/80 dark:bg-green-900/20' : '')
                        }
                      >
                        <td className="p-2">
                          <Checkbox
                            aria-label={'Выбрать ' + label}
                            checked={checked.includes(row.key)}
                            onCheckedChange={(value) =>
                              setChecked((current) =>
                                value
                                  ? [...current, row.key]
                                  : current.filter((key) => key !== row.key)
                              )
                            }
                          />
                        </td>
                        <td className="px-1">
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            type="button"
                            aria-expanded={open}
                            aria-controls={open ? 'candidate-details-' + index : undefined}
                            aria-label={(open ? 'Свернуть детали ' : 'Раскрыть детали ') + label}
                            onClick={() => setExpanded(open ? null : row.key)}
                          >
                            <ChevronDown className={open ? '' : '-rotate-90'} aria-hidden="true" />
                          </Button>
                        </td>
                        {columns.map((column) =>
                          column.field === 'gpuName' ? (
                            <th
                              key={column.field}
                              scope="row"
                              className="min-w-24 px-1 py-3 text-left font-semibold [overflow-wrap:anywhere]"
                            >
                              {row.gpuName}
                            </th>
                          ) : (
                            <td
                              key={column.field}
                              className={
                                'px-1 py-3 tabular-nums ' +
                                (column.field === 'totalCards'
                                  ? 'text-right'
                                  : column.digits != null || column.money
                                    ? 'whitespace-nowrap text-right'
                                    : 'min-w-24 [overflow-wrap:anywhere]')
                              }
                            >
                              {displayCandidateValue(row, column)}
                            </td>
                          )
                        )}
                        <td className="px-1 py-3">
                          <SpeedBadge row={row} />
                        </td>
                        <td className="px-1 py-3">
                          {row.canSendToTest && (
                            <StandTestButton
                              row={row}
                              calculationId={calculationId}
                              calculationInput={calculationInput}
                              formData={formData}
                            />
                          )}
                        </td>
                      </tr>
                      {open && (
                        <tr
                          id={'candidate-details-' + index}
                          className="border-t border-border bg-muted/50"
                        >
                          <td colSpan={columns.length + 4} className="p-3">
                            <CandidateDetails row={row} />
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="rounded-xl border border-border px-4 py-3 text-sm text-muted-foreground">
            Список кандидатов пуст.
          </p>
        )}
      </section>

      <RejectedCandidates rows={rejected} />
    </div>
  );
}

function SavedResult({ calculationId }: { calculationId: string }) {
  const [data, setData] = useState<ResultState | { error: string } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;

    api.getCalculation(calculationId, signal).then(
      (result) => {
        if (signal.aborted) return;
        setData(
          result
            ? { result, calculationInput: result.request ?? undefined }
            : { error: 'Сохранённый расчёт не найден.' }
        );
      },
      (cause: unknown) => {
        if (!signal.aborted) {
          setData({ error: getApiError(cause).message || 'Не удалось загрузить расчёт.' });
        }
      }
    );

    return () => controller.abort();
  }, [calculationId]);

  if (data && !('error' in data)) return <ResultContent data={data} />;

  return (
    <div className="mx-auto w-full max-w-[1200px] space-y-3 p-6">
      <h1 className="text-xl font-bold">Результат расчёта</h1>
      {data ? (
        <>
          <p role="alert" className="text-destructive">
            {data.error}
          </p>
          <Button asChild>
            <Link to="/history">К истории расчётов</Link>
          </Button>
        </>
      ) : (
        <p role="status">Загружаем сохранённый расчёт…</p>
      )}
    </div>
  );
}

export default function ResultPage() {
  const { state, key } = useLocation();
  const [params] = useSearchParams();
  const calculationId = params.get('calculationId');
  const data = state as ResultState | null;

  if (calculationId && /^[1-9]\d*$/.test(calculationId)) {
    return <SavedResult key={calculationId} calculationId={calculationId} />;
  }

  if (!data?.result) {
    return (
      <div className="mx-auto w-full max-w-[1200px] space-y-3 p-6">
        <h1 className="text-xl font-bold">Результат подбора</h1>
        <p className="text-sm text-muted-foreground">Результат расчёта не найден.</p>
        <Button asChild>
          <Link to="/">Вернуться к подбору</Link>
        </Button>
      </div>
    );
  }

  return <ResultContent key={key} data={data} />;
}
