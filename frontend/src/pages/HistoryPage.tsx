import { useEffect, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import { api, getApiError } from '@/api';
import type { CalculationHistory, SettingsVersionSummary } from '@/api-types';
import { formatMoney } from '@/components/result/result-data';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

const scenarios = {
  NEW_SELECTION: 'Новый расчёт',
  OWN_EQUIPMENT: 'Своё оборудование',
} as const;

const filterNames = ['author', 'scenario', 'settingsVersionId', 'from', 'to'] as const;
const selectClassName =
  'h-10 w-full rounded-lg border border-input bg-background px-2.5 text-sm focus-visible:outline-ring';
const dateFormat = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'short', timeStyle: 'short' });
const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const missing = 'нет данных';

function scenarioLabel(value: string) {
  return Object.hasOwn(scenarios, value) ? scenarios[value as keyof typeof scenarios] : value;
}

function formatDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? missing : dateFormat.format(date);
}

type HistoryState =
  { query: string; history: CalculationHistory } | { query: string; error: string };

export default function HistoryPage() {
  const [params, setParams] = useSearchParams();
  const [state, setState] = useState<HistoryState | null>(null);
  const [versions, setVersions] = useState<SettingsVersionSummary[]>([]);
  const [dateError, setDateError] = useState<{ search: string; message: string } | null>(null);
  const [attempt, setAttempt] = useState(0);

  const search = params.toString();
  const author = params.get('author') ?? '';
  const scenario = params.get('scenario') ?? '';
  const versionId = params.get('settingsVersionId') ?? '';
  const from = params.get('from') ?? '';
  const to = params.get('to') ?? '';
  const pageParam = params.get('page') ?? '';
  const page = /^\d{1,9}$/.test(pageParam) ? Number(pageParam) : 0;
  const query = new URLSearchParams({ page: String(page) });
  if (author.trim()) query.set('author', author.trim());
  if (Object.hasOwn(scenarios, scenario)) query.set('scenario', scenario);
  if (/^[1-9]\d*$/.test(versionId)) query.set('settingsVersionId', versionId);
  if (datePattern.test(from)) query.set('from', from + 'T00:00:00');
  if (datePattern.test(to)) query.set('to', to + 'T23:59:59.999999999');

  const request = query.toString();
  const current = state?.query === request ? state : null;
  const versionNumbers = new Map(versions.map(({ id, versionNumber }) => [id, versionNumber]));
  const versionOptions = versions.map(({ id, versionNumber }) => ({
    value: String(id),
    label: '№ ' + versionNumber,
  }));
  if (versionId && !versionNumbers.has(Number(versionId))) {
    versionOptions.unshift({ value: versionId, label: 'ID ' + versionId });
  }
  const showDateError = dateError?.search === search;

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;

    api.getCalculationHistory(request, signal).then(
      (history) => {
        if (!signal.aborted) setState({ query: request, history });
      },
      (cause: unknown) => {
        if (!signal.aborted) {
          setState({
            query: request,
            error: getApiError(cause).message || 'Не удалось загрузить историю расчётов.',
          });
        }
      }
    );

    return () => controller.abort();
  }, [request, attempt]);

  useEffect(() => {
    const controller = new AbortController();
    api.getSettingsVersions(controller.signal).then(
      (list) => {
        if (!controller.signal.aborted) setVersions(list);
      },
      () => undefined
    );
    return () => controller.abort();
  }, []);

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const next = new URLSearchParams();
    for (const field of filterNames) {
      const value = String(fields.get(field) ?? '').trim();
      if (value) next.set(field, value);
    }
    const start = next.get('from');
    const end = next.get('to');
    if (start && end && start > end) {
      setDateError({
        search,
        message: 'Дата начала должна быть раньше даты окончания или совпадать с ней.',
      });
      return;
    }
    setDateError(null);
    setParams(next);
  }

  function goToPage(number: number) {
    const next = new URLSearchParams(params);
    if (number === 0) next.delete('page');
    else next.set('page', String(number));
    setParams(next);
  }

  function versionLabel(id: number | null) {
    if (id == null) return missing;
    const number = versionNumbers.get(id);
    return number == null ? 'ID ' + id : '№ ' + number;
  }

  return (
    <section className="mx-auto grid w-full min-w-0 max-w-[1440px] gap-5 p-4 md:p-6">
      <h1 className="text-xl font-bold">История расчётов</h1>

      <form
        key={search}
        onSubmit={applyFilters}
        className="space-y-3 rounded-xl border border-border p-4"
      >
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          <div className="grid min-w-0 gap-2">
            <Label htmlFor="history-author">Автор</Label>
            <Input
              id="history-author"
              name="author"
              defaultValue={author}
              placeholder="Имя пользователя"
            />
          </div>
          <div className="grid min-w-0 gap-2">
            <Label htmlFor="history-scenario">Сценарий</Label>
            <select
              id="history-scenario"
              name="scenario"
              defaultValue={scenario}
              className={selectClassName}
            >
              <option value="">Все сценарии</option>
              {Object.entries(scenarios).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          <div className="grid min-w-0 gap-2">
            <Label htmlFor="history-version">Версия настроек</Label>
            <select
              id="history-version"
              name="settingsVersionId"
              defaultValue={versionId}
              className={selectClassName}
            >
              <option value="">Все версии</option>
              {versionOptions.map(({ value, label }) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          <div className="grid min-w-0 gap-2">
            <Label htmlFor="history-from">Дата с</Label>
            <Input
              id="history-from"
              name="from"
              type="date"
              defaultValue={from}
              aria-invalid={showDateError}
            />
          </div>
          <div className="grid min-w-0 gap-2">
            <Label htmlFor="history-to">Дата по</Label>
            <Input
              id="history-to"
              name="to"
              type="date"
              defaultValue={to}
              aria-invalid={showDateError}
            />
          </div>
        </div>
        {showDateError && (
          <p role="alert" className="text-sm text-destructive-text">
            {dateError.message}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <Button type="submit">Применить фильтры</Button>
          <Button
            type="button"
            variant="outline"
            onClick={(event) => {
              event.currentTarget.form?.reset();
              setDateError(null);
              setParams({});
            }}
          >
            Сбросить
          </Button>
        </div>
      </form>

      {!current ? (
        <p role="status">Загружаем историю расчётов…</p>
      ) : 'error' in current ? (
        <div className="space-y-3">
          <p role="alert" className="text-destructive">
            {current.error}
          </p>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setState(null);
              setAttempt((previous) => previous + 1);
            }}
          >
            Повторить загрузку
          </Button>
        </div>
      ) : (
        <>
          {current.history.content.length ? (
            <div className="min-w-0 overflow-hidden rounded-xl border border-border">
              <Table aria-label="Сохранённые расчёты">
                <TableHeader className="bg-muted/50">
                  <TableRow>
                    <TableHead scope="col">Расчёт</TableHead>
                    <TableHead scope="col">Дата</TableHead>
                    <TableHead scope="col">Автор</TableHead>
                    <TableHead scope="col">Сценарий</TableHead>
                    <TableHead scope="col">Модель</TableHead>
                    <TableHead scope="col">GPU</TableHead>
                    <TableHead scope="col">Версия настроек</TableHead>
                    <TableHead scope="col" className="text-right">
                      TCO
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {current.history.content.map((item) => (
                    <TableRow key={item.id}>
                      <TableCell>
                        <Link
                          className="text-link hover:underline"
                          to={'/result?calculationId=' + item.id}
                          aria-label={'Открыть расчёт № ' + item.id}
                        >
                          № {item.id}
                        </Link>
                      </TableCell>
                      <TableCell>
                        <time dateTime={item.createdAt}>{formatDate(item.createdAt)}</time>
                      </TableCell>
                      <TableCell>{item.author || missing}</TableCell>
                      <TableCell>{scenarioLabel(item.scenario)}</TableCell>
                      <TableCell>{item.modelName || missing}</TableCell>
                      <TableCell>{item.gpuName || missing}</TableCell>
                      <TableCell>{versionLabel(item.settingsVersionId)}</TableCell>
                      <TableCell className="text-right tabular-nums">
                        {item.totalTcoRub == null ? missing : formatMoney(item.totalTcoRub)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          ) : (
            <p role="status" className="text-muted-foreground">
              Расчёты не найдены.
            </p>
          )}
          {(page > 0 || !current.history.last) && (
            <nav
              aria-label="Страницы истории расчётов"
              className="flex flex-wrap items-center justify-between gap-2"
            >
              <span className="text-sm text-muted-foreground">
                Страница {page + 1} из {current.history.totalPages}
              </span>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={page === 0}
                  onClick={() => goToPage(page - 1)}
                >
                  Назад
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={current.history.last}
                  onClick={() => goToPage(page + 1)}
                >
                  Вперёд
                </Button>
              </div>
            </nav>
          )}
        </>
      )}
    </section>
  );
}
