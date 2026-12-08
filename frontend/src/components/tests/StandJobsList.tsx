import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useOutletContext, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { api, getApiError, type AuthUser } from '@/api';
import type { StandJob, StandJobStatus } from '@/api-types';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { formatTestDate, formatTestNumber as number, testSources } from './testFields';
import StandRoutingDialog from '@/components/stands/StandRoutingDialog';
import ErrorText from '@/components/stands/ErrorText';
import { Input } from '@/components/ui/input';
import PaginationBar from '@/components/ui/pagination-bar';

const PAGE_SIZE = 20;

const pollIntervalMs = 10_000;
const statuses: Record<StandJobStatus, { label: string; style: string }> = {
  QUEUED: { label: 'В очереди', style: 'bg-secondary text-secondary-foreground' },
  ASSIGNED: { label: 'Назначена', style: 'bg-indigo-100 text-indigo-900' },
  RUNNING: { label: 'Выполняется', style: 'bg-blue-100 text-blue-900' },
  CANCELLING: { label: 'Остановка…', style: 'bg-amber-100 text-amber-900' },
  DONE: { label: 'Готово', style: 'bg-green-100 text-green-900' },
  FAILED: { label: 'Ошибка', style: 'bg-red-100 text-red-900' },
  CANCELLED: { label: 'Отменена', style: 'bg-secondary text-secondary-foreground' },
};
const headings = [
  '№',
  'Модель',
  'GPU',
  'Нагрузка',
  'Стенд',
  'Статус',
  'Результат',
  'Создана',
  'Автор',
];

function standLabel(job: StandJob) {
  if (job.stand?.name) return job.stand.name;
  if (job.status === 'QUEUED' && job.targetStand?.name) return 'цель: ' + job.targetStand.name;
  return 'Общий пул';
}

function JobStatus({ status }: { status: StandJobStatus }) {
  const view = statuses[status];
  return (
    <Badge variant="secondary" className={view?.style}>
      {view?.label ?? status ?? '–'}
    </Badge>
  );
}

function JobStatusCell({ job }: { job: StandJob }) {
  return (
    <div className="flex flex-col items-start gap-1">
      <div className="flex flex-wrap items-center gap-1.5">
        <JobStatus status={job.status} />
        {job.assignedExecutor && (
          <Badge variant="outline" className="text-[11px]">
            {job.assignedExecutor === 'HTTP_API'
              ? 'API'
              : job.assignedExecutor === 'SSH'
                ? 'SSH'
                : 'Агент'}
          </Badge>
        )}
      </div>
      {(job.status === 'ASSIGNED' || job.status === 'RUNNING' || job.status === 'CANCELLING') &&
        job.progressStage && (
          <span className="text-xs text-muted-foreground">
            {job.progressStage}
            {job.progressPct != null ? ` · ${job.progressPct}%` : ''}
          </span>
        )}
      {job.status === 'QUEUED' && job.routingReason && (
        <span className="max-w-64 text-xs whitespace-normal text-muted-foreground">
          {job.routingReason}
        </span>
      )}
    </div>
  );
}

function standJobError(message: string) {
  const match = /^модель не разв[её]рнута на стенде(?:\s*:\s*(.*))?$/i.exec(message.trim());
  if (!match) return message;

  const hfId = match[1]?.trim();
  if (hfId !== undefined && (!hfId || /^(none|null|undefined)$/i.test(hfId))) {
    return 'У модели не указан ID на Hugging Face. После его добавления в каталог создайте заявку заново.';
  }

  return 'Модель не развёрнута на стенде.';
}

