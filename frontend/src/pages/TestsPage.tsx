import { useEffect, useState, type ReactNode } from 'react';
import { Icon } from '@iconify/react';
import { Link, useNavigate, useOutletContext, useParams, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { api, type AuthUser } from '@/api';
import type { BenchmarkTest } from '@/api-types';
import CatalogImportDialog from '@/components/catalog/CatalogImportDialog';
import StandJobsList from '@/components/tests/StandJobsList';
import TestDetailsDialog from '@/components/tests/TestDetailsDialog';
import TestEntryDialog from '@/components/tests/TestEntryDialog';
import TestSourceBadge from '@/components/tests/TestSourceBadge';
import {
  formatTestDate,
  formatTestGpu,
  formatTestPrecisions,
  formatTestNumber as number,
  normalizeTestPrecision,
  testDateInput,
  testSourceMeta,
  testSources,
} from '@/components/tests/testFields';
import { displayText } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import PaginationBar from '@/components/ui/pagination-bar';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

const TESTS_PAGE_SIZE = 25;

const importTypes = { tests: { label: 'Тесты скорости', importKey: 'tests' } };
const emptyFilters = {
  search: '',
  source: '',
  runtime: '',
  from: '',
  to: '',
};
const urlFilterKeys = ['modelId', 'weightsPrecision', 'kvPrecision', 'gpuId'] as const;
type UrlFilter = (typeof urlFilterKeys)[number];
type TestFilters = typeof emptyFilters & Record<UrlFilter, string>;

const sourceOptions: [string, string][] = Object.entries(testSources).map(([value, { label }]) => [
  value,
  label,
]);

const columns: [string, (test: BenchmarkTest, search: string) => ReactNode][] = [
  [
    'Модель',
    (test, search) => (
      <Link
        to={{ pathname: '/tests/' + test.id, search }}
        className="font-medium text-link hover:underline"
      >
        {displayText(test.modelName) ?? 'Модель не указана'}
      </Link>
    ),
  ],
  ['GPU × карт', (test) => formatTestGpu(test.gpuName, test.gpuCount)],
  ['TP', (test) => number(test.tp)],
  [
    'Рантайм',
    (test) =>
      [displayText(test.runtime), displayText(test.runtimeVersion)].filter(Boolean).join(' ') ||
      '–',
  ],
  ['Точность весов / KV', (test) => formatTestPrecisions(test.weightsPrecision, test.kvPrecision)],
  [
    'Запрос / ответ, токенов',
    (test) => number(test.inputTokens) + ' / ' + number(test.outputTokens),
  ],
  ['Параллельно', (test) => number(test.concurrency)],
  ['TTFT p99, мс', (test) => number(test.ttftP99Ms)],
  ['TPOT p99, мс', (test) => number(test.tpotP99Ms)],
  ['Генерация, ток/с', (test) => number(test.outputThroughput)],
  ['RPS', (test) => number(test.requestThroughput)],
  ['Тип источника', (test) => <TestSourceBadge source={test.sourceType} />],
  [
    'Дата',
    (test) => (
      <time dateTime={test.measuredAt ?? undefined}>{formatTestDate(test.measuredAt)}</time>
    ),
  ],
];

function sortedOptions(
  tests: BenchmarkTest[],
  getValue: (test: BenchmarkTest) => string | number | null | undefined,
  getLabel = getValue
) {
  const options = new Map<string, string>();
  for (const test of tests) {
    const value = getValue(test);
    const label = displayText(getLabel(test));
    if (value != null && displayText(value) && label) options.set(String(value), label);
  }
  return [...options].sort(([, first], [, second]) => first.localeCompare(second, 'ru'));
}

function TestFilter({
  label,
  placeholder,
  value,
  onChange,
  options,
}: {
  label: string;
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
  options: [string, string][];
}) {
  return (
    <label className="flex min-w-0 flex-col gap-1 text-sm font-medium">
      {label}
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="h-10 w-full min-w-0 rounded-lg border border-input bg-background px-2.5"
      >
        <option value="">{placeholder}</option>
        {value && !options.some(([option]) => option === value) && (
          <option value={value}>{displayText(value) ?? 'Нет данных'}</option>
        )}
        {options.map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
    </label>
  );
}

function matchesFilters(test: BenchmarkTest, filters: TestFilters, query: string) {
  if (filters.modelId && filters.modelId !== String(test.modelId)) return false;
  if (
    filters.weightsPrecision &&
    normalizeTestPrecision(test.weightsPrecision) !== filters.weightsPrecision
  )
    return false;
  if (filters.kvPrecision && normalizeTestPrecision(test.kvPrecision) !== filters.kvPrecision)
    return false;
  if (filters.gpuId && filters.gpuId !== String(test.gpuId)) return false;
  if (filters.source && filters.source !== test.sourceType?.trim().toUpperCase()) return false;
  if (filters.runtime && filters.runtime !== test.runtime) return false;
  if (filters.from || filters.to) {
    const date = testDateInput(test.measuredAt).slice(0, 10);
    if (!date || (filters.from && date < filters.from) || (filters.to && date > filters.to)) {
      return false;
    }
  }
  const text = [
    test.modelName,
    test.gpuName,
    test.platformName,
    test.runtime,
    test.runtimeVersion,
    test.weightsPrecision,
    test.kvPrecision,
    testSourceMeta(test.sourceType)?.label,
    test.comment,
  ]
    .join(' ')
    .toLowerCase();
  return !query || text.includes(query);
}

function TestsCatalog({ testId }: { testId?: string }) {
  const canEditTests = useOutletContext<AuthUser | undefined>()?.role === 'ADMIN';
  const navigate = useNavigate();
  const [list, setList] = useState<{
    items?: BenchmarkTest[];
    error?: string;
    streaming?: boolean;
  } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [params, setParams] = useSearchParams();
  const [localFilters, setLocalFilters] = useState(emptyFilters);
  const filters: TestFilters = {
    ...localFilters,
    modelId: params.get('modelId') ?? '',
    gpuId: params.get('gpuId') ?? '',
    weightsPrecision: normalizeTestPrecision(params.get('weightsPrecision')),
    kvPrecision: normalizeTestPrecision(params.get('kvPrecision')),
  };
  const search = params.toString();
  const [page, setPage] = useState(1);
  const [editor, setEditor] = useState<{ test: BenchmarkTest | null } | null>(null);
  const [importOpen, setImportOpen] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    api
      .loadProgressive<BenchmarkTest>('tests', '/tests', {
        firstChunk: 40,
        nextChunk: 80,
        delayMs: 25,
        signal,
        forceRefresh: attempt > 0,
        onProgress: (items, done) => {
          if (!signal.aborted) setList({ items, streaming: !done });
        },
      })
      .catch((error: Error) => {
        if (!signal.aborted) setList({ error: error.message });
      });
    return () => {
      controller.abort();
    };
  }, [attempt]);

  function refreshTests() {
    setAttempt((previous) => previous + 1);
  }

  function setFilter(key: keyof typeof emptyFilters, value: string) {
    setLocalFilters((previous) => ({ ...previous, [key]: value }));
    setPage(1);
  }

  function setUrlFilter(key: UrlFilter, value: string) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
    setPage(1);
  }

  function resetFilters() {
    setLocalFilters(emptyFilters);
    const next = new URLSearchParams(params);
    for (const key of urlFilterKeys) next.delete(key);
    setParams(next, { replace: true });
    setPage(1);
  }

  function onSaved(saved: BenchmarkTest, edited: boolean) {
    setEditor(null);
    toast.success(edited ? 'Тест обновлён' : 'Тест добавлен');
    refreshTests();
    if (!edited) navigate({ pathname: '/tests/' + saved.id, search });
  }

  const tests = list?.items ?? [];
  const invalidPeriod = filters.from && filters.to && filters.from > filters.to;
  const query = filters.search.trim().toLowerCase();
  const filtered = invalidPeriod
    ? []
    : tests.filter((test) => matchesFilters(test, filters, query));
  // Тестов становится больше с каждым прогоном на стендах – показываем постранично
  const pageCount = Math.max(1, Math.ceil(filtered.length / TESTS_PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const pageTests = filtered.slice(
    (currentPage - 1) * TESTS_PAGE_SIZE,
    currentPage * TESTS_PAGE_SIZE
  );

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-baseline gap-2.5">
          <h1 className="text-xl font-bold">Каталог тестов</h1>
          {list?.streaming && (
            <span className="text-xs text-muted-foreground">догружаем в фоне…</span>
          )}
        </div>
        {canEditTests && (
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setImportOpen(true)}>
              <Icon icon="solar:upload-linear" />
              Импорт CSV
            </Button>
            <Button onClick={() => setEditor({ test: null })}>
              <Icon icon="solar:add-circle-linear" />
              Добавить тест
            </Button>
          </div>
        )}
      </div>

      <section
        aria-label="Поиск и фильтры"
        className="space-y-3 rounded-xl border border-border p-4"
      >
        <Input
          type="search"
          aria-label="Поиск тестов"
          placeholder="Поиск по модели, GPU, рантайму…"
          value={filters.search}
          onChange={(event) => setFilter('search', event.target.value)}
        />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          <TestFilter
            label="Модель"
            placeholder="Все модели"
            value={filters.modelId}
            onChange={(value) => setUrlFilter('modelId', value)}
            options={sortedOptions(
              tests,
              (test) => test.modelId,
              (test) => test.modelName
            )}
          />
          <TestFilter
            label="Точность весов"
            placeholder="Все форматы весов"
            value={filters.weightsPrecision}
            onChange={(value) => setUrlFilter('weightsPrecision', value)}
            options={sortedOptions(tests, (test) => normalizeTestPrecision(test.weightsPrecision))}
          />
          <TestFilter
            label="Точность KV-кэша"
            placeholder="Все форматы KV-кэша"
            value={filters.kvPrecision}
            onChange={(value) => setUrlFilter('kvPrecision', value)}
            options={sortedOptions(tests, (test) => normalizeTestPrecision(test.kvPrecision))}
          />
          <TestFilter
            label="GPU"
            placeholder="Все GPU"
            value={filters.gpuId}
            onChange={(value) => setUrlFilter('gpuId', value)}
            options={sortedOptions(
              tests,
              (test) => test.gpuId,
              (test) => test.gpuName
            )}
          />
          <TestFilter
            label="Тип источника"
            placeholder="Все источники"
            value={filters.source}
            onChange={(value) => setFilter('source', value)}
            options={sourceOptions}
          />
          <TestFilter
            label="Рантайм"
            placeholder="Все рантаймы"
            value={filters.runtime}
            onChange={(value) => setFilter('runtime', value)}
            options={sortedOptions(tests, (test) => test.runtime)}
          />
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-sm font-medium">
            Дата с
            <Input
              type="date"
              value={filters.from}
              onChange={(event) => setFilter('from', event.target.value)}
              aria-invalid={!!invalidPeriod}
            />
          </label>
          <label className="flex flex-col gap-1 text-sm font-medium">
            Дата по
            <Input
              type="date"
              value={filters.to}
              onChange={(event) => setFilter('to', event.target.value)}
              aria-invalid={!!invalidPeriod}
            />
          </label>
          {Object.values(filters).some(Boolean) && (
            <Button variant="ghost" onClick={resetFilters}>
              Сбросить фильтры
            </Button>
          )}
        </div>
        {invalidPeriod && (
          <p role="alert" className="text-sm text-destructive">
            Дата начала позже даты окончания.
          </p>
        )}
      </section>

      {list?.error && (
        <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-destructive">
          Не удалось загрузить тесты. {list.error}
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              setList(null);
              refreshTests();
            }}
          >
            Повторить
          </Button>
        </div>
      )}
      <div className="@container min-w-0 rounded-xl border border-border bg-background">
        <Table
          aria-label="Каталог тестов"
          role="table"
          className="block @min-[980px]:table @min-[980px]:text-xs"
        >
          <TableHeader
            role="rowgroup"
            className="sr-only @min-[980px]:not-sr-only @min-[980px]:table-header-group"
          >
            <TableRow role="row" className="border-b border-navy hover:bg-transparent">
              {columns.map(([label]) => (
                <TableHead
                  key={label}
                  role="columnheader"
                  scope="col"
                  className="px-2 py-2 font-bold whitespace-normal text-brand [overflow-wrap:anywhere]"
                >
                  {label}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody role="rowgroup" className="block @min-[980px]:table-row-group">
            {filtered.length === 0 && (
              <TableRow role="row" className="block @min-[980px]:table-row">
                <TableCell
                  role="cell"
                  colSpan={columns.length}
                  className="block py-8 text-center whitespace-normal text-muted-foreground @min-[980px]:table-cell"
                >
                  {!list
                    ? 'Загрузка…'
                    : list.error
                      ? 'Тесты недоступны'
                      : invalidPeriod
                        ? 'Укажите корректный период'
                        : tests.length
                          ? 'Тесты по этим фильтрам не найдены'
                          : 'В каталоге пока нет тестов'}
                </TableCell>
              </TableRow>
            )}
            {pageTests.map((test) => (
              <TableRow
                key={test.id}
                role="row"
                className="grid grid-cols-2 gap-x-4 gap-y-3 p-3 @min-[980px]:table-row @min-[980px]:p-0"
              >
                {columns.map(([label, render], index) => (
                  <TableCell
                    key={label}
                    role="cell"
                    className={
                      'block min-w-0 p-0 whitespace-normal [overflow-wrap:anywhere] ' +
                      '@min-[980px]:table-cell @min-[980px]:px-2 @min-[980px]:py-3 ' +
                      '[&_[data-slot=badge]]:h-auto [&_[data-slot=badge]]:max-w-full [&_[data-slot=badge]]:whitespace-normal ' +
                      (index === 0 ? 'col-span-2' : '')
                    }
                  >
                    <span
                      aria-hidden="true"
                      className="block text-xs text-muted-foreground @min-[980px]:hidden"
                    >
                      {label}
                    </span>
                    {render(test, search)}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <PaginationBar
        page={currentPage}
        pageSize={TESTS_PAGE_SIZE}
        total={filtered.length}
        onPageChange={setPage}
      />

      {testId && !(canEditTests && editor) && (
        <TestDetailsDialog
          key={testId}
          id={testId}
          onClose={() => navigate({ pathname: '/tests', search })}
          onEdit={canEditTests ? (test) => setEditor({ test }) : undefined}
        />
      )}
      {canEditTests && editor && (
        <TestEntryDialog test={editor.test} onClose={() => setEditor(null)} onSaved={onSaved} />
      )}
      {canEditTests && importOpen && (
        <CatalogImportDialog
          types={importTypes}
          initialType="tests"
          onImported={refreshTests}
          onClose={() => setImportOpen(false)}
        />
      )}
    </div>
  );
}

export default function TestsPage() {
  const { testId } = useParams();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'jobs' ? 'jobs' : 'catalog';

  function changeTab(value: string) {
    if (testId) {
      navigate(value === 'jobs' ? '/tests?tab=jobs' : '/tests');
      return;
    }

    setParams((previous) => {
      const next = new URLSearchParams(previous);
      if (value === 'jobs') {
        next.set('tab', 'jobs');
      } else {
        next.delete('tab');
      }
      return next;
    });
  }

  return (
    <Tabs value={tab} onValueChange={changeTab} className="min-w-0 flex-col gap-4 p-4 md:p-6">
      <TabsList variant="segmented" aria-label="Разделы тестов">
        <TabsTrigger value="catalog">Каталог тестов</TabsTrigger>
        <TabsTrigger value="jobs">Заявки</TabsTrigger>
      </TabsList>
      <TabsContent value="catalog" className="min-w-0">
        <TestsCatalog testId={testId} />
      </TabsContent>
      <TabsContent value="jobs" className="min-w-0">
        <StandJobsList />
        {testId && (
          <TestDetailsDialog
            key={testId}
            id={testId}
            onClose={() => navigate('/tests?tab=jobs', { replace: true })}
          />
        )}
      </TabsContent>
    </Tabs>
  );
}
