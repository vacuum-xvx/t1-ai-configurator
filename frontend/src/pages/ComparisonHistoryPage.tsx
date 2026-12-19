import { useEffect, useState, type FormEvent } from 'react';
import { Link, useOutletContext, useSearchParams } from 'react-router';
import { Link2Off } from 'lucide-react';
import { toast } from 'sonner';
import { api, getApiError, type AuthUser } from '@/api';
import type { CalculationComparison, SettingsVersionSummary } from '@/api-types';
import HistoryPagination from '@/components/HistoryPagination';
import { configurationLabel } from '@/components/result/result-data';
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

const pageSize = 20;
import { displayText } from '@/lib/utils';

const dateFormat = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'short', timeStyle: 'short' });
const missing = 'нет данных';

function formatDate(value: string | null) {
  const date = new Date(value ?? '');
  return Number.isNaN(date.getTime()) ? missing : dateFormat.format(date);
}

async function searchComparisons(search: string, versionId: string, signal: AbortSignal) {
  const items: CalculationComparison[] = [];
  let page = 0;
  let last = false;

  while (!last) {
    const response = await api.getComparisonHistory(page, 100, signal);
    for (const comparison of response.items) {
      const { author, variantA, variantB } = comparison;
      const variants = [variantA, variantB];
      const matchesVersion =
        !versionId || variants.some((variant) => String(variant.settingsVersionId) === versionId);
      const matchesText =
        !search ||
        [author, ...variants.flatMap((variant) => [variant.modelName, configurationLabel(variant)])]
          .filter(Boolean)
          .some((value) => value?.toLocaleLowerCase('ru-RU').includes(search));
      if (matchesVersion && matchesText) items.push(comparison);
    }
    last = response.last;
    page += 1;
  }

  return { items, totalPages: Math.ceil(items.length / pageSize) };
}

type LoadState =
  | { key: string; items: CalculationComparison[]; totalPages: number }
  | { key: string; error: string };

