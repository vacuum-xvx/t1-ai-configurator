import { useEffect, useMemo, useState } from 'react';
import { Icon } from '@iconify/react';
import { standRamLabel } from '@/lib/offload';
import { Link } from 'react-router';
import { toast } from 'sonner';
import StandStorage from './StandStorage';
import { api, getApiError } from '@/api';
import type { Stand, StandJob, StandJobStatus } from '@/api-types';
import {
  formatTestDate,
  formatTestNumber as number,
  jobProgressLabel,
  testSourceMeta,
} from '@/components/tests/testFields';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import PaginationBar from '@/components/ui/pagination-bar';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { displayText } from '@/lib/utils';
import { familyLabel } from './modelScope';
import vllmLogo from '@/assets/model-logos/vllm-color.svg';
import GpuVendorLogo from '@/components/GpuVendorLogo';
import ModelLogo from '@/components/ModelLogo';
import { InfoHint } from '@/components/ui/info-hint';
import StatusDot from './StatusDot';
import ErrorText from './ErrorText';
import { engineOnlyModels, formatRelativeSeen } from './standUtils';

/** Тестов на странице в раскрытой карточке; больше – появляются поиск, фильтр и страницы. */
const JOBS_PAGE_SIZE = 10;

type JobFilter = 'ALL' | 'DONE' | 'FAILED' | 'ACTIVE';

const JOB_FILTERS: { id: JobFilter; label: string; statuses?: StandJobStatus[] }[] = [
  { id: 'ALL', label: 'Все' },
  { id: 'DONE', label: 'Готово', statuses: ['DONE'] },
  { id: 'FAILED', label: 'Ошибка', statuses: ['FAILED'] },
  {
    id: 'ACTIVE',
    label: 'В работе',
    statuses: ['QUEUED', 'ASSIGNED', 'RUNNING', 'CANCELLING'],
  },
];

const JOB_STATUS_VIEW: Record<StandJobStatus, { label: string; className: string }> = {
  QUEUED: { label: 'В очереди', className: 'bg-secondary text-secondary-foreground' },
  ASSIGNED: { label: 'Назначена', className: 'bg-indigo-100 text-indigo-900' },
  RUNNING: { label: 'Выполняется', className: 'bg-blue-100 text-blue-900' },
  CANCELLING: { label: 'Остановка…', className: 'bg-amber-100 text-amber-900' },
  DONE: { label: 'Готово', className: 'bg-green-100 text-green-900' },
  FAILED: { label: 'Ошибка', className: 'bg-red-100 text-red-900' },
  CANCELLED: { label: 'Отменена', className: 'bg-secondary text-secondary-foreground' },
};

export interface StandCardProps {
  stand: Stand;
  jobs: StandJob[];
  expanded: boolean;
  canManage?: boolean;
  /** Только просмотр (жюри): без «Запустить тест» и черновиков. */
  readOnly?: boolean;
  togglingAccepting: boolean;
  deleting: boolean;
  cancellingJobIds: number[];
  onToggleExpand: () => void;
  onRunJob: (stand: Stand) => void;
  onToggleAccepting: (stand: Stand) => void;
  onEdit: (stand: Stand) => void;
  /** Черновик: открыть мастер подключения с того места, где остановились. */
  onResume?: (stand: Stand) => void;
  /** Стенд изменился на сервере (например, сняли блокировку после сбоя). */
  onChanged?: (stand: Stand) => void;
  onDelete: (stand: Stand) => void;
  onCancelJob: (jobId: number) => void;
  onOpenTest: (testId: number) => void;
}

function connectionModeLabel(stand: Stand): string {
  const parts: string[] = [];
  if (stand.isSimulator) parts.push('Симулятор');
  if (stand.ssh?.enabled) {
    parts.push(stand.ssh.isContainer ? 'Контейнер по SSH' : 'по SSH');
  } else if (stand.api?.enabled) {
    parts.push(stand.api.viaSshTunnel ? 'по адресу (SSH-туннель)' : 'по адресу движка');
  } else if (stand.agentEnabled) {
    parts.push('через агента');
  }
  return parts.join(' · ');
}

