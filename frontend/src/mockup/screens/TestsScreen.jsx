// Экран «Тесты скорости»:
// - Каталог бенчмарков с поиском, комбобоксами и пагинацией
// - Лаконичная таблица «Заявки на стенд» без перегруза: в строке только №, Модель и GPU, Статус и Действия;
//   дополнительные сведения (нагрузка, автор, время создания и 3 реальных этапа прогона с секундами) — в раскрытии строки + по кнопке «Ход теста»!
// - Пагинация и поиск в заявках на стенд, колокольчик уведомления по умолчанию выключен.
import { Fragment, useEffect, useState } from 'react';
import { Icon } from '@iconify/react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Field, FieldLabel } from '@/components/ui/field';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Choice } from '../components/Fields';
import { Panel } from '../components/Panel';
import { Bell } from '../components/Bell';
import { RequestBadge, SourceBadge } from '../components/Badges';
import { Hint } from '../components/Hint';
import { FavoriteStar } from '../components/FavoriteStar';
import { rankStands } from './stands/routing';
import { ModelLogo } from '../components/ModelLogo';
import { GpuVendorLogo } from '../components/VendorLogo';
import { PaginationBar } from '../components/PaginationBar';
import { useMockup } from '../store/MockupContext';
import { allowNotify } from '../notify';
import { terms } from '../data/terms';
import { filters } from '../data/tests';
import { go } from '../useHashRoute';
import { num } from '../format';

const head = 'text-xs font-semibold text-muted-foreground py-3 px-3.5';

// Три реально замеряемые фазы жизненного цикла заявки в текущем стеке
const STAND_MEASURED_STEPS = [
  {
    key: 'queue',
    title: 'Ожидание агента в очереди',
    detail: 'Разница меток БД: job.startedAt − job.createdAt.',
    doneSec: '6,2 с',
  },
  {
    key: 'bench',
    title: 'Нагрузочный прогон на стенде',
    detail:
      'Измеренная длительность прогона metrics.durationS (включая прогрев и замер перцентилей TTFT / TPOT / ITL).',
    doneSec: '34,8 с',
  },
  {
    key: 'save',
    title: 'Сохранение результата в каталог тестов',
    detail: 'Ответ бэкенда на POST /api/stand/jobs/{id}/result и запись карточки теста.',
    doneSec: '0,2 с',
  },
];