function JobOutcomeCell({
  job,
  cancelling,
  onCancel,
  onInspectRouting,
}: {
  job: StandJob;
  cancelling: boolean;
  /** Нет – отменять нельзя (заявки отменяет только администратор). */
  onCancel?: (id: number) => void;
  onInspectRouting: (id: number) => void;
}) {
  const source = testSources[job.sourceType ?? 'SIMULATOR'] ?? testSources.SIMULATOR;
  const active = job.status === 'QUEUED' || job.status === 'ASSIGNED' || job.status === 'RUNNING';

  if (job.status === 'DONE' && job.testId != null) {
    return (
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
        <Link
          to={'/tests/' + encodeURIComponent(job.testId) + '?tab=jobs'}
          className="inline-flex items-center gap-1 font-semibold text-link hover:underline"
        >
          Тест №{job.testId}
        </Link>
        <span className="text-muted-foreground">· {source.label}</span>
      </div>
    );
  }

  if (job.status === 'FAILED' && job.error) {
    return <ErrorText error={standJobError(job.error)} className="max-w-60 whitespace-normal" />;
  }

  if (active) {
    return (
      <div className="flex flex-wrap items-center gap-1.5">
        {job.status === 'QUEUED' && (
          <Button
            type="button"
            variant="secondary"
            size="xs"
            onClick={() => onInspectRouting(job.id)}
          >
            Почему ждёт?
          </Button>
        )}
        {onCancel && (
          <Button
            type="button"
            variant="outline"
            size="xs"
            onClick={() => onCancel(job.id)}
            disabled={cancelling}
          >
            {cancelling ? 'Отменяем…' : 'Отменить'}
          </Button>
        )}
      </div>
    );
  }

  return <span className="text-xs text-muted-foreground">–</span>;
}

function loadLabel(load?: StandJob['load']) {
  const { inputTokens, outputTokens, concurrency, requestRate } = load ?? {};
  return (
    [
      inputTokens != null || outputTokens != null
        ? number(inputTokens) + ' / ' + number(outputTokens) + ' ток.'
        : null,
      concurrency != null ? number(concurrency) + ' сессий' : null,
      requestRate != null ? number(requestRate) + ' RPS' : null,
    ]
      .filter(Boolean)
      .join(' · ') || '–'
  );
}