function gpuSummary(stand: Stand): { main: string; sub?: string } {
  const gpu = displayText(stand.gpu?.name);
  const hardware = displayText(stand.hardwareDescription);
  // Проверка стенда пишет «1× NVIDIA GeForce RTX 5090 32 ГБ · NVIDIA» – это повтор заголовка.
  // Берём из неё только то, чего в заголовке нет: видеопамять; плюс ОЗУ стенда
  const vram = hardware?.match(/(\d+(?:[.,]\d+)?)\s*ГБ/)?.[1];
  const sameCard =
    gpu != null && hardware != null && hardware.toLowerCase().includes(gpu.toLowerCase());
  const sub =
    [
      displayText(stand.platform?.name),
      sameCard ? (vram ? vram + ' ГБ видеопамяти' : null) : hardware,
      standRamLabel(stand),
    ]
      .filter(Boolean)
      .join(' · ') || undefined;
  const count = number(stand.gpuCount);
  if (!gpu) return { main: stand.isSimulator ? 'Симулятор (CPU)' : 'GPU не указан', sub };
  return { main: count === '–' ? gpu : count + '× ' + gpu, sub };
}

function engineSummary(stand: Stand): { main: string; sub?: string } {
  const image =
    [displayText(stand.engineImage?.name), displayText(stand.engineImage?.tag)]
      .filter(Boolean)
      .join(':') || displayText(stand.engineImageRef);
  const port = displayText(stand.api?.remotePort);
  const api = stand.api?.enabled
    ? stand.api.viaSshTunnel
      ? port
        ? 'SSH-туннель :' + port
        : 'SSH-туннель'
      : (displayText(stand.api.url) ?? 'Inference API')
    : null;
  const sub =
    [displayText(stand.runtime), displayText(stand.runtimeVersion)].filter(Boolean).join(' ') ||
    undefined;
  return { main: image ?? api ?? 'По умолчанию', sub };
}

function modelsSummary(stand: Stand): { main: string; title?: string; logos: string[] } {
  // Без SSH другую модель не запустить: «Любые» тут вводило бы в заблуждение
  const running = engineOnlyModels(stand);
  if (running) {
    return {
      main: running.map((id) => id.split('/').pop() ?? id).join(', ') + ' (запущена)',
      title: 'Стенд подключён только по адресу движка: тест возможен на запущенной модели',
      logos: running,
    };
  }
  if (stand.supportsAllModels) {
    return { main: 'Любые', logos: [] };
  }
  const families = (stand.modelFamilies ?? []).map(familyLabel);
  if (families.length > 0) {
    return {
      main: families.join(', '),
      title: `Семейства: ${families.join(', ')}`,
      logos: families,
    };
  }
  if (stand.api?.discoveredModels.length) {
    const found = stand.api.discoveredModels.map((id) => id.split('/').pop() ?? id);
    return {
      main: found.join(', '),
      title: stand.api.discoveredModels.join(', '),
      logos: stand.api.discoveredModels,
    };
  }
  const names = stand.models.map((item) => item.name);
  const logos = stand.models.map((item) => item.hfId ?? item.name);
  if (names.length === 0) return { main: 'Не выбраны', logos: [] };
  if (names.length <= 2) return { main: names.join(', '), title: names.join(', '), logos };
  return { main: `${names[0]} и ещё ${names.length - 1}`, title: names.join(', '), logos };
}

function activitySubtitle(stand: Stand): string | undefined {
  if (stand.lastSeenAt) return `отклик ${formatRelativeSeen(stand.lastSeenAt)}`;
  if (stand.api?.checkedAt) return `проверен ${formatRelativeSeen(stand.api.checkedAt)}`;
  if (stand.ssh?.checkedAt) return `проверен ${formatRelativeSeen(stand.ssh.checkedAt)}`;
  return undefined;
}

