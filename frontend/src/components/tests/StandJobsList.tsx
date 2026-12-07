import { useEffect, useRef, useState } from 'react';
import { Link, useOutletContext } from 'react-router';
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

const pollIntervalMs = 10_000;
const statuses = {
  QUEUED: { label: 'В очереди', style: 'bg-secondary text-secondary-foreground' },
  RUNNING: { label: 'Выполняется', style: 'bg-blue-100 text-blue-900' },
  DONE: { label: 'Готово', style: 'bg-green-100 text-green-900' },
  FAILED: { label: 'Ошибка', style: 'bg-red-100 text-red-900' },
  CANCELLED: { label: 'Отменена', style: 'bg-secondary text-secondary-foreground' },
};
const headings = ['№', 'Модель', 'GPU', 'Нагрузка', 'Статус', 'Создана', 'Автор'];

function JobStatus({ status }: { status: StandJobStatus }) {
  const view = statuses[status];
  return (
    <Badge variant="secondary" className={view?.style}>
      {view?.label ?? status ?? '—'}
    </Badge>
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

function JobResult({
  job,
  cancelling,
  onCancel,
}: {
  job: StandJob;
  cancelling: boolean;
  onCancel?: (id: number) => void;
}) {
  const simulator = testSources.SIMULATOR;
  return (
    <div className="flex flex-col items-start gap-1">
      <JobStatus status={job.status} />
      {job.status === 'DONE' && job.testId != null && (
        <div className="flex flex-wrap items-center gap-1.5">
          <Link
            to={'/tests/' + encodeURIComponent(job.testId) + '?tab=jobs'}
            className="text-xs font-medium text-link hover:underline"
          >
            Тест №{job.testId}
          </Link>
          <Badge variant="outline" className={simulator.color}>
            {simulator.label}
          </Badge>
        </div>
      )}
      {job.status === 'FAILED' && job.error && (
        <p className="max-w-60 text-xs whitespace-normal text-destructive [overflow-wrap:anywhere]">
          {standJobError(job.error)}
        </p>
      )}
      {job.status === 'QUEUED' && onCancel && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => onCancel(job.id)}
          disabled={cancelling}
        >
          {cancelling ? 'Отменяем…' : 'Отменить'}
        </Button>
      )}
    </div>
  );
}

function loadLabel(load?: StandJob['load']) {
  const { inputTokens, outputTokens, concurrency, requestRate } = load ?? {};
  return (
    [
      inputTokens != null || outputTokens != null
        ? number(inputTokens) + ' → ' + number(outputTokens) + ' токенов'
        : null,
      concurrency != null ? number(concurrency) + ' сессий' : null,
      requestRate != null ? number(requestRate) + ' RPS' : null,
    ]
      .filter(Boolean)
      .join(' · ') || '—'
  );
}

export default function StandJobsList() {
  const canCancel = useOutletContext<AuthUser | undefined>()?.role === 'ADMIN';
  const [list, setList] = useState<{ jobs?: StandJob[]; error?: string } | null>(null);
  const [authors, setAuthors] = useState(new Map<number, string | null | undefined>());
  const [cancelling, setCancelling] = useState<number[]>([]);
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
        jobs: previous?.jobs?.map((job) => (job.id === id ? { ...job, status: 'CANCELLED' } : job)),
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

  return (
    <section aria-labelledby="stand-jobs-title" className="grid min-w-0 grid-cols-1 gap-4">
      <h1 id="stand-jobs-title" className="text-xl font-bold">
        Заявки на тест
      </h1>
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
            {list?.jobs?.length ? (
              list.jobs.map((job) => {
                const { variant, load, createdAt, calculationId } = job;
                const gpu = [
                  variant?.gpu?.name,
                  variant?.gpuCount != null ? '× ' + number(variant.gpuCount) : null,
                ]
                  .filter(Boolean)
                  .join(' ');
                const author = job.author || authors.get(calculationId ?? 0) || '—';
                return (
                  <TableRow key={job.id}>
                    <TableCell className="px-3 py-3 font-medium tabular-nums">{job.id}</TableCell>
                    <TableCell className="min-w-32 px-3 py-3 whitespace-normal">
                      {variant?.model?.name || '—'}
                    </TableCell>
                    <TableCell className="min-w-32 px-3 py-3 whitespace-normal">
                      {gpu || '—'}
                    </TableCell>
                    <TableCell className="min-w-36 px-3 py-3 whitespace-normal">
                      {loadLabel(load)}
                    </TableCell>
                    <TableCell className="px-3 py-3">
                      <JobResult
                        job={job}
                        cancelling={cancelling.includes(job.id)}
                        onCancel={canCancel ? cancel : undefined}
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
                      : 'Заявок пока нет'}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </section>
  );
}