export default function StandJobsList() {
  const canCancel = useOutletContext<AuthUser | undefined>()?.role === 'ADMIN';
  const [list, setList] = useState<{ jobs?: StandJob[]; error?: string } | null>(null);
  const [authors, setAuthors] = useState(new Map<number, string | null | undefined>());
  const [cancelling, setCancelling] = useState<number[]>([]);
  const [routingJobId, setRoutingJobId] = useState<number | null>(null);
  const [searchParams] = useSearchParams();
  // ?q= – переход из карточки стенда: «Все заявки стенда»
  const [query, setQuery] = useState(() => searchParams.get('q') ?? '');
  const [page, setPage] = useState(1);
  const pendingCancellations = useRef(new Set<number>());
  const revision = useRef(0);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const requestedAuthors = new Set<number>();
    let refreshing = false;

    function loadAuthors(jobs: StandJob[]) {
      for (const { author, calculationId } of jobs) {
        if (author || calculationId == null || requestedAuthors.has(calculationId)) continue;

        requestedAuthors.add(calculationId);
        api.getCalculation(calculationId, signal).then(
          (calculation) => {
            if (!signal.aborted) {
              setAuthors((previous) => new Map(previous).set(calculationId, calculation?.author));
            }
          },
          () => requestedAuthors.delete(calculationId)
        );
      }
    }

    async function refresh() {
      if (refreshing) return;
      refreshing = true;
      const requestRevision = revision.current;
      try {
        const jobs = await api.getStandJobs(signal);
        if (!signal.aborted && requestRevision === revision.current) {
          setList({ jobs });
          loadAuthors(jobs);
        }
      } catch (cause) {
        const error = getApiError(cause);
        if (!signal.aborted && requestRevision === revision.current) {
          setList((previous) => ({
            ...previous,
            error: error.message || 'Не удалось загрузить заявки',
          }));
        }
      } finally {
        refreshing = false;
      }
    }

    refresh();
    const timer = setInterval(refresh, pollIntervalMs);
    return () => {
      clearInterval(timer);
      controller.abort();
    };
  }, []);

  async function cancel(id: number) {
    if (!canCancel || pendingCancellations.current.has(id)) return;

    pendingCancellations.current.add(id);
    setCancelling((current) => [...current, id]);
    try {
      await api.cancelStandJob(id);

      revision.current += 1;
      setList((previous) => ({
        ...previous,
        jobs: previous?.jobs?.map((job) =>
          job.id === id
            ? {
                ...job,
                status: job.status === 'RUNNING' ? 'CANCELLING' : 'CANCELLED',
              }
            : job
        ),
      }));
      toast.success('Заявка №' + id + ' отменена');
    } catch (cause) {
      const error = getApiError(cause);
      toast.error(error.message || 'Не удалось отменить заявку');
    } finally {
      pendingCancellations.current.delete(id);
      setCancelling((current) => current.filter((pendingId) => pendingId !== id));
    }
  }

  const filteredJobs = useMemo(() => {
    const q = query.trim().toLowerCase();
    const jobs = list?.jobs ?? [];
    if (!q) return jobs;
    return jobs.filter((job) =>
      [
        String(job.id),
        job.variant?.model?.name,
        job.variant?.gpu?.name,
        job.stand?.name,
        job.targetStand?.name,
        job.author,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }, [list, query]);
  const pageCount = Math.max(1, Math.ceil(filteredJobs.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const pageJobs = filteredJobs.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  return (
    <section aria-labelledby="stand-jobs-title" className="grid min-w-0 grid-cols-1 gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 id="stand-jobs-title" className="text-xl font-bold">
          Заявки на тест
        </h1>
        {((list?.jobs?.length ?? 0) > PAGE_SIZE || query !== '') && (
          <Input
            type="search"
            aria-label="Поиск заявок"
            placeholder="№, модель, GPU, стенд или автор"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setPage(1);
            }}
            className="w-full sm:max-w-xs"
          />
        )}
      </div>
      {list?.error && (
        <p
          role="alert"
          className="rounded-lg border border-destructive/30 px-3 py-2 text-sm text-destructive"
        >
          {list.error}
        </p>
      )}
      <div className="min-w-0 overflow-hidden rounded-xl border border-border bg-background">
        <Table aria-labelledby="stand-jobs-title">
          <TableHeader>
            <TableRow className="border-b border-navy hover:bg-transparent">
              {headings.map((label) => (
                <TableHead key={label} scope="col" className="px-3 py-3 font-bold text-brand">
                  {label}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {pageJobs.length ? (
              pageJobs.map((job) => {
                const { variant, load, createdAt, calculationId } = job;
                const gpu = [
                  variant?.gpu?.name,
                  variant?.gpuCount != null ? '× ' + number(variant.gpuCount) : null,
                ]
                  .filter(Boolean)
                  .join(' ');
                const author = job.author || authors.get(calculationId ?? 0) || '–';
                return (
                  <TableRow key={job.id}>
                    <TableCell className="px-3 py-3 font-medium tabular-nums">{job.id}</TableCell>
                    <TableCell className="min-w-32 px-3 py-3 whitespace-normal">
                      {variant?.model?.name || '–'}
                    </TableCell>
                    <TableCell className="min-w-32 px-3 py-3 whitespace-normal">
                      {gpu || '–'}
                    </TableCell>
                    <TableCell className="min-w-36 px-3 py-3 whitespace-normal tabular-nums">
                      {loadLabel(load)}
                    </TableCell>
                    <TableCell className="min-w-32 px-3 py-3 whitespace-normal">
                      {standLabel(job)}
                    </TableCell>
                    <TableCell className="px-3 py-3">
                      <JobStatusCell job={job} />
                    </TableCell>
                    <TableCell className="px-3 py-3">
                      <JobOutcomeCell
                        job={job}
                        cancelling={cancelling.includes(job.id)}
                        onCancel={canCancel ? cancel : undefined}
                        onInspectRouting={setRoutingJobId}
                      />
                    </TableCell>
                    <TableCell className="px-3 py-3 tabular-nums">
                      <time dateTime={createdAt}>{formatTestDate(createdAt, true)}</time>
                    </TableCell>
                    <TableCell className="px-3 py-3">{author}</TableCell>
                  </TableRow>
                );
              })
            ) : (
              <TableRow>
                <TableCell
                  colSpan={headings.length}
                  className="py-8 text-center text-muted-foreground"
                >
                  {!list
                    ? 'Загрузка…'
                    : list.error
                      ? 'Список заявок недоступен'
                      : query.trim()
                        ? 'По запросу ничего не найдено'
                        : 'Заявок пока нет'}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      <PaginationBar
        page={currentPage}
        pageSize={PAGE_SIZE}
        total={filteredJobs.length}
        onPageChange={setPage}
      />
      <StandRoutingDialog jobId={routingJobId} onClose={() => setRoutingJobId(null)} />
    </section>
  );
}
