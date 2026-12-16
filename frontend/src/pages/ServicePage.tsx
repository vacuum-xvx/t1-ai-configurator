import { useState, type ReactNode } from 'react';
import { Link, useOutletContext } from 'react-router';
import { Icon } from '@iconify/react';
import { toast } from 'sonner';
import type { AuthUser } from '@/api';
import { standStatusMeta } from '@/components/stands/standUtils';
import type { Stand, StandJob } from '@/api-types';
import { Button } from '@/components/ui/button';
import { priceFeed } from '@/lib/priceFeed';
import { activeJobs, refreshService, useService } from '@/lib/serviceHealth';
import { cn } from '@/lib/utils';
import ProblemDetail from '@/components/ui/ProblemDetail';
import { markProblemRead, problemSignature, useReadNotifications } from '@/lib/notificationsRead';
import { ChevronRight } from 'lucide-react';

const jobStatus: Record<string, string> = {
  QUEUED: 'в очереди',
  ASSIGNED: 'назначена',
  RUNNING: 'идёт',
  CANCELLING: 'отменяется',
};

const time = (value: string | null | undefined) =>
  value
    ? new Date(value).toLocaleString('ru-RU', {
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      })
    : '–';

function status(stand: Stand, workerCount?: number) {
  if (!stand.acceptingJobs) return { label: 'На паузе', dotClassName: 'bg-amber-500' };
  if (stand.runningJobsCount) return { label: 'Занят', dotClassName: 'bg-primary' };
  if (
    stand.status === 'ONLINE' &&
    !stand.cleanupRequired &&
    !stand.gpuBusyReason &&
    !stand.availableExecutors?.includes('AGENT') &&
    workerCount === 0
  )
    return { label: 'Воркер недоступен', dotClassName: 'bg-amber-500' };
  return standStatusMeta(stand);
}

function JobRow({
  job,
  stands,
  workerCount,
}: {
  job: StandJob;
  stands: Stand[] | null;
  workerCount?: number;
}) {
  const plan = job.clusterPlan;
  const members = plan?.nodes.map((n) => stands?.find((s) => s.id === n.standId)) ?? [];
  const paused = members.filter((s) => s && !s.acceptingJobs).length;
  const detail =
    job.status === 'QUEUED'
      ? paused
        ? 'На паузе ' + paused + ' из ' + members.length + ' узлов'
        : job.routingReason
      : job.progressStage;
  return (
    <li className="py-3 text-sm first:pt-0 last:pb-0">
      <details className="group">
        <summary className="cursor-pointer list-none [&::-webkit-details-marker]:hidden">
          <div className="flex items-center gap-2">
            <ChevronRight className="size-4 shrink-0 text-muted-foreground group-open:rotate-90" />
            <strong className="font-medium break-words min-w-0 flex-1">
              №{job.id} · {job.variant.model.name ?? 'Модель'}
            </strong>
            <span
              className={cn(
                'rounded-md border px-2 py-0.5 text-xs shrink-0',
                job.status === 'QUEUED'
                  ? 'border-amber-400 text-amber-800'
                  : 'border-primary/40 text-primary'
              )}
            >
              {jobStatus[job.status] ?? job.status}
              {job.progressPct != null && job.status === 'RUNNING' && ' ' + job.progressPct + '%'}
            </span>
          </div>
          {detail && (
            <p className="mt-1 pl-6 text-xs text-muted-foreground break-words">{detail}</p>
          )}
        </summary>
        <div className="text-muted-foreground text-xs mt-3 pl-6">
          {job.variant.gpuCount} × {job.variant.gpu.name ?? 'GPU'} ·{' '}
          {plan
            ? plan.name + ' · TP ' + job.variant.tp + ' × PP ' + members.length
            : (job.stand?.name ?? job.targetStand?.name ?? 'Подбор стенда')}
        </div>
        {plan && (
          <div className="grid gap-2 text-xs pl-6 mt-2">
            {members.map((s, i) => (
              <div
                key={plan.nodes[i].standId}
                className="flex items-center justify-between gap-2 flex-wrap"
              >
                <span>{s?.name ?? 'Стенд №' + plan.nodes[i].standId}</span>
                <span className="text-muted-foreground">
                  {i === 0 ? 'Головной' : 'Рабочий'}
                  {s ? ' · ' + status(s, workerCount).label : ''}
                </span>
              </div>
            ))}
          </div>
        )}
      </details>
    </li>
  );
}