function StandStepsList({ job, tick = 0, compact = false }) {
  const liveQueueSec = (2.0 + tick * 0.5).toFixed(1).replace('.', ',');
  const liveBenchSec = (8.5 + tick * 0.5).toFixed(1).replace('.', ',');

  return (
    <ol
      className={`flex flex-col divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white overflow-hidden ${
        compact ? 'text-sm' : ''
      }`}
    >
      {STAND_MEASURED_STEPS.map((s, idx) => {
        let state = 'pending';
        if (job.status === 'done') state = 'done';
        else if (job.status === 'queued') state = idx === 0 ? 'running' : 'pending';
        else if (job.status === 'running') {
          if (idx === 0) state = 'done';
          else if (idx === 1) state = 'running';
        } else if (job.status === 'error') {
          if (idx === 0) state = 'done';
          else if (idx === 1) state = 'error';
        }

        const rightLabel =
          state === 'done'
            ? s.doneSec
            : state === 'running'
              ? `${idx === 0 ? liveQueueSec : liveBenchSec} с…`
              : state === 'error'
                ? job.note || 'ошибка'
                : '—';

        return (
          <li
            key={s.key}
            className={`flex items-center justify-between gap-4 ${
              compact ? 'px-4 py-2.5' : 'px-5 py-4'
            }`}
          >
            <div className="flex items-center gap-3 min-w-0">
              {state === 'done' && (
                <Icon
                  icon="solar:check-circle-bold"
                  className={`${compact ? 'text-lg' : 'text-xl'} text-emerald-600 shrink-0`}
                />
              )}
              {state === 'running' && (
                <span className="size-4.5 rounded-full border-2 border-sky-600 border-t-transparent animate-spin shrink-0" />
              )}
              {state === 'error' && (
                <Icon
                  icon="solar:close-circle-bold"
                  className={`${compact ? 'text-lg' : 'text-xl'} text-rose-600 shrink-0`}
                />
              )}
              {state === 'pending' && (
                <span className="size-4.5 rounded-full border border-slate-200 shrink-0" />
              )}

              <span
                className={`${compact ? 'text-sm' : 'text-base'} truncate ${
                  state === 'pending' ? 'text-slate-400' : 'font-medium text-slate-900'
                }`}
              >
                {s.title}
              </span>
              <Hint>{s.detail}</Hint>
            </div>

            <span
              className={`text-xs sm:text-sm tabular-nums shrink-0 font-semibold ${
                state === 'done'
                  ? 'text-emerald-700'
                  : state === 'running'
                    ? 'text-sky-700'
                    : state === 'error'
                      ? 'text-rose-700'
                      : 'text-slate-400'
              }`}
            >
              {rightLabel}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function StandJobProgressDialog({ job, onClose }) {
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!job || (job.status !== 'running' && job.status !== 'queued')) return;
    const t = setInterval(() => setTick((s) => s + 1), 500);
    return () => clearInterval(t);
  }, [job]);

  if (!job) return null;

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent onOpenAutoFocus={(e) => e.preventDefault()} className="sm:max-w-[680px] gap-5">
        <DialogHeader className="gap-1.5 pr-8">
          <div className="flex items-center gap-3">
            <ModelLogo name={job.target} size={36} />
            <DialogTitle className="text-lg font-bold leading-snug">
              Заявка № {job.id} · {job.target}
            </DialogTitle>
          </div>
          <div className="flex items-center justify-between text-sm text-muted-foreground pt-1">
            <span>
              {String(job.load).replace('→', '/')} · {job.author}
            </span>
            <RequestBadge status={job.status} note={job.note} />
          </div>
        </DialogHeader>

        <StandStepsList job={job} tick={tick} />

        <DialogFooter className="sm:justify-between">
          <span className="text-sm text-muted-foreground tabular-nums">
            {job.status === 'done' ? 'Суммарное время: 41,2 с' : `Создана: ${job.created}`}
          </span>
          <div className="flex items-center gap-2">
            {job.status === 'done' && job.link && (
              <Button
                className="rounded-lg h-9 px-4"
                onClick={() => {
                  onClose();
                  go(job.link);
                }}
              >
                Открыть отчёт
              </Button>
            )}
            <Button variant="outline" className="rounded-lg h-9 px-4" onClick={onClose}>
              Закрыть
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function TestDetailView({ test }) {
  return (
    <div className="mockup-fade-up flex flex-col gap-5">
      <a
        href="#/tests"
        className="inline-flex items-center gap-1 text-link font-medium w-fit hover:underline underline-offset-4 text-sm"
      >
        <Icon icon="solar:alt-arrow-left-linear" />К каталогу тестов
      </a>
      <Panel>
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div className="flex flex-wrap items-center gap-3">
            <ModelLogo name={test.title} size={38} />
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl font-bold">Тест № {test.id}</h1>
                <SourceBadge source={test.sourceType || 'sim'} />
              </div>
              <div className="text-sm text-muted-foreground mt-0.5">{test.title}</div>
            </div>
          </div>
          {test.simConfig && (
            <span className="text-xs text-muted-foreground inline-flex items-center gap-1">
              Профиль стенда <Hint>{test.simConfig}</Hint>
            </span>
          )}
        </div>

        <dl className="grid grid-cols-2 md:grid-cols-5 gap-3">
          {test.params.map(([k, v]) => (
            <div key={k} className="bg-[#edf3fa] rounded-xl p-3 min-w-0">
              <dt className="text-xs text-slate-500">{k}</dt>
              <dd className="font-bold tabular-nums text-slate-900 truncate mt-0.5">{v}</dd>
            </div>
          ))}
        </dl>
      </Panel>

      <Panel title="Перцентили задержек">
        <div className="border border-border rounded-xl overflow-hidden max-w-2xl">
          <Table>
            <TableHeader>
              <TableRow className="bg-slate-50 hover:bg-slate-50 border-b border-border">
                <TableHead className={head}>Метрика</TableHead>
                <TableHead className={`${head} text-right`}>p50</TableHead>
                <TableHead className={`${head} text-right`}>p90</TableHead>
                <TableHead className={`${head} text-right`}>p99</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {test.percentiles.map((p) => (
                <TableRow key={p.metric}>
                  <TableCell className="px-3.5 font-semibold">{p.metric}</TableCell>
                  <TableCell className="px-3.5 text-right tabular">
                    {p.p50} {p.unit}
                  </TableCell>
                  <TableCell className="px-3.5 text-right tabular">
                    {p.p90} {p.unit}
                  </TableCell>
                  <TableCell className="px-3.5 text-right tabular font-bold">
                    {p.p99} {p.unit}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </Panel>

      <Panel title="Команда воспроизведения">
        <pre className="pleasant-code rounded-xl border border-slate-200 bg-[#F8FAFC] text-slate-800 p-4 text-[13px] leading-relaxed whitespace-pre-wrap break-all">
          {test.command}
        </pre>
      </Panel>
    </div>
  );
}

// Какие стенды могут выполнить заявку и какой её заберёт (правила — в stands/routing.js)
function RequestCandidates({ request, stands, users, requests }) {
  const authorId = request.authorId ?? users.find((u) => u.name === request.author)?.id;
  const ranked = rankStands(stands, request, authorId, requests);
  const ok = ranked.filter((x) => x.ok);
  const rejected = ranked.filter((x) => !x.ok);
  const done = ['done', 'error', 'cancelled'].includes(request.status);
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs">
      <span className="text-slate-600 inline-flex items-center gap-1">
        {done ? 'Могли выполнить' : 'Могут выполнить'}
        <Hint>
          Заявку видят только агенты, у которых есть доступ к автору, нужный GPU, достаточно карт и
          модель. Из них заявку заберёт наименее загруженный; реальный GPU важнее симулятора.
        </Hint>
      </span>
      {ok.length === 0 && (
        <span className="text-rose-700 font-medium">нет подходящего стенда — заявка ждёт</span>
      )}
      {ok.map((x, i) => (
        <span
          key={x.stand.id}
          title={x.reason}
          className={`inline-flex items-center gap-1 h-6 px-2 rounded-md font-medium ${
            i === 0 && !done
              ? 'bg-emerald-50 text-emerald-800'
              : 'bg-white border border-slate-200 text-slate-700'
          }`}
        >
          {x.stand.name.split(' · ')[0]}
          <span className="text-slate-400 font-normal">
            · {x.simulated ? 'симулятор' : `в работе ${x.load}`}
          </span>
          {i === 0 && !done && <span>· заберёт</span>}
        </span>
      ))}
      {rejected.length > 0 && (
        <span className="text-slate-400 inline-flex items-center gap-1">
          не подходят: {rejected.length}
          <Hint>
            {rejected.map((x) => `${x.stand.name.split(' · ')[0]} — ${x.reason}`).join('; ')}
          </Hint>
        </span>
      )}
    </div>
  );
}

export default function TestsScreen({ param }) {
  const {
    testsList,
    setTestsList,
    standRequests,
    setStandRequests,
    testDetailsMap,
    testsGpuPreFilter,
    setTestsGpuPreFilter,
    can,
    pushNotification,
    stands,
    users,
  } = useMockup();

  const initialMatchedGpu = testsGpuPreFilter
    ? filters.gpus.find((g) => g === testsGpuPreFilter || testsGpuPreFilter.includes(g)) || null
    : null;

  const [activeTab, setActiveTab] = useState(() => (param === 'requests' ? 'requests' : 'catalog'));
  const [query, setQuery] = useState(() =>
    testsGpuPreFilter && !initialMatchedGpu ? testsGpuPreFilter : ''
  );
  const [modelFilter, setModelFilter] = useState(filters.models[0]);
  const [gpuFilter, setGpuFilter] = useState(() => initialMatchedGpu || filters.gpus[0]);
  const [sourceFilter, setSourceFilter] = useState(filters.sources[0]);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(6);

  // Поиск, пагинация и раскрытие строк для вкладки «Заявки на стенд»
  const [reqQuery, setReqQuery] = useState('');
  const [reqPage, setReqPage] = useState(1);
  const [reqPageSize, setReqPageSize] = useState(6);
  const [openReqId, setOpenReqId] = useState(null);

  const [addingOpen, setAddingOpen] = useState(false);
  const [inspectingJobId, setInspectingJobId] = useState(null);

  useEffect(() => {
    if (testsGpuPreFilter) {
      setTestsGpuPreFilter(null);
    }
  }, [testsGpuPreFilter, setTestsGpuPreFilter]);

  const canDelete = can('tests.delete');
  const canImport = can('catalog.import');

  if (param && param !== 'requests' && testDetailsMap[param]) {
    return <TestDetailView test={testDetailsMap[param]} />;
  }

  const inspectingJob = standRequests.find((r) => r.id === inspectingJobId) || null;

  const filteredTests = testsList.filter((t) => {
    const q = query.trim().toLowerCase();
    const matchSearch =
      !q ||
      t.model.toLowerCase().includes(q) ||
      t.gpu.toLowerCase().includes(q) ||
      t.runtime.toLowerCase().includes(q);
    const matchModel =
      modelFilter === filters.models[0] || t.model.includes(modelFilter.split(' ')[0]);
    const matchGpu = gpuFilter === filters.gpus[0] || t.gpu.includes(gpuFilter);
    const matchSource =
      sourceFilter === filters.sources[0] ||
      (sourceFilter === 'Симулятор' ? t.source === 'sim' : t.source === 'open');
    return matchSearch && matchModel && matchGpu && matchSource;
  });

  const safePage = Math.min(page, Math.max(1, Math.ceil(filteredTests.length / pageSize)));
  const pagedTests = filteredTests.slice((safePage - 1) * pageSize, safePage * pageSize);

  const filteredRequests = standRequests.filter((r) => {
    const q = reqQuery.trim().toLowerCase();
    return (
      !q ||
      r.target.toLowerCase().includes(q) ||
      String(r.id).includes(q) ||
      r.author.toLowerCase().includes(q)
    );
  });
  const safeReqPage = Math.min(
    reqPage,
    Math.max(1, Math.ceil(filteredRequests.length / reqPageSize))
  );
  const pagedRequests = filteredRequests.slice(
    (safeReqPage - 1) * reqPageSize,
    safeReqPage * reqPageSize
  );

  const handleAddTest = (e) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const nextId = testsList.reduce((m, t) => Math.max(m, t.id), 30) + 1;
    const item = {
      id: nextId,
      model: String(fd.get('model') || 'Llama 3.3 70B'),
      gpu: String(fd.get('gpu') || '2 карты H200'),
      tp: 2,
      runtime: 'vLLM 0.11',
      precision: String(fd.get('precision') || 'BF16'),
      tokens: '2000 / 500',
      s: Number(fd.get('s') || 16),
      ttft: Number(fd.get('ttft') || 180),
      tpot: Number(fd.get('tpot') || 20),
      throughput: 800,
      rps: Number(fd.get('rps') || 1.6),
      source: 'open',
      date: new Date().toLocaleDateString('ru-RU'),
    };
    setTestsList((prev) => [item, ...prev]);
    setAddingOpen(false);
    pushNotification({
      title: `Добавлен бенчмарк № ${nextId}`,
      body: `${item.model} на ${item.gpu}`,
      kind: 'success',
    });
  };

  const effectiveTab = param === 'requests' ? 'requests' : activeTab;

  return (
    <div className="mockup-fade-up">
      <Tabs
        value={effectiveTab}
        onValueChange={(v) => {
          setActiveTab(v);
          if (v === 'requests') go('tests/requests');
          else go('tests');
        }}
        className="flex flex-col gap-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <TabsList>
            <TabsTrigger value="catalog">
              Каталог тестов
              <span className="ml-1 text-xs text-muted-foreground tabular">{testsList.length}</span>
            </TabsTrigger>
            <TabsTrigger value="requests">
              Заявки на стенд
              <span className="ml-1 text-xs text-muted-foreground tabular">
                {standRequests.length}
              </span>
            </TabsTrigger>
          </TabsList>

          {effectiveTab === 'requests' ? (
            <div className="relative w-64">
              <Icon
                icon="solar:magnifer-linear"
                className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                placeholder="Поиск по № или модели…"
                value={reqQuery}
                onChange={(e) => {
                  setReqQuery(e.target.value);
                  setReqPage(1);
                }}
                className="pl-9 h-9 text-sm rounded-lg focus-visible:ring-0 focus-visible:border-foreground"
              />
            </div>
          ) : (
            canImport && (
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  className="h-9 rounded-lg"
                  onClick={() =>
                    pushNotification({
                      title: 'Импорт tests.csv завершён',
                      body: 'Загружены эталонные прогоны vLLM',
                      kind: 'success',
                    })
                  }
                >
                  <Icon icon="solar:upload-linear" />
                  CSV
                </Button>
                <Button size="sm" className="h-9 rounded-lg" onClick={() => setAddingOpen(true)}>
                  <Icon icon="solar:add-circle-linear" />
                  Добавить тест
                </Button>
              </div>
            )
          )}
        </div>

        <TabsContent value="catalog" className="flex flex-col gap-3 mt-0">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            <div className="relative">
              <Icon
                icon="solar:magnifer-linear"
                className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                placeholder="Поиск по модели или GPU…"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPage(1);
                }}
                className="pl-9 h-10 text-sm rounded-lg focus-visible:ring-0 focus-visible:border-foreground"
              />
            </div>
            <Choice
              id="tf-model"
              options={filters.models}
              value={modelFilter}
              renderPrefix={(val) =>
                val === filters.models[0] ? null : <ModelLogo name={val} size={18} />
              }
              onChange={(v) => {
                setModelFilter(v);
                setPage(1);
              }}
            />
            <Choice
              id="tf-gpu"
              iconKind="gpu"
              options={filters.gpus}
              value={gpuFilter}
              onChange={(v) => {
                setGpuFilter(v);
                setPage(1);
              }}
            />
            <Choice
              id="tf-source"
              options={filters.sources}
              value={sourceFilter}
              onChange={(v) => {
                setSourceFilter(v);
                setPage(1);
              }}
            />
          </div>

          <div className="border border-border rounded-2xl overflow-x-auto bg-background">
            <Table>
              <TableHeader>
                <TableRow className="bg-slate-50 hover:bg-slate-50 border-b border-border">
                  <TableHead className={head}>Модель</TableHead>
                  <TableHead className={head}>GPU</TableHead>
                  <TableHead className={head}>Точность</TableHead>
                  <TableHead className={`${head} text-right`}>Токены</TableHead>
                  <TableHead className={`${head} text-right`}>
                    Сессий <Hint>{terms.testS}</Hint>
                  </TableHead>
                  <TableHead className={`${head} text-right`}>TTFT p99</TableHead>
                  <TableHead className={`${head} text-right`}>TPOT p99</TableHead>
                  <TableHead className={`${head} text-right`}>RPS</TableHead>
                  <TableHead className={head}>Источник</TableHead>
                  {canDelete && <TableHead className="px-2" />}
                </TableRow>
              </TableHeader>
              <TableBody>
                {pagedTests.map((t) => (
                  <TableRow
                    key={t.id}
                    onClick={t.link ? () => go(t.link) : undefined}
                    className={t.link ? 'cursor-pointer hover:bg-slate-50/70' : ''}
                  >
                    <TableCell className="px-3.5 py-3">
                      <div className="flex items-center gap-2">
                        <FavoriteStar kind="tests" id={t.id} label={`${t.model} · ${t.gpu}`} />
                        <ModelLogo name={t.model} size={26} />
                        <span
                          className={`font-semibold ${
                            t.link ? 'text-link hover:underline underline-offset-4' : ''
                          }`}
                        >
                          {t.model}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell className="px-3.5 py-3">
                      <div className="flex items-center gap-2">
                        <GpuVendorLogo vendorOrName={t.gpu} size={22} />
                        <span>{t.gpu}</span>
                      </div>
                    </TableCell>
                    <TableCell className="px-3.5 py-3">{t.precision}</TableCell>
                    <TableCell className="px-3.5 py-3 text-right tabular">
                      {String(t.tokens).replace('→', '/')}
                    </TableCell>
                    <TableCell className="px-3.5 py-3 text-right tabular">{t.s}</TableCell>
                    <TableCell className="px-3.5 py-3 text-right tabular">{t.ttft} мс</TableCell>
                    <TableCell className="px-3.5 py-3 text-right tabular font-semibold">
                      {t.tpot} мс
                    </TableCell>
                    <TableCell className="px-3.5 py-3 text-right tabular">
                      {t.rps == null ? (
                        <span className="text-muted-foreground">—</span>
                      ) : (
                        num(t.rps, 1)
                      )}
                    </TableCell>
                    <TableCell className="px-3.5 py-3">
                      <SourceBadge source={t.source} />
                    </TableCell>
                    {canDelete && (
                      <TableCell
                        className="px-2 py-3 text-right"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Удалить тест № ${t.id}`}
                          onClick={() => {
                            setTestsList((prev) => prev.filter((x) => x.id !== t.id));
                            pushNotification({
                              title: `Тест № ${t.id} удалён`,
                              body: `${t.model} · ${t.gpu}`,
                              kind: 'info',
                            });
                          }}
                        >
                          <Icon icon="solar:trash-bin-trash-linear" />
                        </Button>
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          <PaginationBar
            page={safePage}
            pageSize={pageSize}
            total={filteredTests.length}
            onPageChange={setPage}
            onPageSizeChange={setPageSize}
            pageSizes={[6, 12, 24]}
          />
        </TabsContent>

        {/* Чистая таблица заявок без информационного перегруза: нагрузка, автор, время и этапы убраны в раскрытие */}
        <TabsContent value="requests" className="flex flex-col gap-3 mt-0">
          <div className="border border-border rounded-2xl overflow-x-auto bg-background">
            <Table>
              <TableHeader>
                <TableRow className="bg-slate-50 hover:bg-slate-50 border-b border-border">
                  <TableHead className={`${head} w-20`}>№</TableHead>
                  <TableHead className={head}>Модель и конфигурация GPU</TableHead>
                  <TableHead className={`${head} w-48`}>
                    Статус <Hint>{terms.agent}</Hint>
                  </TableHead>
                  <TableHead className={`${head} text-right w-56`}>Действия</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pagedRequests.map((r) => {
                  const isOpen = openReqId === r.id;
                  return (
                    <Fragment key={r.id}>
                      <TableRow
                        onClick={() => setOpenReqId(isOpen ? null : r.id)}
                        className="cursor-pointer hover:bg-slate-50/70"
                      >
                        <TableCell className="px-3.5 py-3.5 tabular font-semibold text-slate-600">
                          <span className="inline-flex items-center gap-1.5">
                            <Icon
                              icon="solar:alt-arrow-right-linear"
                              className={`text-xs text-slate-400 transition-transform ${
                                isOpen ? 'rotate-90 text-slate-900' : ''
                              }`}
                            />
                            № {r.id}
                          </span>
                        </TableCell>
                        <TableCell className="px-3.5 py-3.5">
                          <div className="flex items-center gap-2.5">
                            <ModelLogo name={r.target} size={26} />
                            <span className="font-semibold text-slate-900">{r.target}</span>
                          </div>
                        </TableCell>
                        <TableCell className="px-3.5 py-3.5">
                          <RequestBadge status={r.status} note={r.note} />
                        </TableCell>
                        <TableCell
                          className="px-3.5 py-3.5 text-right whitespace-nowrap"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-grid grid-cols-[32px_auto_76px] items-center justify-end gap-1.5">
                            <div className="flex justify-end">
                              {['queued', 'running'].includes(r.status) && (
                                <Bell
                                  on={Boolean(r.watch)}
                                  onClick={async () => {
                                    if (!r.watch) await allowNotify();
                                    setStandRequests((list) =>
                                      list.map((x) =>
                                        x.id === r.id ? { ...x, watch: !x.watch } : x
                                      )
                                    );
                                  }}
                                />
                              )}
                            </div>

                            <Button
                              variant="outline"
                              size="sm"
                              className="h-8 px-3 text-xs rounded-lg hover:border-foreground"
                              onClick={() => setInspectingJobId(r.id)}
                            >
                              Ход теста
                            </Button>

                            <div className="flex justify-end">
                              {r.status === 'queued' ? (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="h-8 px-2.5 text-xs text-muted-foreground hover:text-rose-700"
                                  onClick={() =>
                                    setStandRequests((list) =>
                                      list.map((x) =>
                                        x.id === r.id
                                          ? { ...x, status: 'cancelled', action: undefined }
                                          : x
                                      )
                                    )
                                  }
                                >
                                  Отменить
                                </Button>
                              ) : r.action === 'open' && r.link ? (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="h-8 px-2.5 text-xs text-link font-semibold hover:underline"
                                  onClick={() => go(r.link)}
                                >
                                  Отчёт
                                </Button>
                              ) : null}
                            </div>
                          </div>
                        </TableCell>
                      </TableRow>

                      {/* Раскрытие строки: нагрузка, автор, время создания и 3 реальных шага прогона */}
                      {isOpen && (
                        <TableRow className="bg-slate-50/60 hover:bg-slate-50/60">
                          <TableCell colSpan={4} className="px-6 py-4 whitespace-normal">
                            <div className="flex flex-col gap-3">
                              <div className="flex flex-wrap items-center gap-x-6 gap-y-1 text-xs text-slate-600 tabular-nums">
                                <span>
                                  Профиль нагрузки:{' '}
                                  <b className="text-slate-900">
                                    {String(r.load).replace('→', '/')}
                                  </b>
                                </span>
                                <span>
                                  Создана: <b className="text-slate-900">{r.created}</b>
                                </span>
                                <span>
                                  Автор: <b className="text-slate-900">{r.author}</b>
                                </span>
                                {r.standName && (
                                  <span>
                                    Стенд: <b className="text-slate-900">{r.standName}</b>
                                  </span>
                                )}
                              </div>
                              <RequestCandidates
                                request={r}
                                stands={stands}
                                users={users}
                                requests={standRequests}
                              />
                              <StandStepsList job={r} compact />
                            </div>
                          </TableCell>
                        </TableRow>
                      )}
                    </Fragment>
                  );
                })}
              </TableBody>
            </Table>
          </div>

          <PaginationBar
            page={safeReqPage}
            pageSize={reqPageSize}
            total={filteredRequests.length}
            onPageChange={setReqPage}
            onPageSizeChange={setReqPageSize}
            pageSizes={[6, 12, 24]}
          />
        </TabsContent>
      </Tabs>

      <StandJobProgressDialog job={inspectingJob} onClose={() => setInspectingJobId(null)} />

      {addingOpen && (
        <Dialog open onOpenChange={(o) => !o && setAddingOpen(false)}>
          <DialogContent onOpenAutoFocus={(e) => e.preventDefault()} className="sm:max-w-[560px]">
            <DialogHeader>
              <DialogTitle>Добавить результат бенчмарка</DialogTitle>
            </DialogHeader>
            <form id="add-bench-form" onSubmit={handleAddTest} className="grid grid-cols-2 gap-3">
              <Field className="col-span-2">
                <FieldLabel htmlFor="b-model">Модель</FieldLabel>
                <Input
                  id="b-model"
                  name="model"
                  defaultValue="DeepSeek-R1 Distill Qwen 32B"
                  required
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="b-gpu">Конфигурация GPU</FieldLabel>
                <Input id="b-gpu" name="gpu" defaultValue="2 карты H200" required />
              </Field>
              <Field>
                <FieldLabel htmlFor="b-prec">Точность</FieldLabel>
                <Input id="b-prec" name="precision" defaultValue="FP8" required />
              </Field>
              <Field>
                <FieldLabel htmlFor="b-ttft">TTFT p99, мс</FieldLabel>
                <Input id="b-ttft" name="ttft" type="number" defaultValue="140" required />
              </Field>
              <Field>
                <FieldLabel htmlFor="b-tpot">TPOT p99, мс</FieldLabel>
                <Input id="b-tpot" name="tpot" type="number" defaultValue="16" required />
              </Field>
              <Field>
                <FieldLabel htmlFor="b-s">Сессий S</FieldLabel>
                <Input id="b-s" name="s" type="number" defaultValue="32" required />
              </Field>
              <Field>
                <FieldLabel htmlFor="b-rps">RPS</FieldLabel>
                <Input id="b-rps" name="rps" defaultValue="2.4" required />
              </Field>
            </form>
            <DialogFooter>
              <Button variant="outline" className="rounded-lg" onClick={() => setAddingOpen(false)}>
                Отмена
              </Button>
              <Button type="submit" form="add-bench-form" className="rounded-lg">
                Сохранить
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
