import { Fragment, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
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
import { api, getApiError } from '@/api';
import type { CalculationDetails, CalculationInput, RejectedCandidate } from '@/api-types';
import type { CalculationForm, ResultState } from '@/calculation-form';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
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
  type CandidateColumn,
  testLabel,
} from '@/components/result/result-data';
import demoCalculation from '@/mocks/calculationResult';

function SpeedBadge({ row }: { row: CandidateRow }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Badge
          tabIndex={0}
          className={
            'h-auto min-h-5 max-w-24 whitespace-normal text-center leading-tight ' + row.speed.style
          }
        >
          {row.speed.label}
        </Badge>
      </TooltipTrigger>
      <TooltipContent sideOffset={5}>
        {row.tests.length ? (
          <ul className="space-y-1">
            {row.tests.map((test, index) => (
              <li key={test.id ?? index}>{testLabel(test)}</li>
            ))}
          </ul>
        ) : (
          'В расчёте скорости тесты не использованы.'
        )}
      </TooltipContent>
    </Tooltip>
  );
}

function CandidateComparison({
  onClose,
  rows,
  columns,
}: {
  onClose: () => void;
  rows: CandidateRow[];
  columns: CandidateColumn[];
}) {
  const title = useRef<HTMLHeadingElement>(null);

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        className="max-h-[90vh] overflow-y-auto sm:max-w-5xl"
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          title.current?.focus();
        }}
      >
        <DialogHeader>
          <DialogTitle ref={title} tabIndex={-1}>
            Сравнение кандидатов
          </DialogTitle>
          <DialogDescription>
            Выбрано вариантов: {rows.length}. Порядок по возрастанию TCO.
          </DialogDescription>
        </DialogHeader>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border">
                <th scope="col" className="p-2 text-left">
                  Показатель
                </th>
                {rows.map((row) => (
                  <th key={row.key} scope="col" className="min-w-36 p-2 text-left">
                    {row.gpuName}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {columns
                .filter(({ field }) => field !== 'gpuName')
                .map((column) => (
                  <tr key={column.field} className="border-b border-border">
                    <th scope="row" className="p-2 text-left font-medium">
                      {column.label}
                    </th>
                    {rows.map((row) => (
                      <td key={row.key} className="p-2 tabular-nums">
                        {displayCandidateValue(row, column)}
                      </td>
                    ))}
                  </tr>
                ))}
              <tr>
                <th scope="row" className="p-2 text-left font-medium">
                  Статус скорости
                </th>
                {rows.map((row) => (
                  <td key={row.key} className="p-2">
                    <SpeedBadge row={row} />
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      </DialogContent>
    </Dialog>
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

function ResultContent({ data, demo }: { data: ResultState; demo: boolean }) {
  const navigate = useNavigate();
  const [response, setResponse] = useState(data.result);
  const [checked, setChecked] = useState<CandidateRow['key'][]>([]);
  const [expanded, setExpanded] = useState<CandidateRow['key'] | null>(null);
  const [comparing, setComparing] = useState(false);
  const [rerunning, setRerunning] = useState(false);
  const [version, setVersion] = useState<{ id: number; number: number } | null>(null);

  const { formData, calculationInput } = data;
  const calculationId = response.calculationId ?? response.id;
  const versionId = response.settingsVersionId;
  const versionNumber =
    response.settingsVersionNumber ?? (version?.id === versionId ? version?.number : null);
  useEffect(() => {
    if (versionId == null || response.settingsVersionNumber != null) return;
    let active = true;
    api.getSettingsVersion(versionId).then(
      ({ versionNumber: number }) => {
        if (active) setVersion({ id: versionId, number });
      },
      () => {}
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
  const modelName =
    data.modelName ?? best?.modelName ?? calculationInput?.model?.modelName ?? 'Результат подбора';
  const workload = workloadLabel(formData, calculationInput, response.result);
  const timestamp = response.createdAt ? new Date(response.createdAt) : null;
  const hasDate = timestamp && !Number.isNaN(timestamp.getTime());

  async function rerun() {
    if (demo) {
      setResponse(data.result);
      setChecked([]);
      setExpanded(null);
      toast.success('Демонстрационный расчёт повторён');
      return;
    }
    if (calculationId == null) return;
    setRerunning(true);
    try {
      const repeated = await api.rerunCalculation(calculationId);
      setResponse((previous) => ({
        ...previous,
        ...repeated.rerunResult,
        settingsVersionId: repeated.settingsVersionId ?? previous.settingsVersionId,
      }));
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
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-bold">{modelName}</h1>
            {demo && <Badge variant="outline">Демо</Badge>}
          </div>
          {workload && <p className="mt-1 text-sm text-muted-foreground">{workload}</p>}
          {demo && (
            <p className="mt-1 text-xs text-muted-foreground">
              Показатели и тесты кандидатов взяты из демонстрационного примера.
            </p>
          )}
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
            disabled={rerunning || (!demo && calculationId == null)}
            onClick={rerun}
          >
            <RotateCw aria-hidden="true" className={rerunning ? 'animate-spin' : ''} />
            {rerunning ? 'Повторяем…' : 'Повторить расчёт'}
          </Button>
          <Button
            variant="outline"
            type="button"
            disabled={!formData}
            onClick={() => navigate('/', { state: { copiedForm: formData, demoMode: demo } })}
          >
            <Copy aria-hidden="true" /> Скопировать в форму
          </Button>
        </div>
      </header>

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
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              type="button"
              disabled={checkedRows.length !== 2}
              onClick={() => setComparing(true)}
            >
              <Columns3 aria-hidden="true" /> Сравнить
            </Button>
            <Button
              variant="outline"
              type="button"
              disabled={rows.length < 2}
              onClick={() => {
                setChecked(rows.slice(0, 2).map(({ key }) => key));
                setComparing(true);
              }}
            >
              Сравнить два лучших
            </Button>
            <Button
              variant="outline"
              type="button"
              disabled={!checkedRows.length}
              onClick={() => exportCandidates(checkedRows, columns, demo ? null : calculationId)}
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
              <thead className="bg-muted/60 text-xs text-muted-foreground">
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
                        (column.digits != null || column.money ? 'text-right' : 'text-left') +
                        (column.money || column.field === 'achievedRps' ? ' whitespace-nowrap' : '')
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
                        column.label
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
                          <StandTestButton
                            row={row}
                            calculationId={calculationId}
                            calculationInput={calculationInput}
                            formData={formData}
                            modelName={modelName}
                            demo={demo}
                          />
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
      {comparing && (
        <CandidateComparison
          rows={checkedRows}
          columns={columns}
          onClose={() => setComparing(false)}
        />
      )}
    </div>
  );
}

export default function ResultPage() {
  const { state, search, key } = useLocation();
  const openDemoExample = new URLSearchParams(search).get('demo') === '1';
  const data = openDemoExample ? demoCalculation : (state as ResultState | null);
  const demo = data?.demo === true;

  if (!data?.result) {
    return (
      <div className="mx-auto w-full max-w-[1200px] space-y-3 p-6">
        <h1 className="text-xl font-bold">Результат подбора</h1>
        <p className="text-sm text-muted-foreground">Результат расчёта не найден.</p>
        <div className="flex flex-wrap gap-2">
          <Button asChild>
            <Link to="/">Вернуться к подбору</Link>
          </Button>
          <Button variant="outline" asChild>
            <Link to="/result?demo=1">Открыть демо</Link>
          </Button>
        </div>
      </div>
    );
  }

  return <ResultContent key={key} data={data} demo={demo} />;
}