// В сводке – по 5 строк, остальное в полном списке (там поиск и страницы)
const PREVIEW = 5;

function More({ count, to }: { count: number; to: string }) {
  if (count <= 0) return null;
  return (
    <Link to={to} className="mt-2 block text-sm text-link hover:underline">
      Ещё {count}
    </Link>
  );
}

function Card({
  title,
  icon,
  action,
  children,
}: {
  title: string;
  icon: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="min-w-0 rounded-2xl border bg-background p-5 sm:p-6">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Icon icon={icon} className="size-5 text-muted-foreground" aria-hidden />
        <h2 className="font-semibold">{title}</h2>
        <div className="ml-auto">{action}</div>
      </div>
      {children}
    </section>
  );
}

/** «Сервис»: что сломано и что в работе – стенды, очередь тестов, исполнители, прайсы. Без квот. */
export default function ServicePage() {
  const admin = useOutletContext<AuthUser | undefined>()?.role === 'ADMIN';
  const service = useService();
  const read = useReadNotifications();
  const [refreshing, setRefreshing] = useState(false);

  if (!service) return <p className="p-6">Проверяем сервис…</p>;
  const { problems, stands, jobs, workers, prices, pricesError } = service;
  const queue = activeJobs(jobs);
  return (
    <div className="mx-auto grid w-full max-w-6xl gap-5 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold tracking-tight">Сервис</h1>
        <span className="text-sm text-muted-foreground">
          Обновлено {new Date(service.loadedAt).toLocaleTimeString('ru-RU')}
        </span>
      </div>

      <Card
        title="Что требует внимания"
        icon="solar:danger-triangle-linear"
        action={
          <Button variant="outline" size="sm" onClick={() => void refreshService()}>
            Обновить
          </Button>
        }
      >
        {problems.length === 0 ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <span className="size-2 rounded-full bg-emerald-500" aria-hidden />
            Всё работает
          </p>
        ) : (
          <ul className="divide-y max-h-52 overflow-y-auto overscroll-contain pr-1">
            {problems.map((problem) => {
              // «Прочитано» общее с колокольчиком: открыли причину здесь – там тоже прочитано
              const isRead = read.has(problemSignature(problem));
              return (
                <li
                  key={problem.key}
                  className={cn(
                    'flex items-start flex-wrap gap-3 py-1.5 text-sm',
                    isRead && 'opacity-60'
                  )}
                >
                  <span
                    className={cn(
                      'mt-1.5 size-2.5 shrink-0 rounded-full',
                      isRead
                        ? 'bg-slate-300'
                        : problem.level === 'error'
                          ? 'bg-rose-500'
                          : 'bg-amber-500'
                    )}
                    aria-hidden
                  />
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{problem.title}</p>
                    {problem.key !== 'workers' && problem.detail && (
                      <ProblemDetail
                        text={problem.detail}
                        className="text-sm"
                        onExpand={() => markProblemRead(problem, problems)}
                      />
                    )}
                  </div>
                  {problem.key === 'workers' && admin && (
                    <details className="text-xs">
                      <summary
                        className="text-link cursor-pointer"
                        onClick={() => markProblemRead(problem, problems)}
                      >
                        Как запустить
                      </summary>
                      <code className="mt-2 block rounded-md bg-muted p-2 break-all">
                        docker compose up -d benchmark-worker
                      </code>
                    </details>
                  )}
                  {problem.to !== '/service' && (
                    <Link
                      to={problem.to}
                      onClick={() => markProblemRead(problem, problems)}
                      className="text-sm text-link hover:underline"
                    >
                      Открыть
                    </Link>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card
          title="Заявки"
          icon="solar:stopwatch-linear"
          action={
            <Link to="/tests?tab=jobs" className="text-sm text-link hover:underline">
              Все заявки
            </Link>
          }
        >
          {queue.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {jobs ? 'Активных заявок нет.' : 'Заявки недоступны.'}
            </p>
          ) : (
            <>
              <ul className="divide-y">
                {queue.slice(0, PREVIEW).map((job) => (
                  <JobRow workerCount={workers?.online} key={job.id} job={job} stands={stands} />
                ))}
              </ul>
              <More count={queue.length - PREVIEW} to="/tests?tab=jobs" />
            </>
          )}
        </Card>

        <Card
          title="Стенды"
          icon="solar:server-square-linear"
          action={
            <Link to="/stands" className="text-sm text-link hover:underline">
              Все стенды {stands && '(' + stands.length + ')'}
            </Link>
          }
        >
          {!stands?.length ? (
            <p className="text-sm text-muted-foreground">
              {stands ? 'Стенды не подключены.' : 'Сведения о стендах недоступны.'}
            </p>
          ) : (
            <>
              <ul className="divide-y">
                {stands.slice(0, PREVIEW).map((stand) => (
                  <li key={stand.id} className="flex items-center gap-3 py-2.5 text-sm">
                    <span
                      aria-hidden
                      className={cn(
                        'size-2 rounded-full shrink-0',
                        status(stand, workers?.online).dotClassName
                      )}
                    />
                    <span className="min-w-0 flex-1 truncate font-medium">{stand.name}</span>
                    <span
                      className="text-muted-foreground text-xs"
                      title={
                        stand.lastSeenAt
                          ? 'Последний сигнал – ' + time(stand.lastSeenAt)
                          : undefined
                      }
                    >
                      {status(stand, workers?.online).label}
                    </span>
                  </li>
                ))}
              </ul>
              <More count={stands.length - PREVIEW} to="/stands" />
            </>
          )}
        </Card>
      </div>
      <Card
        title="Прайсы поставщиков"
        icon="solar:tag-price-linear"
        action={
          admin && (
            <Button
              size="sm"
              variant="outline"
              disabled={refreshing || prices?.running}
              onClick={async () => {
                setRefreshing(true);
                try {
                  await priceFeed.refresh();
                  toast.success('Обновление цен запущено');
                  await refreshService();
                } catch (cause) {
                  toast.error((cause as Error).message || 'Не удалось запустить');
                } finally {
                  setRefreshing(false);
                }
              }}
            >
              Обновить сейчас
            </Button>
          )
        }
      >
        {pricesError ? (
          <p className="text-sm text-destructive-text">{pricesError}</p>
        ) : (
          <ul className="divide-y max-h-52 overflow-y-auto overscroll-contain pr-1">
            {(prices?.sources ?? []).map((source) => (
              <li key={source.name} className="flex items-center gap-3 py-2.5 text-sm">
                <span
                  className={cn(
                    'size-2.5 rounded-full',
                    source.error ? 'bg-rose-500' : 'bg-emerald-500'
                  )}
                  aria-hidden
                />
                <span className="min-w-0 flex-1 font-medium">{source.title ?? source.name}</span>
                <span className="text-muted-foreground tabular-nums">
                  Позиций – {source.items} · {time(source.fetchedAt)}
                </span>
              </li>
            ))}
            {prices?.nextRunAt && (
              <li className="pt-2.5 text-xs text-muted-foreground">
                Следующее обновление – {time(prices.nextRunAt)}
              </li>
            )}
          </ul>
        )}
      </Card>
    </div>
  );
}