function connectingBanner(stand: Stand): { text: string; action: string } {
  if (stand.agentEnabled && !stand.ssh?.enabled && !stand.api?.enabled) {
    return { text: 'Ждём агента. Заявки пока копятся в очереди.', action: 'Команда запуска' };
  }
  if (stand.ssh?.enabled) {
    return {
      text: 'Связь по SSH проверяется автоматически. Заявки подождут в очереди.',
      action: 'Проверить сейчас',
    };
  }
  if (stand.api?.enabled) {
    return {
      text: 'Движок пока не отвечает – проверяем раз в минуту. Заявки подождут в очереди.',
      action: 'Проверить сейчас',
    };
  }
  return {
    text: 'Укажите адрес движка или SSH-доступ, чтобы запускать тесты.',
    action: 'Настроить',
  };
}

export default function StandCard({
  stand,
  jobs,
  expanded,
  canManage = true,
  readOnly = false,
  togglingAccepting,
  deleting,
  cancellingJobIds,
  onToggleExpand,
  onRunJob,
  onToggleAccepting,
  onEdit,
  onDelete,
  onResume,
  onChanged,
  onCancelJob,
  onOpenTest,
}: StandCardProps) {
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [recovering, setRecovering] = useState<'retry' | 'release' | null>(null);

  async function handleRecovery(action: 'retry' | 'release') {
    if (recovering) return;
    setRecovering(action);
    try {
      const updated =
        action === 'retry'
          ? await api.retryStandRecovery(stand.id)
          : await api.releaseStandRecovery(stand.id);
      toast.success(
        action === 'retry'
          ? 'Проверяем стенд ещё раз'
          : 'Блокировка снята – стенд снова берёт заявки'
      );
      onChanged?.(updated);
    } catch (cause) {
      toast.error(getApiError(cause).message || 'Не удалось');
    } finally {
      setRecovering(null);
    }
  }

  const modeLabel = connectionModeLabel(stand);
  const gpu = gpuSummary(stand);
  const engine = engineSummary(stand);
  const models = modelsSummary(stand);
  const activity = activitySubtitle(stand);
  const connectingInfo = connectingBanner(stand);

  const [ownJobs, setOwnJobs] = useState<StandJob[] | null>(null);
  const [jobQuery, setJobQuery] = useState('');
  const [jobFilter, setJobFilter] = useState<JobFilter>('ALL');
  const [jobPage, setJobPage] = useState(1);

  // Общий список заявок на странице – только последние N по всем стендам.
  // В раскрытой карточке догружаем заявки именно этого стенда; обновляем вместе
  // с общим опросом страницы (jobs меняется на каждом опросе и после отмены).
  useEffect(() => {
    if (!expanded) return;
    const controller = new AbortController();
    api.getStandJobs(controller.signal, stand.id).then(
      (list) => !controller.signal.aborted && setOwnJobs(list),
      () => {}
    );
    return () => controller.abort();
  }, [expanded, stand.id, jobs]);

  const standJobs = useMemo(
    () =>
      ownJobs ??
      jobs.filter(
        (job) =>
          job.stand?.id === stand.id ||
          job.targetStand?.id === stand.id ||
          job.clusterPlan?.nodes.some((n) => n.standId === stand.id)
      ),
    [ownJobs, jobs, stand.id]
  );
  const failedCount = standJobs.filter((job) => job.status === 'FAILED').length;

  const filteredJobs = useMemo(() => {
    const statuses = JOB_FILTERS.find((item) => item.id === jobFilter)?.statuses;
    const q = jobQuery.trim().toLowerCase();
    return standJobs.filter((job) => {
      if (statuses && !statuses.includes(job.status)) return false;
      if (!q) return true;
      return [
        String(job.id),
        job.testId != null ? String(job.testId) : '',
        job.variant?.model?.name,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [standJobs, jobFilter, jobQuery]);
  const showJobTools = standJobs.length > JOBS_PAGE_SIZE;
  const jobPageCount = Math.max(1, Math.ceil(filteredJobs.length / JOBS_PAGE_SIZE));
  const currentJobPage = Math.min(jobPage, jobPageCount);
  const pageJobs = filteredJobs.slice(
    (currentJobPage - 1) * JOBS_PAGE_SIZE,
    currentJobPage * JOBS_PAGE_SIZE
  );
  const isVllm =
    !stand.isSimulator &&
    /vllm/i.test(
      `${stand.engineImage?.fullImage ?? ''} ${stand.engineImageRef ?? ''} ${stand.runtime ?? ''}`
    );
  const deleteDisabled = stand.runningJobsCount > 0 || deleting;

  return (
    <article
      className={`rounded-2xl border bg-background transition-colors ${
        expanded ? 'border-primary/35 shadow-xs' : 'border-border hover:border-foreground/20'
      }`}
    >
      <div className="space-y-4 p-4 sm:p-5">
        {/* Шапка карточки */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={stand.draft && !readOnly ? () => (onResume ?? onEdit)(stand) : onToggleExpand}
            aria-expanded={stand.draft ? undefined : expanded}
            className="group flex min-w-0 flex-1 items-center gap-3 text-left"
          >
            <span className="grid size-12 shrink-0 place-items-center rounded-xl border border-border bg-background">
              {isVllm ? (
                <img src={vllmLogo} alt="vLLM" className="size-7 object-contain" />
              ) : (
                <Icon
                  icon={
                    stand.isSimulator
                      ? 'solar:server-square-linear'
                      : 'solar:server-minimalistic-linear'
                  }
                  className="size-6 text-primary"
                  aria-hidden="true"
                />
              )}
            </span>
            <span className="min-w-0 flex-1 space-y-0.5">
              <span className="flex flex-wrap items-center gap-2">
                <span className="text-[17px] font-semibold text-foreground transition-colors group-hover:text-primary">
                  {stand.name}
                </span>
                {stand.draft ? (
                  <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-900">
                    Черновик
                  </span>
                ) : (
                  <StatusDot stand={stand} />
                )}
              </span>
              <span className="flex flex-wrap items-center gap-x-1.5 text-sm text-foreground/80">
                <span className="font-mono text-foreground">
                  {displayText(stand.host) ?? 'Адрес не указан'}
                </span>
                {modeLabel && (
                  <>
                    <span>·</span>
                    <span>{modeLabel}</span>
                  </>
                )}
              </span>
            </span>
          </button>

          <div className="flex shrink-0 items-center gap-2">
            {stand.draft && readOnly ? null : stand.draft ? (
              <>
                <Button type="button" size="sm" onClick={() => (onResume ?? onEdit)(stand)}>
                  <Icon icon="solar:play-linear" aria-hidden="true" />
                  Продолжить настройку
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  disabled={deleting}
                  className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive-text"
                  aria-label={`Удалить черновик ${stand.name}`}
                  title="Удалить черновик"
                  onClick={() => setConfirmDeleteOpen(true)}
                >
                  <Icon icon="solar:trash-bin-trash-linear" aria-hidden="true" />
                </Button>
              </>
            ) : (
              <>
                {!readOnly && (
                  <Button type="button" size="sm" onClick={() => onRunJob(stand)}>
                    <Icon icon="solar:bolt-linear" aria-hidden="true" />
                    Запустить тест
                  </Button>
                )}
                {canManage && (
                  <Button type="button" variant="outline" size="sm" onClick={() => onEdit(stand)}>
                    <Icon icon="solar:settings-linear" aria-hidden="true" />
                    <span className="hidden sm:inline">Настройки</span>
                  </Button>
                )}
                <Button
                  type="button"
                  variant="outline"
                  size="icon-sm"
                  aria-label={
                    expanded ? `Свернуть стенд ${stand.name}` : `Развернуть стенд ${stand.name}`
                  }
                  aria-expanded={expanded}
                  onClick={onToggleExpand}
                >
                  <Icon
                    icon="solar:alt-arrow-down-linear"
                    className={`transition-transform duration-150 ${expanded ? 'rotate-180' : ''}`}
                    aria-hidden="true"
                  />
                </Button>
              </>
            )}
          </div>
        </div>

        {/* На карте чужая задача: замер был бы занижен, заявки ждут */}
        {stand.gpuBusyReason && !stand.draft && (
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl border border-border px-3.5 py-2.5 text-sm">
            <span className="font-medium text-foreground">Карта занята другой задачей</span>
            <InfoHint>
              На GPU работает не наш процесс – тест на занятой карте покажет заниженную скорость.
              Заявки ждут в очереди, через несколько минут проверим снова. Мелкие фоновые процессы
              (меньше 1 ГБ памяти карты) не мешают.
            </InfoHint>
            <span
              className="min-w-0 flex-1 truncate text-xs text-muted-foreground"
              title={stand.gpuBusyReason}
            >
              {stand.gpuBusyReason.replace(/^Карта занята другой задачей:\s*/, '')}
            </span>
          </div>
        )}

        {/* После сбоя: стенд не берёт заявки, пока не убедимся, что он готов */}
        {stand.cleanupRequired && !stand.draft && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-border px-3.5 py-2.5 text-sm">
            <span className="flex min-w-0 flex-1 items-center gap-2">
              <span className="font-medium text-foreground">Восстанавливается после сбоя</span>
              <InfoHint>
                Связь со стендом пропала посреди теста. Пока сервис не остановит прошлый тест и не
                убедится, что карта и порт движка свободны, новые заявки на стенд не идут. Проверка
                повторяется сама; если вы уже проверили стенд – снимите блокировку.
              </InfoHint>
              {stand.cleanupError && <ErrorText error={stand.cleanupError} className="min-w-0" />}
            </span>
            {canManage && (
              <span className="flex shrink-0 items-center gap-2">
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  disabled={recovering != null}
                  onClick={() => handleRecovery('retry')}
                >
                  {recovering === 'retry' ? 'Ставим…' : 'Проверить снова'}
                </Button>
                <Button
                  type="button"
                  size="xs"
                  variant="ghost"
                  disabled={recovering != null}
                  onClick={() => handleRecovery('release')}
                >
                  Снять блокировку
                </Button>
              </span>
            )}
          </div>
        )}

        {/* 4 спокойных показателя; у черновика их ещё нет */}
        {!stand.draft && (
          <div className="grid grid-cols-2 divide-y divide-border rounded-xl border border-border bg-muted/40 sm:divide-y-0 lg:grid-cols-4 lg:divide-x">
            <div className="min-w-0 px-4 py-3">
              <div className="text-[13px] font-medium text-foreground/70">Ускоритель</div>
              <div className="mt-1 flex min-w-0 items-center gap-2 text-[15px] font-semibold text-foreground">
                {(!stand.isSimulator || stand.gpu) && (
                  <GpuVendorLogo name={stand.gpu?.name ?? ''} size={22} />
                )}
                <span className="truncate" title={gpu.main}>
                  {gpu.main}
                </span>
              </div>
              {gpu.sub && (
                <div className="mt-0.5 truncate text-[13px] text-foreground/70" title={gpu.sub}>
                  {gpu.sub}
                </div>
              )}
            </div>

            <div className="min-w-0 px-4 py-3">
              <div className="text-[13px] font-medium text-foreground/70">Движок</div>
              <div
                className="mt-1 truncate font-mono text-[15px] font-semibold text-foreground"
                title={stand.engineImage?.fullImage || engine.main}
              >
                {engine.main}
              </div>
              {engine.sub && (
                <div className="mt-0.5 truncate text-[13px] text-foreground/70" title={engine.sub}>
                  {engine.sub}
                </div>
              )}
            </div>

            <div className="min-w-0 px-4 py-3">
              <div className="text-[13px] font-medium text-foreground/70">Модели</div>
              <div
                className="mt-1 flex min-w-0 items-center gap-2 text-[15px] font-semibold text-foreground"
                title={models.title}
              >
                {models.logos.length > 0 && (
                  <span className="flex shrink-0 -space-x-1.5">
                    {models.logos.slice(0, 4).map((name) => (
                      <span key={name} className="rounded-md ring-2 ring-background">
                        <ModelLogo name={name} size={20} />
                      </span>
                    ))}
                  </span>
                )}
                <span className="truncate">{models.main}</span>
              </div>
            </div>

            <div className="min-w-0 px-4 py-3">
              <div className="flex items-center gap-1 text-[13px] font-medium text-foreground/70">
                Прогоны
                <InfoHint>Сколько тестов стенд выполнил и отправил в «Тесты скорости».</InfoHint>
              </div>
              <div className="mt-1 truncate text-[15px] font-semibold text-foreground tabular-nums">
                {stand.runningJobsCount > 0
                  ? `В работе: ${stand.runningJobsCount}`
                  : `Выполнено: ${number(stand.completedJobsCount)}`}
              </div>
              <div className="mt-0.5 truncate text-[13px] text-foreground/70">
                {failedCount > 0 ? (
                  <span className="font-medium text-destructive-text">
                    с ошибкой: {failedCount}
                  </span>
                ) : (
                  (activity ?? 'без ошибок')
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Раскрытая часть */}
      {expanded && !stand.draft && (
        <div className="space-y-4 border-t border-border bg-muted/15 p-4 sm:p-5">
          {stand.status === 'CONNECTING' && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-200 bg-sky-50 px-3.5 py-2.5 text-sm text-sky-900">
              <span className="flex items-center gap-2">
                <Icon
                  icon="solar:refresh-linear"
                  className="size-4 shrink-0 animate-spin text-sky-600"
                  aria-hidden="true"
                />
                {connectingInfo.text}
              </span>
              {canManage && (
                <Button type="button" variant="outline" size="xs" onClick={() => onEdit(stand)}>
                  {connectingInfo.action}
                </Button>
              )}
            </div>
          )}

          {stand.comment && (
            <p className="rounded-lg border border-border bg-background px-3 py-2 text-xs text-muted-foreground">
              {stand.comment}
            </p>
          )}

          {stand.models.length > 2 && (
            <div className="space-y-2">
              <h3 className="text-sm font-semibold text-foreground">
                Поддерживаемые модели ({stand.models.length})
              </h3>
              <div className="flex flex-wrap gap-1.5">
                {stand.models.map((model) => (
                  <Badge
                    key={model.id}
                    variant="outline"
                    className="bg-background font-normal text-foreground"
                    title={model.hfId ?? undefined}
                  >
                    {model.name}
                  </Badge>
                ))}
              </div>
            </div>
          )}

          {stand.ssh?.enabled && (
            <StandStorage
              stand={stand}
              busy={stand.runningJobsCount > 0}
              canDeleteModel={canManage}
              onChanged={onChanged}
            />
          )}

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-foreground">
                Тесты стенда ({standJobs.length})
              </h3>
              {showJobTools && (
                <Link
                  to={`/tests?tab=jobs&q=${encodeURIComponent(stand.name)}`}
                  className="text-xs font-medium text-link hover:underline"
                >
                  Все заявки стенда
                </Link>
              )}
            </div>

            {showJobTools && (
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative min-w-56 flex-1 sm:max-w-xs">
                  <Icon
                    icon="solar:magnifier-linear"
                    className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <Input
                    type="search"
                    aria-label={`Поиск тестов стенда ${stand.name}`}
                    placeholder="№ заявки, № теста или модель"
                    value={jobQuery}
                    onChange={(event) => {
                      setJobQuery(event.target.value);
                      setJobPage(1);
                    }}
                    className="h-9 bg-background pl-9"
                  />
                </div>
                <div
                  role="group"
                  aria-label="Фильтр тестов по статусу"
                  className="inline-flex flex-wrap gap-1 rounded-lg border border-border bg-muted/50 p-1"
                >
                  {JOB_FILTERS.map((item) => {
                    const active = jobFilter === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => {
                          setJobFilter(item.id);
                          setJobPage(1);
                        }}
                        className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                          active
                            ? 'bg-background text-foreground shadow-xs'
                            : 'text-muted-foreground hover:text-foreground'
                        }`}
                      >
                        {item.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {standJobs.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border bg-background py-5 text-center text-xs text-muted-foreground">
                Тестов на этом стенде пока не было. Нажмите «Запустить тест» вверху карточки.
              </div>
            ) : pageJobs.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border bg-background py-5 text-center text-xs text-muted-foreground">
                Ничего не найдено.{' '}
                <button
                  type="button"
                  className="font-medium text-link hover:underline"
                  onClick={() => {
                    setJobQuery('');
                    setJobFilter('ALL');
                    setJobPage(1);
                  }}
                >
                  Сбросить фильтры
                </button>
              </div>
            ) : (
              <div className="min-w-0 overflow-hidden rounded-xl border border-border bg-background">
                <Table aria-label={`Тесты стенда ${stand.name}`}>
                  <TableHeader>
                    <TableRow className="border-b border-navy hover:bg-transparent">
                      <TableHead scope="col" className="px-3 py-2 font-bold text-brand">
                        №
                      </TableHead>
                      <TableHead scope="col" className="px-3 py-2 font-bold text-brand">
                        Модель
                      </TableHead>
                      <TableHead scope="col" className="px-3 py-2 font-bold text-brand">
                        Параметры
                      </TableHead>
                      <TableHead scope="col" className="px-3 py-2 font-bold text-brand">
                        Статус
                      </TableHead>
                      <TableHead scope="col" className="px-3 py-2 font-bold text-brand">
                        Результат
                      </TableHead>
                      <TableHead scope="col" className="px-3 py-2 font-bold text-brand">
                        Время
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {pageJobs.map((job) => {
                      const statusView = JOB_STATUS_VIEW[job.status];
                      const source = testSourceMeta(job.sourceType);
                      const progress = jobProgressLabel(job.progressStage);
                      const cancelling = cancellingJobIds.includes(job.id);
                      const canCancel =
                        canManage &&
                        (job.status === 'QUEUED' ||
                          job.status === 'ASSIGNED' ||
                          job.status === 'RUNNING');
                      const loadText = [
                        job.load?.inputTokens != null || job.load?.outputTokens != null
                          ? `${number(job.load?.inputTokens)} / ${number(job.load?.outputTokens)} ток.`
                          : null,
                        job.load?.concurrency != null
                          ? `${number(job.load.concurrency)} паралл.`
                          : null,
                      ]
                        .filter(Boolean)
                        .join(' · ');

                      return (
                        <TableRow key={job.id}>
                          <TableCell className="px-3 py-2.5 font-medium tabular-nums">
                            {job.id}
                          </TableCell>
                          <TableCell className="min-w-32 px-3 py-2.5 whitespace-normal">
                            <div className="font-medium text-foreground">
                              {displayText(job.variant?.model?.name) ?? '–'}
                            </div>
                          </TableCell>
                          <TableCell className="px-3 py-2.5 text-xs whitespace-normal text-muted-foreground tabular-nums">
                            {loadText || '–'}
                          </TableCell>
                          <TableCell className="px-3 py-2.5 whitespace-normal">
                            <div className="flex flex-col items-start gap-1">
                              <Badge variant="secondary" className={statusView?.className}>
                                {statusView?.label ?? 'Статус неизвестен'}
                              </Badge>
                              {(job.status === 'ASSIGNED' ||
                                job.status === 'RUNNING' ||
                                job.status === 'CANCELLING') &&
                                progress && (
                                  <span className="text-xs text-muted-foreground">
                                    {progress}
                                    {job.progressPct != null ? ` · ${job.progressPct}%` : ''}
                                  </span>
                                )}
                              {job.status === 'QUEUED' && displayText(job.routingReason) && (
                                <span className="max-w-64 text-xs whitespace-normal text-muted-foreground">
                                  {displayText(job.routingReason)}
                                </span>
                              )}
                            </div>
                          </TableCell>
                          <TableCell className="px-3 py-2.5 whitespace-normal">
                            {job.status === 'DONE' && job.testId != null ? (
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                                <button
                                  type="button"
                                  onClick={() => onOpenTest(job.testId!)}
                                  className="inline-flex items-center gap-1 font-semibold text-link hover:underline"
                                >
                                  Тест №{job.testId}
                                </button>
                                {source && (
                                  <span className="text-muted-foreground">· {source.label}</span>
                                )}
                              </div>
                            ) : job.status === 'FAILED' && job.error ? (
                              <ErrorText error={job.error} className="max-w-xs" />
                            ) : canCancel ? (
                              <div className="flex flex-wrap items-center gap-1.5">
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="xs"
                                  disabled={cancelling}
                                  onClick={() => onCancelJob(job.id)}
                                >
                                  {cancelling ? 'Отмена…' : 'Отменить'}
                                </Button>
                              </div>
                            ) : (
                              <span className="text-xs text-muted-foreground">–</span>
                            )}
                          </TableCell>
                          <TableCell className="px-3 py-2.5 text-xs text-muted-foreground tabular-nums">
                            <time dateTime={job.createdAt}>
                              {formatTestDate(job.createdAt, true)}
                            </time>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            )}

            <PaginationBar
              page={currentJobPage}
              pageSize={JOBS_PAGE_SIZE}
              total={filteredJobs.length}
              onPageChange={setJobPage}
            />
          </div>

          {/* Спокойная панель управления стендом */}
          {canManage && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={togglingAccepting}
                onClick={() => onToggleAccepting(stand)}
              >
                <Icon
                  icon={
                    stand.acceptingJobs ? 'solar:pause-circle-linear' : 'solar:play-circle-linear'
                  }
                  aria-hidden="true"
                />
                {stand.acceptingJobs ? 'Поставить на паузу' : 'Возобновить приём'}
              </Button>

              {stand.runningJobsCount > 0 ? (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <span className="inline-flex" tabIndex={0}>
                      <Button type="button" variant="ghost" size="sm" disabled>
                        <Icon icon="solar:trash-bin-trash-linear" aria-hidden="true" />
                        Удалить стенд
                      </Button>
                    </span>
                  </TooltipTrigger>
                  <TooltipContent>
                    Нельзя удалить стенд, пока на нём выполняются тесты ({stand.runningJobsCount})
                  </TooltipContent>
                </Tooltip>
              ) : (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={deleteDisabled}
                  className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive-text"
                  onClick={() => setConfirmDeleteOpen(true)}
                >
                  <Icon icon="solar:trash-bin-trash-linear" aria-hidden="true" />
                  Удалить стенд
                </Button>
              )}
            </div>
          )}
        </div>
      )}

      <AlertDialog
        open={confirmDeleteOpen}
        onOpenChange={(open) => !deleting && setConfirmDeleteOpen(open)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Удалить стенд «{stand.name}»?</AlertDialogTitle>
            <AlertDialogDescription>
              Стенд будет удалён из списка. Сохранённые результаты тестов останутся в каталоге.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Отмена</AlertDialogCancel>
            <AlertDialogAction
              disabled={deleting}
              onClick={(event) => {
                event.preventDefault();
                setConfirmDeleteOpen(false);
                onDelete(stand);
              }}
              className="bg-destructive text-white hover:bg-destructive/90"
            >
              {deleting ? 'Удаление…' : 'Удалить'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </article>
  );
}
