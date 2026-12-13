import { useState, type ReactNode } from 'react';
import { Link, useOutletContext } from 'react-router';
import { Icon } from '@iconify/react';
import { toast } from 'sonner';
import type { AuthUser } from '@/api';
import StatusDot from '@/components/stands/StatusDot';
import { Button } from '@/components/ui/button';
import { priceFeed } from '@/lib/priceFeed';
import { activeJobs, refreshService, useService } from '@/lib/serviceHealth';
import { cn } from '@/lib/utils';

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
    <section className="rounded-2xl border bg-background p-5 sm:p-6">
      <div className="mb-4 flex items-center gap-2">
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
  const [refreshing, setRefreshing] = useState(false);

  if (!service) return <p className="p-6">Проверяем сервис…</p>;
  const { problems, stands, jobs, workers, prices, pricesError } = service;
  const queue = activeJobs(jobs);
  const online = (stands ?? []).filter(({ status }) => status === 'ONLINE').length;

  return (
    <div className="mx-auto grid w-full max-w-6xl gap-5 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold tracking-tight">Сервис</h1>
        <span className="text-sm text-muted-foreground">
          Обновлено {new Date(service.loadedAt).toLocaleTimeString('ru-RU')} · раз в минуту
        </span>
      </div>

      <div className="grid gap-3 sm:grid-cols-4">
        {[
          ['Проблемы', problems.length, problems.length ? 'text-rose-600' : 'text-emerald-600'],
          ['Стенды на связи', `${online} из ${stands?.length ?? 0}`, ''],
          ['Тестов в работе', queue.length, ''],
          [
            'Запуск тестов',
            workers?.online ? 'работает' : 'выключен',
            workers?.online ? 'text-emerald-600' : 'text-rose-600',
          ],
        ].map(([label, value, tone]) => (
          <div key={String(label)} className="rounded-2xl border bg-background p-5">
            <span className="text-sm text-muted-foreground">{label}</span>
            <p className={cn('mt-2 text-3xl font-bold tabular-nums', String(tone))}>{value}</p>
          </div>
        ))}
      </div>

      <Card title="Что требует внимания" icon="solar:danger-triangle-linear">
        {problems.length === 0 ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <span className="size-2 rounded-full bg-emerald-500" aria-hidden />
            Всё работает
          </p>
        ) : (
          <ul className="divide-y">
            {problems.map((problem) => (
              <li key={problem.key} className="flex items-start gap-3 py-3">
                <span
                  className={cn(
                    'mt-1.5 size-2.5 shrink-0 rounded-full',
                    problem.level === 'error' ? 'bg-rose-500' : 'bg-amber-500'
                  )}
                  aria-hidden
                />
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{problem.title}</p>
                  {problem.detail && (
                    <p className="truncate text-sm text-muted-foreground">{problem.detail}</p>
                  )}
                </div>
                {problem.to !== '/service' && (
                  <Link to={problem.to} className="text-sm text-link hover:underline">
                    Открыть
                  </Link>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card
          title="Очередь тестов"
          icon="solar:stopwatch-linear"
          action={
            <Link to="/tests" className="text-sm text-link hover:underline">
              Все тесты
            </Link>
          }
        >
          {queue.length === 0 ? (
            <p className="text-sm text-muted-foreground">Сейчас ничего не тестируется.</p>
          ) : (
            <ul className="divide-y">
              {queue.slice(0, 8).map((job) => (
                <li key={job.id} className="flex items-center gap-3 py-2.5 text-sm">
                  <span className="min-w-0 flex-1 truncate">
                    {job.variant.model.name ?? 'Модель'} · {job.variant.gpuCount ?? ''}×{' '}
                    {job.variant.gpu.name ?? 'GPU'}
                  </span>
                  <span className="text-muted-foreground">
                    {job.stand?.name ?? job.targetStand?.name ?? 'стенд подбирается'}
                  </span>
                  <span className="rounded-md bg-muted px-2 py-0.5 text-xs">
                    {jobStatus[job.status] ?? job.status}
                    {job.progressPct != null && job.status === 'RUNNING' && ` ${job.progressPct}%`}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card
          title="Стенды"
          icon="solar:server-square-linear"
          action={
            <Link to="/stands" className="text-sm text-link hover:underline">
              Управлять
            </Link>
          }
        >
          {!stands?.length ? (
            <p className="text-sm text-muted-foreground">Стенды не подключены.</p>
          ) : (
            <ul className="divide-y">
              {stands.map((stand) => (
                <li key={stand.id} className="flex items-center gap-3 py-2.5 text-sm">
                  <StatusDot stand={stand} />
                  <span className="min-w-0 flex-1 truncate font-medium">{stand.name}</span>
                  <span className="text-muted-foreground">на связи {time(stand.lastSeenAt)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>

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
            <ul className="divide-y">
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
                    {source.items} позиций · {time(source.fetchedAt)}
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

        <Card title="Запуск тестов" icon="solar:cpu-bolt-linear">
          <p className="flex items-center gap-2 text-sm">
            <span
              className={cn(
                'size-2.5 rounded-full',
                workers?.online ? 'bg-emerald-500' : 'bg-rose-500'
              )}
              aria-hidden
            />
            {workers?.online
              ? `Работает (экземпляров: ${workers.online}) – заявки уходят на стенды.`
              : 'Выключен – заявки на тест ждут в очереди.'}
          </p>
          <p className="mt-2 text-sm text-muted-foreground">
            Это отдельная программа benchmark-worker: раз в несколько секунд сообщает сервису, что
            жива, забирает заявки из очереди и прогоняет тесты на стендах. «Выключен» – сервис не
            получал от неё сигнала последние минуты.
          </p>
          {!workers?.online && admin && (
            <div className="mt-4 grid gap-2">
              <p className="text-sm font-medium">Как включить – на сервере с сервисом:</p>
              <code className="rounded-lg bg-muted px-3 py-2 font-mono text-xs">
                docker compose up -d benchmark-worker
              </code>
              <p className="text-xs text-muted-foreground">
                В .env должен быть STAND_WORKER_TOKEN. В k3s – включить исполнитель в значениях
                Helm-чарта. Через минуту статус здесь сменится сам.
              </p>
            </div>
          )}
          {workers?.hfTokenConfigured === false && (
            <p className="mt-3 text-sm text-muted-foreground">
              Общий токен Hugging Face не задан: закрытые модели скачаются только у тех, кто указал
              свой токен в профиле.
            </p>
          )}
        </Card>
      </div>
    </div>
  );
}