export default function ComparisonHistoryPage() {
  const { role } = useOutletContext<AuthUser>();
  const [params, setParams] = useSearchParams();
  const [state, setState] = useState<LoadState | null>(null);
  const [versions, setVersions] = useState<SettingsVersionSummary[]>([]);
  const [attempt, setAttempt] = useState(0);
  const [closing, setClosing] = useState<number | null>(null);

  /** Закрыть доступ по ссылке: старая ссылка перестанет открываться. */
  async function closeAccess(id: number) {
    setClosing(id);
    try {
      await api.unshareComparison(id);
      setState((prev) =>
        prev && 'items' in prev
          ? {
              ...prev,
              items: prev.items.map((item) =>
                item.id === id ? { ...item, shareToken: null } : item
              ),
            }
          : prev
      );
      toast.success('Доступ по ссылке закрыт');
    } catch (cause) {
      toast.error(getApiError(cause).message || 'Не удалось закрыть доступ.');
    } finally {
      setClosing(null);
    }
  }

  const search = params.get('search')?.trim() ?? '';
  const versionId = params.get('settingsVersionId') ?? '';
  const searchKey = search.toLocaleLowerCase('ru-RU');
  const versionKey = /^[1-9]\d*$/.test(versionId) ? versionId : '';
  const pageParam = params.get('page') ?? '';
  const page = /^\d{1,9}$/.test(pageParam) ? Number(pageParam) : 0;
  const filtered = Boolean(searchKey || versionKey);
  const requestKey = new URLSearchParams(
    filtered ? { search: searchKey, settingsVersionId: versionKey } : { page: String(page) }
  ).toString();
  const current = state?.key === requestKey ? state : null;
  const versionNumbers = new Map(versions.map(({ id, versionNumber }) => [id, versionNumber]));
  const versionOptions = versions.map(({ id, versionNumber }) => ({
    value: String(id),
    label: '№ ' + versionNumber,
  }));
  if (versionId && !versionNumbers.has(Number(versionId))) {
    versionOptions.unshift({ value: versionId, label: 'ID ' + versionId });
  }

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const query = new URLSearchParams(requestKey);
    const pageValue = query.get('page');
    const pending =
      pageValue === null
        ? searchComparisons(query.get('search') ?? '', query.get('settingsVersionId') ?? '', signal)
        : api.getComparisonHistory(Number(pageValue), pageSize, signal);

    pending.then(
      ({ items, totalPages }) => {
        if (!signal.aborted) setState({ key: requestKey, items, totalPages });
      },
      (cause: unknown) => {
        if (!signal.aborted) {
          setState({
            key: requestKey,
            error: getApiError(cause).message || 'Не удалось загрузить сохранённые сравнения.',
          });
        }
      }
    );

    return () => controller.abort();
  }, [requestKey, attempt]);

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
    for (const name of ['search', 'settingsVersionId']) {
      const value = String(fields.get(name) ?? '').trim();
      if (value) next.set(name, value);
    }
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

  const items =
    current && 'items' in current
      ? filtered
        ? current.items.slice(page * pageSize, (page + 1) * pageSize)
        : current.items
      : [];

  return (
    <section className="mx-auto grid w-full min-w-0 max-w-[1440px] gap-5 p-4 md:p-6">
      <h1 className="text-xl font-bold">Сохранённые сравнения</h1>
      <form
        key={params.toString()}
        onSubmit={applyFilters}
        className="space-y-3 rounded-xl border border-border p-4"
      >
        <div className="grid gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          <div className="grid min-w-0 gap-2">
            <Label htmlFor="comparison-search">Поиск</Label>
            <Input
              id="comparison-search"
              name="search"
              type="search"
              defaultValue={search}
              placeholder="GPU, сборка, модель или автор"
            />
          </div>
          <div className="grid min-w-0 gap-2">
            <Label htmlFor="comparison-version">Версия настроек</Label>
            <select
              id="comparison-version"
              name="settingsVersionId"
              defaultValue={versionId}
              className="h-10 w-full rounded-lg border border-input bg-background px-2.5 text-sm focus-visible:outline-ring"
            >
              <option value="">Все версии</option>
              {versionOptions.map(({ value, label }) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="submit">Применить фильтры</Button>
          <Button
            type="button"
            variant="outline"
            onClick={(event) => {
              event.currentTarget.form?.reset();
              setParams({});
            }}
          >
            Сбросить
          </Button>
        </div>
      </form>

      {!current ? (
        <p role="status">Загружаем сохранённые сравнения…</p>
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
          {items.length > 0 ? (
            <div className="min-w-0 overflow-hidden rounded-xl border border-border">
              <Table aria-label="Сохранённые сравнения">
                <TableHeader className="bg-muted/50">
                  <TableRow>
                    <TableHead scope="col">Дата</TableHead>
                    <TableHead scope="col">Автор</TableHead>
                    <TableHead scope="col">Вариант A</TableHead>
                    <TableHead scope="col">Вариант B</TableHead>
                    <TableHead scope="col">Версия настроек</TableHead>
                    <TableHead scope="col" className="text-right">
                      Действия
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {items.map(({ id, createdAt, author, variantA, variantB, shareToken }) => (
                    <TableRow key={id}>
                      <TableCell>
                        <time dateTime={createdAt}>{formatDate(createdAt)}</time>
                      </TableCell>
                      <TableCell>{displayText(author) ?? missing}</TableCell>
                      {[variantA, variantB].map((variant, index) => (
                        <TableCell key={index} className="min-w-48 max-w-80 whitespace-normal">
                          <p>{configurationLabel(variant) || missing}</p>
                          {displayText(variant.modelName) && (
                            <p className="text-xs text-muted-foreground">{variant.modelName}</p>
                          )}
                        </TableCell>
                      ))}
                      <TableCell>
                        {variantA.settingsVersionId === variantB.settingsVersionId ? (
                          versionLabel(variantA.settingsVersionId)
                        ) : (
                          <>
                            <div>A: {versionLabel(variantA.settingsVersionId)}</div>
                            <div>B: {versionLabel(variantB.settingsVersionId)}</div>
                          </>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex flex-wrap items-center justify-end gap-2">
                          {shareToken && role !== 'DEMO' && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              disabled={closing === id}
                              onClick={() => void closeAccess(id)}
                              aria-label={'Закрыть доступ по ссылке к сравнению № ' + id}
                              title="Закрыть доступ: сейчас открывается по ссылке без входа"
                            >
                              <Link2Off aria-hidden="true" />
                            </Button>
                          )}
                          <Button variant="outline" asChild>
                            <Link
                              to={'/compare/' + id}
                              target="_blank"
                              rel="noopener noreferrer"
                              aria-label={'Открыть сравнение № ' + id + ' в новой вкладке'}
                            >
                              Открыть
                            </Link>
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          ) : (
            <p role="status" className="text-muted-foreground">
              Сравнения не найдены.
            </p>
          )}
          <HistoryPagination
            label="Страницы истории сравнений"
            page={page}
            totalPages={current.totalPages}
            goToPage={goToPage}
          />
        </>
      )}
    </section>
  );
}
