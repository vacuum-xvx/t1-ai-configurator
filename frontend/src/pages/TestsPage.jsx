import { useEffect, useState } from 'react';
import { Icon } from '@iconify/react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { api } from '@/api';
import CatalogImportDialog from '@/components/catalog/CatalogImportDialog';
import StandJobsList from '@/components/tests/StandJobsList';
import TestDetailsDialog from '@/components/tests/TestDetailsDialog';
import TestEntryDialog from '@/components/tests/TestEntryDialog';
import TestSourceBadge from '@/components/tests/TestSourceBadge';
import {
  formatTestDate,
  formatTestNumber as number,
  testDateInput,
  testSources,
} from '@/components/tests/testFields';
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

const importTypes = { tests: { label: 'Тесты скорости', importKey: 'tests' } };
const emptyFilters = {
  search: '',
  model: '',
  gpu: '',
  source: '',
  runtime: '',
  from: '',
  to: '',
};
const sourceOptions = Object.entries(testSources).map(([value, { label }]) => [value, label]);

const columns = [
  [
    'Модель',
    (test) => (
      <Link to={'/tests/' + test.id} className="font-medium text-link hover:underline">
        {test.modelName}
      </Link>
    ),
  ],
  ['GPU × карт', (test) => test.gpuName + ' × ' + number(test.gpuCount)],
  ['TP', (test) => number(test.tp)],
  ['Рантайм', (test) => [test.runtime, test.runtimeVersion].filter(Boolean).join(' ')],
  ['Точность весов / KV', (test) => test.weightsPrecision + ' / ' + test.kvPrecision],
  ['T_in / T_out', (test) => number(test.inputTokens) + ' / ' + number(test.outputTokens)],
  ['S', (test) => number(test.concurrency)],
  ['TTFT p99, мс', (test) => number(test.ttftP99Ms)],
  ['TPOT p99, мс', (test) => number(test.tpotP99Ms)],
  ['Throughput, ток/с', (test) => number(test.outputThroughput)],
  ['RPS', (test) => number(test.requestThroughput)],
  ['Тип источника', (test) => <TestSourceBadge source={test.sourceType} />],
  ['Дата', (test) => <time dateTime={test.measuredAt}>{formatTestDate(test.measuredAt)}</time>],
];

function sortedOptions(tests, getValue, getLabel = getValue) {
  const options = new Map();
  for (const test of tests) {
    const value = getValue(test);
    if (value != null && value !== '') options.set(String(value), getLabel(test));
  }
  return [...options].sort(([, first], [, second]) => first.localeCompare(second, 'ru'));
}

function TestFilter({ label, placeholder, value, onChange, options }) {
  return (
    <label className="flex min-w-0 flex-col gap-1 text-sm font-medium">
      {label}
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="h-10 w-full min-w-0 rounded-lg border border-input bg-background px-2.5"
      >
        <option value="">{placeholder}</option>
        {options.map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
    </label>
  );
}

function matchesFilters(test, filters, query) {
  if (filters.model && filters.model !== String(test.modelId)) return false;
  if (filters.gpu && filters.gpu !== String(test.gpuId)) return false;
  if (filters.source && filters.source !== test.sourceType) return false;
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
    testSources[test.sourceType]?.label,
    test.comment,
  ]
    .join(' ')
    .toLowerCase();
  return !query || text.includes(query);
}

function TestsCatalog({ testId }) {
  const navigate = useNavigate();
  const [list, setList] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const [filters, setFilters] = useState(emptyFilters);
  const [editor, setEditor] = useState(null);
  const [importOpen, setImportOpen] = useState(false);

  useEffect(() => {
    let active = true;
    api.getTests().then(
      (items) => {
        if (active) setList({ items });
      },
      (error) => {
        if (active) setList({ error: error.message });
      }
    );
    return () => {
      active = false;
    };
  }, [attempt]);

  function refreshTests() {
    setAttempt((previous) => previous + 1);
  }

  function setFilter(key, value) {
    setFilters((previous) => ({ ...previous, [key]: value }));
  }

  function onSaved(saved, edited) {
    setEditor(null);
    toast.success(edited ? 'Тест обновлён' : 'Тест добавлен');
    refreshTests();
    if (!edited) navigate('/tests/' + saved.id);
  }

  const tests = list?.items ?? [];
  const invalidPeriod = filters.from && filters.to && filters.from > filters.to;
  const query = filters.search.trim().toLowerCase();
  const filtered = invalidPeriod
    ? []
    : tests.filter((test) => matchesFilters(test, filters, query));

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-bold">Каталог тестов</h1>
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
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <TestFilter
            label="Модель"
            placeholder="Все модели"
            value={filters.model}
            onChange={(value) => setFilter('model', value)}
            options={sortedOptions(
              tests,
              (test) => test.modelId,
              (test) => test.modelName
            )}
          />
          <TestFilter
            label="GPU"
            placeholder="Все GPU"
            value={filters.gpu}
            onChange={(value) => setFilter('gpu', value)}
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
            <Button variant="ghost" onClick={() => setFilters(emptyFilters)}>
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
      <div className="overflow-hidden rounded-xl border border-border bg-background">
        <Table className="min-w-[1100px]">
          <TableHeader>
            <TableRow className="border-b border-navy hover:bg-transparent">
              {columns.map(([label]) => (
                <TableHead key={label} scope="col" className="px-3 py-3 font-bold text-brand">
                  {label}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {filtered.length === 0 && (
              <TableRow>
                <TableCell
                  colSpan={columns.length}
                  className="py-8 text-center text-muted-foreground"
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
            {filtered.map((test) => (
              <TableRow key={test.id}>
                {columns.map(([label, render]) => (
                  <TableCell key={label} className="px-3 py-3">
                    {render(test)}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      {testId && !editor && (
        <TestDetailsDialog
          key={testId}
          id={testId}
          onClose={() => navigate('/tests')}
          onEdit={(test) => setEditor({ test })}
        />
      )}
      {editor && (
        <TestEntryDialog test={editor.test} onClose={() => setEditor(null)} onSaved={onSaved} />
      )}
      {importOpen && (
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
  const tab = !testId && params.get('tab') === 'jobs' ? 'jobs' : 'catalog';
  const demo = params.get('demo') === '1';

  function changeTab(value) {
    if (testId && value === 'jobs') {
      navigate('/tests?tab=jobs');
      return;
    }

    setParams((previous) => {
      const next = new URLSearchParams(previous);
      if (value === 'jobs') {
        next.set('tab', 'jobs');
      } else {
        next.delete('tab');
        next.delete('demo');
      }
      return next;
    });
  }

  function toggleDemo() {
    setParams((previous) => {
      const next = new URLSearchParams(previous);
      if (demo) next.delete('demo');
      else next.set('demo', '1');
      return next;
    });
  }

  return (
    <Tabs value={tab} onValueChange={changeTab} className="min-w-0 gap-4 p-4 md:p-6">
      <TabsList aria-label="Разделы тестов">
        <TabsTrigger value="catalog">Каталог тестов</TabsTrigger>
        <TabsTrigger value="jobs">Заявки</TabsTrigger>
      </TabsList>
      <TabsContent value="catalog" className="min-w-0">
        <TestsCatalog testId={testId} />
      </TabsContent>
      <TabsContent value="jobs" className="min-w-0">
        <StandJobsList key={demo ? 'demo' : 'stand'} demo={demo} onToggleDemo={toggleDemo} />
      </TabsContent>
    </Tabs>
  );
}
