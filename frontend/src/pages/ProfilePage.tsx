import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Icon } from '@iconify/react';
import { Link, useNavigate, useOutletContext, useParams } from 'react-router';
import { toast } from 'sonner';
import { getApiError } from '@/api';
import { getOwnCalculations, submitProfileJob } from '@/lib/profileData';
import type { CalculationHistoryItem, StandJob, StandJobStatus } from '@/api-types';
import ModelLogo from '@/components/ModelLogo';
import HistoryPagination from '@/components/HistoryPagination';
import ProfileFavorites from '@/components/profile/ProfileFavorites';
import { formatMoney } from '@/components/result/result-data';
import { formatTestDate, formatTestGpu, formatTestNumber } from '@/components/tests/testFields';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import type { LayoutContext } from '@/components/ui/Layout';
import PaginationBar from '@/components/ui/pagination-bar';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { activeJob } from '@/lib/profileJobs';
import { notificationSettings } from '@/lib/profilePreferences';

const tabs = [
  { id: 'tests', label: 'Мои тесты', icon: 'solar:stopwatch-linear' },
  { id: 'favorites', label: 'Избранное', icon: 'solar:star-linear' },
  { id: 'calcs', label: 'Расчёты', icon: 'solar:calculator-linear' },
  { id: 'notify', label: 'Уведомления', icon: 'solar:bell-linear' },
] as const;

const jobStatus: Record<StandJobStatus, { label: string; style?: string }> = {
  QUEUED: { label: 'В очереди' },
  ASSIGNED: { label: 'Назначена', style: 'bg-indigo-100 text-indigo-900' },
  RUNNING: { label: 'Выполняется', style: 'bg-blue-100 text-blue-900' },
  CANCELLING: { label: 'Останавливается', style: 'bg-amber-100 text-amber-900' },
  DONE: { label: 'Готово', style: 'bg-green-100 text-green-900' },
  FAILED: { label: 'Ошибка', style: 'bg-red-100 text-red-900' },
  CANCELLED: { label: 'Отменена' },
};
const pageSize = 10;
const listStyle = 'divide-y divide-border rounded-2xl border border-border bg-background';

function Empty({ icon, title, children }: { icon: string; title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-border bg-background p-8 text-center sm:p-10">
      <Icon icon={icon} className="size-8 text-muted-foreground" aria-hidden="true" />
      <h2 className="text-base font-semibold">{title}</h2>
      {children}
    </div>
  );
}

function LoadError({ message, retry }: { message: string; retry: () => void }) {
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border p-3">
      <p role="alert" className="text-destructive-text">
        {message}
      </p>
      <Button type="button" variant="outline" size="sm" onClick={retry}>
        Повторить
      </Button>
    </div>
  );
}

function MyTests({
  jobs,
  error,
  reload,
  username,
}: LayoutContext['profileJobs'] & { username: string }) {
  const [page, setPage] = useState(1);
  const pending = useRef(new Set<number>());
  const [repeating, setRepeating] = useState<number[]>([]);

  async function repeat(job: StandJob) {
    if (pending.current.has(job.id)) return;
    pending.current.add(job.id);
    setRepeating((ids) => [...ids, job.id]);
    try {
      const created = await submitProfileJob(username, {
        calculationId: job.calculationId,
        targetStandId: job.targetStand?.id,
        benchTool: job.benchTool,
        variant: job.variant,
        load: job.load,
      });
      toast.success('Заявка № ' + created.id + ' создана');
      setPage(1);
      reload();
    } catch (cause) {
      toast.error(getApiError(cause).message || 'Не удалось повторить тест');
    } finally {
      pending.current.delete(job.id);
      setRepeating((ids) => ids.filter((id) => id !== job.id));
    }
  }

  const total = jobs?.length ?? 0;
  const currentPage = Math.min(page, Math.max(1, Math.ceil(total / pageSize)));
  const rows = jobs?.slice((currentPage - 1) * pageSize, currentPage * pageSize) ?? [];
  return (
    <div className="space-y-3">
      {error && <LoadError message={error} retry={reload} />}
      {!jobs && !error && (
        <p role="status" className="text-muted-foreground">
          Загружаем заявки…
        </p>
      )}
      {jobs && !total && !error && (
        <Empty icon="solar:stopwatch-linear" title="Заявок на тест пока нет">
          <p className="max-w-sm text-muted-foreground">
            Запустите тест из результата расчёта или со страницы стенда.
          </p>
          <Button asChild className="mt-2">
            <Link to="/">Новый расчёт</Link>
          </Button>
        </Empty>
      )}
      {total > 0 && (
        <>
          <ul className={listStyle}>
            {rows.map((job) => {
              const { variant, load } = job;
              const name = variant.model.name || 'Модель не указана';
              const standName = job.stand?.name ?? job.targetStand?.name;
              const details = [
                formatTestGpu(variant.gpu.name, variant.gpuCount),
                load.inputTokens != null || load.outputTokens != null
                  ? formatTestNumber(load.inputTokens) +
                    ' / ' +
                    formatTestNumber(load.outputTokens) +
                    ' ток.'
                  : null,
                standName,
                formatTestDate(job.createdAt, true),
              ]
                .filter(Boolean)
                .join(' · ');
              const status = jobStatus[job.status];
              return (
                <li key={job.id} className="flex flex-wrap items-center gap-3 px-4 py-4 sm:px-5">
                  <span className="shrink-0 font-medium text-muted-foreground">№ {job.id}</span>
                  <ModelLogo name={name} size={28} />
                  <div className="min-w-0 flex-1">
                    <p className="break-words font-semibold">{name}</p>
                    <p className="text-muted-foreground">{details}</p>
                    {job.status === 'FAILED' && job.error && (
                      <p className="mt-1 break-words text-destructive-text">{job.error}</p>
                    )}
                    {activeJob(job) && job.progressStage && (
                      <p className="text-muted-foreground">{job.progressStage}</p>
                    )}
                  </div>
                  <Badge variant="secondary" className={status?.style}>
                    {status?.label ?? job.status}
                  </Badge>
                  <div className="flex flex-wrap gap-2">
                    {job.status === 'DONE' && job.testId != null && (
                      <Button asChild variant="outline" size="sm">
                        <Link to={'/tests/' + job.testId}>Отчёт</Link>
                      </Button>
                    )}
                    {activeJob(job) ? (
                      <Button asChild variant="outline" size="sm">
                        <Link
                          to={'/tests?' + new URLSearchParams({ tab: 'jobs', q: String(job.id) })}
                        >
                          Ход теста
                        </Link>
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={repeating.includes(job.id)}
                        onClick={() => void repeat(job)}
                      >
                        <Icon icon="solar:refresh-linear" aria-hidden="true" />
                        {repeating.includes(job.id) ? 'Отправляем…' : 'Повторить'}
                      </Button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
          <PaginationBar
            page={currentPage}
            total={total}
            pageSize={pageSize}
            onPageChange={setPage}
          />
        </>
      )}
    </div>
  );
}

export default function ProfilePage() {
  const { username, role, email, department, lastLoginAt, profileJobs, profilePreferences } =
    useOutletContext<LayoutContext>();
  const { tab: routeTab } = useParams();
  const navigate = useNavigate();
  const tab = tabs.find(({ id }) => id === routeTab)?.id ?? 'tests';
  const [calcs, setCalcs] = useState<{
    username: string;
    data?: CalculationHistoryItem[];
    error?: string;
  } | null>(null);
  const [page, setPage] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const current = calcs?.username === username ? calcs : null;
  const totalPages = Math.ceil((current?.data?.length ?? 0) / pageSize);
  const currentPage = Math.min(page, Math.max(0, totalPages - 1));
  const { jobs } = profileJobs;
  const favoriteCount = Object.values(profilePreferences.favorites).reduce(
    (count, ids) => count + ids.length,
    0
  );

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    getOwnCalculations(username, signal).then(
      (data) => {
        if (!signal.aborted) setCalcs({ username, data });
      },
      (cause: unknown) => {
        if (!signal.aborted)
          setCalcs({
            username,
            error: getApiError(cause).message || 'Не удалось загрузить расчёты',
          });
      }
    );
    return () => controller.abort();
  }, [username, attempt]);

  function changeTab(value: string) {
    navigate(value === 'tests' ? '/profile' : '/profile/' + value);
  }

  async function copyCalculation(id: number) {
    try {
      await navigator.clipboard.writeText(
        new URL('/result?calculationId=' + id, location.origin).href
      );
      toast.success('Ссылка на расчёт скопирована');
    } catch {
      toast.error('Не удалось скопировать ссылку');
    }
  }

  const counts = {
    tests: jobs?.length,
    favorites: favoriteCount,
    calcs: current?.data?.length,
  };
  const metrics = [
    { label: 'Расчётов', value: counts.calcs, tab: 'calcs' },
    {
      label: 'Заявок на тест',
      value: counts.tests,
      note: jobs?.some(activeJob) ? jobs.filter(activeJob).length + ' в работе' : undefined,
      tab: 'tests',
    },
    {
      label: 'Готовых отчётов',
      value: jobs?.filter(({ status, testId }) => status === 'DONE' && testId != null).length,
      tab: 'tests',
    },
    { label: 'В избранном', value: favoriteCount, tab: 'favorites' },
  ];
  const initials = username
    .trim()
    .split(/\s+/, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase();
  const accountDetails = [
    department,
    email,
    lastLoginAt && 'Вход ' + formatTestDate(lastLoginAt, true),
  ].filter(Boolean);

  return (
    <section
      aria-label="Личный кабинет"
      className="mx-auto flex w-full min-w-0 max-w-[1360px] flex-col gap-5 p-4 md:p-6"
    >
      <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-border bg-background p-5 sm:gap-5 sm:p-6">
        <div
          aria-hidden="true"
          className="grid size-16 shrink-0 place-items-center rounded-2xl bg-primary/10 text-xl font-bold text-primary"
        >
          {initials}
        </div>
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="break-words text-[22px] font-bold tracking-tight">{username}</h1>
            <Badge variant={role === 'ADMIN' ? 'default' : 'secondary'}>
              {role === 'ADMIN' ? 'Администратор' : 'Пользователь'}
            </Badge>
          </div>
          {accountDetails.length > 0 && (
            <p className="break-words text-sm text-muted-foreground">
              {accountDetails.join(' · ')}
            </p>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline">
            <Link to="/tests">
              <Icon icon="solar:stopwatch-linear" aria-hidden="true" />
              Тесты скорости
            </Link>
          </Button>
          <Button asChild>
            <Link to="/">
              <Icon icon="solar:calculator-linear" aria-hidden="true" />
              Новый расчёт
            </Link>
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {metrics.map(({ label, value, note, tab: target }) => (
          <button
            key={label}
            type="button"
            onClick={() => changeTab(target)}
            className="flex min-w-0 flex-col gap-2 rounded-2xl border border-border bg-background p-4 text-left transition-colors hover:border-primary/40 focus-visible:outline-2 focus-visible:outline-ring sm:p-5"
          >
            <span className="text-sm text-muted-foreground">{label}</span>
            <span className="text-[28px] leading-none font-bold tabular-nums">{value ?? '–'}</span>
            {note && <span className="text-xs text-muted-foreground">{note}</span>}
          </button>
        ))}
      </div>

      <Tabs value={tab} onValueChange={changeTab} className="gap-4">
        <TabsList
          aria-label="Разделы личного кабинета"
          variant="segmented"
          className="justify-start rounded-xl border border-border bg-background"
        >
          {tabs.map(({ id, label, icon }) => (
            <TabsTrigger
              key={id}
              value={id}
              className="min-h-9 rounded-lg data-[state=active]:!bg-foreground data-[state=active]:!text-background"
            >
              <Icon icon={icon} aria-hidden="true" />
              {label}
              {id !== 'notify' && counts[id] != null && (
                <span className="text-xs opacity-75 tabular-nums">{counts[id]}</span>
              )}
            </TabsTrigger>
          ))}
        </TabsList>

        <TabsContent value="tests">
          <MyTests {...profileJobs} username={username} />
        </TabsContent>
        <TabsContent value="favorites">
          <ProfileFavorites />
        </TabsContent>

        <TabsContent value="calcs" className="space-y-3">
          {!current ? (
            <p role="status" className="text-muted-foreground">
              Загружаем расчёты…
            </p>
          ) : current.error ? (
            <LoadError message={current.error} retry={() => setAttempt((value) => value + 1)} />
          ) : (
            current.data && (
              <>
                {!current.data.length && (
                  <Empty icon="solar:calculator-linear" title="Расчётов пока нет">
                    <p className="max-w-sm text-muted-foreground">
                      Сохранённые расчёты появятся здесь.
                    </p>
                    <Button asChild className="mt-2">
                      <Link to="/">Новый расчёт</Link>
                    </Button>
                  </Empty>
                )}
                {!!current.data.length && (
                  <ul className={listStyle}>
                    {current.data
                      .slice(currentPage * pageSize, (currentPage + 1) * pageSize)
                      .map((calculation) => (
                        <li
                          key={calculation.id}
                          className="flex flex-wrap items-center gap-3 px-4 py-4 sm:px-5"
                        >
                          <ModelLogo name={calculation.modelName ?? ''} size={28} />
                          <div className="min-w-0 flex-1">
                            <p className="break-words font-semibold">
                              {calculation.modelName || 'Расчёт № ' + calculation.id}
                            </p>
                            <p className="text-muted-foreground">
                              № {calculation.id} · {formatTestDate(calculation.createdAt, true)}
                            </p>
                          </div>
                          <p className="text-muted-foreground">
                            {[
                              calculation.gpuName,
                              calculation.totalTcoRub == null
                                ? null
                                : formatMoney(calculation.totalTcoRub),
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </p>
                          <div className="flex flex-wrap gap-2">
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              aria-label={'Скопировать ссылку на расчёт № ' + calculation.id}
                              onClick={() => void copyCalculation(calculation.id)}
                            >
                              <Icon icon="solar:link-minimalistic-2-linear" aria-hidden="true" />
                            </Button>
                            <Button asChild variant="outline" size="sm">
                              <Link to={'/result?calculationId=' + calculation.id}>Открыть</Link>
                            </Button>
                          </div>
                        </li>
                      ))}
                  </ul>
                )}
                <HistoryPagination
                  label="Страницы моих расчётов"
                  page={currentPage}
                  totalPages={totalPages}
                  goToPage={setPage}
                />
              </>
            )
          )}
        </TabsContent>

        <TabsContent value="notify">
          <div className={listStyle}>
            {notificationSettings.map(({ key, title, description }) => (
              <label key={key} className="flex cursor-pointer items-center gap-4 px-4 py-4 sm:px-5">
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{title}</span>
                  <span className="block text-muted-foreground">{description}</span>
                </span>
                <Switch
                  checked={profilePreferences.notifications[key]}
                  onCheckedChange={(checked) => profilePreferences.setNotification(key, checked)}
                  aria-label={title}
                />
              </label>
            ))}
            <p className="flex items-center gap-2 px-4 py-4 text-muted-foreground sm:px-5">
              <Icon
                icon="solar:info-circle-linear"
                className="size-4 shrink-0"
                aria-hidden="true"
              />
              Уведомления появляются, пока приложение открыто.
            </p>
          </div>
        </TabsContent>
      </Tabs>
    </section>
  );
}
