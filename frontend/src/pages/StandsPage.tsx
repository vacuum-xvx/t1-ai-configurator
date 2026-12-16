import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '@iconify/react';
import { useOutletContext, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { api, getApiError, type AuthUser } from '@/api';
import type {
  AiModel,
  Gpu,
  ServerPlatform,
  Stand,
  StandEngineImage,
  StandJob,
  StandRegistry,
  StandStatus,
} from '@/api-types';
import ClusterDialog from '@/components/stands/ClusterDialog';
import StandCard from '@/components/stands/StandCard';
import StandConnectWizard from '@/components/stands/StandConnectWizard';
import StandEditDialog from '@/components/stands/StandEditDialog';
import StandRegistryTab from '@/components/stands/StandRegistryTab';
import StandRunJobDialog from '@/components/stands/StandRunJobDialog';
import StandTestResultDialog from '@/components/stands/StandTestResultDialog';
import { Button } from '@/components/ui/button';
import { InfoHint } from '@/components/ui/info-hint';
import { Input } from '@/components/ui/input';
import PaginationBar from '@/components/ui/pagination-bar';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

type StandsTab = 'pool' | 'connect' | 'registry';
type StatusFilter = 'ALL' | StandStatus;

const POLL_INTERVAL_MS = 8_000;
/** Стендов на странице; больше – появляется переключатель страниц. */
const STANDS_PAGE_SIZE = 10;

const STATUS_FILTERS: { id: StatusFilter; label: string }[] = [
  { id: 'ALL', label: 'Все' },
  { id: 'ONLINE', label: 'Онлайн' },
  { id: 'CONNECTING', label: 'Ожидание' },
  { id: 'OFFLINE', label: 'Офлайн' },
];

function parseTab(raw: string | null): StandsTab {
  if (raw === 'connect' || raw === 'registry') return raw;
  return 'pool';
}

export default function StandsPage() {
  const role = useOutletContext<AuthUser | undefined>()?.role;
  const isAdmin = role === 'ADMIN';
  // Жюри смотрит стенды, но не подключает и не запускает тесты
  const readOnly = role === 'DEMO';
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = parseTab(searchParams.get('tab'));

  const [stands, setStands] = useState<Stand[]>([]);
  const [jobs, setJobs] = useState<StandJob[]>([]);
  const [models, setModels] = useState<AiModel[]>([]);
  const [gpus, setGpus] = useState<Gpu[]>([]);
  const [platforms, setPlatforms] = useState<ServerPlatform[]>([]);
  const [registries, setRegistries] = useState<StandRegistry[]>([]);
  const [images, setImages] = useState<StandEngineImage[]>([]);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState('');

  const [search, setSearch] = useState(() => searchParams.get('q') ?? '');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [standsPage, setStandsPage] = useState(1);
  const [expandedMap, setExpandedMap] = useState<Record<number, boolean>>({});
  const [wizardKey, setWizardKey] = useState(0);
  // Черновик, настройку которого продолжаем в мастере
  const [resumeStand, setResumeStand] = useState<Stand | null>(null);

  const [runJobStandId, setRunJobStandId] = useState<number | null>(null);
  const [editStandId, setEditStandId] = useState<number | null>(null);
  const [previewTestId, setPreviewTestId] = useState<number | null>(null);

  const [togglingIds, setTogglingIds] = useState<number[]>([]);
  const [deletingIds, setDeletingIds] = useState<number[]>([]);
  const [cancellingJobIds, setCancellingJobIds] = useState<number[]>([]);

  const revisionRef = useRef(0);
  const pollingBusyRef = useRef(false);
  const pendingRefreshRef = useRef(false);
  const liveSignalRef = useRef<AbortSignal | null>(null);
  const pendingCancellationsRef = useRef(new Set<number>());

  function setTab(nextTab: StandsTab) {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (nextTab === 'pool') next.delete('tab');
      else next.set('tab', nextTab);
      return next;
    });
  }

  const refreshLive = useCallback(async (force = false, signal?: AbortSignal) => {
    const effectiveSignal = signal ?? liveSignalRef.current ?? undefined;
    if (effectiveSignal?.aborted) return;
    if (pollingBusyRef.current) {
      if (force) {
        pendingRefreshRef.current = true;
      }
      return;
    }

    const executeRefresh = async () => {
      if (effectiveSignal?.aborted || pollingBusyRef.current) return;
      pollingBusyRef.current = true;
      const requestRevision = revisionRef.current;
      try {
        const [standsRes, jobsRes] = await Promise.allSettled([
          api.getStands(effectiveSignal),
          api.getStandJobs(effectiveSignal),
        ]);
        if (effectiveSignal?.aborted || requestRevision !== revisionRef.current) return;

        if (standsRes.status === 'fulfilled') {
          setStands(standsRes.value);
          setLoadError('');
        } else {
          const apiError = getApiError(standsRes.reason);
          setLoadError(apiError.message || 'Не удалось загрузить список стендов');
        }

        if (jobsRes.status === 'fulfilled') {
          setJobs(jobsRes.value);
        }
      } finally {
        pollingBusyRef.current = false;
        if (pendingRefreshRef.current) {
          pendingRefreshRef.current = false;
          if (!effectiveSignal?.aborted) {
            void Promise.resolve().then(() => executeRefresh());
          }
        }
      }
    };

    await executeRefresh();
  }, []);

  const loadAll = useCallback(async (signal?: AbortSignal) => {
    const requestRevision = ++revisionRef.current;
    try {
      const [standsRes, jobsRes, modelsRes, gpusRes, platformsRes, registriesRes, imagesRes] =
        await Promise.allSettled([
          api.getStands(signal),
          api.getStandJobs(signal),
          api.getModels(),
          api.getGpus(),
          api.getPlatforms(),
          api.getStandRegistries(signal),
          api.getStandImages(signal),
        ]);

      if (signal?.aborted || requestRevision !== revisionRef.current) return;

      if (standsRes.status === 'fulfilled') {
        setStands(standsRes.value);
        setLoadError('');
      } else {
        const apiError = getApiError(standsRes.reason);
        setLoadError(apiError.message || 'Не удалось загрузить список стендов');
      }

      if (jobsRes.status === 'fulfilled') setJobs(jobsRes.value);
      if (modelsRes.status === 'fulfilled') setModels(modelsRes.value);
      if (gpusRes.status === 'fulfilled') setGpus(gpusRes.value);
      if (platformsRes.status === 'fulfilled') setPlatforms(platformsRes.value);
      if (registriesRes.status === 'fulfilled') setRegistries(registriesRes.value);
      if (imagesRes.status === 'fulfilled') setImages(imagesRes.value);
    } finally {
      if (!signal?.aborted) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  const handleManualRefresh = useCallback(() => {
    setRefreshing(true);
    loadAll();
  }, [loadAll]);

  const refreshCatalogs = useCallback(async () => {
    const [registriesRes, imagesRes] = await Promise.allSettled([
      api.getStandRegistries(),
      api.getStandImages(),
    ]);
    if (registriesRes.status === 'fulfilled') setRegistries(registriesRes.value);
    if (imagesRes.status === 'fulfilled') setImages(imagesRes.value);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    liveSignalRef.current = controller.signal;
    void Promise.resolve().then(() => {
      if (!controller.signal.aborted) {
        return loadAll(controller.signal);
      }
      return undefined;
    });

    const timer = setInterval(() => {
      refreshLive(false, controller.signal);
    }, POLL_INTERVAL_MS);

    return () => {
      clearInterval(timer);
      controller.abort();
      liveSignalRef.current = null;
    };
  }, [loadAll, refreshLive]);

  const summary = useMemo(() => {
    const online = stands.filter((stand) => stand.status === 'ONLINE').length;
    const connecting = stands.filter((stand) => stand.status === 'CONNECTING').length;
    const offline = stands.filter((stand) => stand.status === 'OFFLINE').length;
    const simulators = stands.filter((stand) => stand.isSimulator).length;
    const realGpu = stands.length - simulators;
    const running = jobs.filter((j) =>
      ['ASSIGNED', 'RUNNING', 'CANCELLING'].includes(j.status)
    ).length;
    const queued = jobs.filter((job) => job.status === 'QUEUED').length;
    return {
      total: stands.length,
      online,
      connecting,
      offline,
      simulators,
      realGpu,
      running,
      queued,
    };
  }, [stands, jobs]);

  const runJobStand = useMemo(
    () =>
      runJobStandId == null ? null : (stands.find((stand) => stand.id === runJobStandId) ?? null),
    [stands, runJobStandId]
  );

  const editStand = useMemo(
    () => (editStandId == null ? null : (stands.find((stand) => stand.id === editStandId) ?? null)),
    [stands, editStandId]
  );

  const filteredStands = useMemo(() => {
    const query = search.trim().toLowerCase();
    return stands.filter((stand) => {
      if (statusFilter !== 'ALL' && stand.status !== statusFilter) return false;
      if (!query) return true;
      const searchable = [
        stand.name,
        stand.host,
        stand.gpu?.name,
        stand.platform?.name,
        stand.hardwareDescription,
        stand.engineImage?.fullImage,
        stand.engineImageRef,
        stand.runtime,
        ...stand.models.map((model) => `${model.name} ${model.hfId ?? ''}`),
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return searchable.includes(query);
    });
  }, [stands, search, statusFilter]);
  const standsPageCount = Math.max(1, Math.ceil(filteredStands.length / STANDS_PAGE_SIZE));
  const currentStandsPage = Math.min(standsPage, standsPageCount);
  const pageStands = filteredStands.slice(
    (currentStandsPage - 1) * STANDS_PAGE_SIZE,
    currentStandsPage * STANDS_PAGE_SIZE
  );

  async function handleToggleAccepting(stand: Stand) {
    if (togglingIds.includes(stand.id)) return;
    setTogglingIds((prev) => [...prev, stand.id]);
    try {
      const updated = await api.setStandAccepting(stand.id, !stand.acceptingJobs);
      revisionRef.current += 1;
      setStands((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      toast.success(
        updated.acceptingJobs
          ? `Стенд «${updated.name}» снова принимает заявки`
          : `Стенд «${updated.name}» поставлен на паузу`
      );
    } catch (cause) {
      const apiError = getApiError(cause);
      toast.error(apiError.message || 'Не удалось изменить статус приёма заявок');
    } finally {
      setTogglingIds((prev) => prev.filter((id) => id !== stand.id));
    }
  }

  async function handleDeleteStand(stand: Stand) {
    if (deletingIds.includes(stand.id)) return;
    setDeletingIds((prev) => [...prev, stand.id]);
    try {
      await api.deleteStand(stand.id);
      revisionRef.current += 1;
      setStands((prev) => prev.filter((item) => item.id !== stand.id));
      toast.success(`Стенд «${stand.name}» удалён`);
      refreshLive(true);
    } catch (cause) {
      const apiError = getApiError(cause);
      toast.error(apiError.message || 'Не удалось удалить стенд');
    } finally {
      setDeletingIds((prev) => prev.filter((id) => id !== stand.id));
    }
  }

  async function handleCancelJob(jobId: number) {
    if (pendingCancellationsRef.current.has(jobId)) return;
    pendingCancellationsRef.current.add(jobId);
    setCancellingJobIds((prev) => [...prev, jobId]);
    try {
      await api.cancelStandJob(jobId);
      revisionRef.current += 1;
      setJobs((prev) =>
        prev.map((job) =>
          job.id === jobId
            ? { ...job, status: job.status === 'RUNNING' ? 'CANCELLING' : 'CANCELLED' }
            : job
        )
      );
      toast.success(`Заявка №${jobId} отменена`);
      refreshLive(true);
    } catch (cause) {
      const apiError = getApiError(cause);
      toast.error(apiError.message || 'Не удалось отменить заявку');
    } finally {
      pendingCancellationsRef.current.delete(jobId);
      setCancellingJobIds((prev) => prev.filter((id) => id !== jobId));
    }
  }

  function openNewStandWizard() {
    setResumeStand(null);
    setWizardKey((prev) => prev + 1);
    setTab('connect');
  }

  function resumeDraft(stand: Stand) {
    setResumeStand(stand);
    setWizardKey((prev) => prev + 1);
    setTab('connect');
  }

  // Жюри мастер подключения не открывает, даже по прямой ссылке
  const connecting = activeTab === 'connect' && !readOnly;

  return (
    <div className="flex min-w-0 flex-col gap-5 p-4 md:p-6">
      {/* Шапка */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          {connecting ? (
            <button
              type="button"
              onClick={() => setTab('pool')}
              className="mb-1 flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
            >
              <Icon icon="solar:alt-arrow-left-linear" aria-hidden="true" />
              Стенды
            </button>
          ) : null}
          <h1 className="flex items-center gap-2 text-xl font-bold text-foreground">
            {connecting ? (resumeStand ? 'Продолжить настройку' : 'Подключить стенд') : 'Стенды'}
            {!connecting && (
              <InfoHint side="right">
                Стенд – сервер или контейнер с движком (vLLM, SGLang), на котором сервис замеряет
                реальную скорость модели. Результаты попадают в каталог тестов и уточняют расчёт.
              </InfoHint>
            )}
          </h1>
          {!connecting && stands.length > 0 && (
            <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
              <span>
                Онлайн <strong className="text-foreground tabular-nums">{summary.online}</strong> из{' '}
                <span className="tabular-nums">{summary.total}</span>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                Идёт тестов{' '}
                <strong className="text-foreground tabular-nums">{summary.running}</strong>
              </span>
              <span aria-hidden="true">·</span>
              <span className="flex items-center gap-1">
                В очереди <strong className="text-foreground tabular-nums">{summary.queued}</strong>
                <InfoHint>
                  Заявку можно поставить и на стенд не на связи: она подождёт здесь и запустится,
                  когда стенд выйдет на связь.
                </InfoHint>
              </span>
            </p>
          )}
        </div>
        {!connecting && (
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label="Обновить"
              title="Обновить"
              onClick={handleManualRefresh}
              disabled={refreshing}
            >
              <Icon
                icon="solar:refresh-linear"
                className={refreshing ? 'animate-spin' : undefined}
                aria-hidden="true"
              />
            </Button>
            {isAdmin && (
              <ClusterDialog
                stands={stands}
                models={models}
                onConnect={openNewStandWizard}
                onCreated={() => refreshLive(true)}
              />
            )}
            {!readOnly && (
              <Button type="button" onClick={openNewStandWizard}>
                <Icon icon="solar:add-circle-linear" aria-hidden="true" />
                Подключить стенд
              </Button>
            )}
          </div>
        )}
      </div>

      {connecting ? (
        <StandConnectWizard
          key={wizardKey}
          models={models}
          gpus={gpus}
          platforms={platforms}
          images={images}
          registries={registries}
          resumeStand={resumeStand}
          onModelAdded={(model) => setModels((prev) => [...prev, model])}
          onGpuAdded={(gpu) => setGpus((prev) => [...prev, gpu])}
          onImageAdded={(image) => setImages((prev) => [image, ...prev])}
          onRegistryAdded={(registry) => setRegistries((prev) => [...prev, registry])}
          onCreated={(createdStand) => {
            setExpandedMap((prev) => ({ ...prev, [createdStand.id]: true }));
            refreshLive(true);
          }}
          onStandOnline={() => {
            refreshLive(true);
          }}
          onGoToPool={() => {
            setTab('pool');
            refreshLive(true);
          }}
        />
      ) : (
        <Tabs
          value={activeTab}
          onValueChange={(value) => setTab(parseTab(value))}
          className="min-w-0 gap-4"
        >
          <TabsList variant="segmented" aria-label="Разделы стендов">
            <TabsTrigger value="pool">Стенды ({stands.length})</TabsTrigger>
            <TabsTrigger value="registry">Образы движков</TabsTrigger>
          </TabsList>

          <TabsContent value="pool" className="min-w-0 space-y-4">
            {loadError && (
              <div
                role="alert"
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/30 bg-background px-4 py-3 text-sm text-destructive"
              >
                <span>Не удалось загрузить стенды: {loadError}</span>
                <Button type="button" variant="outline" size="sm" onClick={handleManualRefresh}>
                  Повторить
                </Button>
              </div>
            )}

            {stands.length > 1 && (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="relative min-w-56 flex-1 sm:max-w-sm">
                  <Icon
                    icon="solar:magnifier-linear"
                    className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <Input
                    type="search"
                    aria-label="Поиск стендов"
                    placeholder="Поиск по названию, хосту, GPU или модели…"
                    value={search}
                    onChange={(event) => {
                      setSearch(event.target.value);
                      setStandsPage(1);
                    }}
                    className="pl-9"
                  />
                </div>

                <div
                  role="group"
                  aria-label="Фильтр по статусу стенда"
                  className="inline-flex flex-wrap gap-1 rounded-lg border border-border bg-muted/50 p-1"
                >
                  {STATUS_FILTERS.map((item) => {
                    const active = statusFilter === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setStatusFilter(item.id);
                          setStandsPage(1);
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

            {loading && stands.length === 0 ? (
              <div
                role="status"
                className="rounded-xl border border-border bg-background py-12 text-center text-sm text-muted-foreground"
              >
                Загрузка стендов…
              </div>
            ) : stands.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border bg-background px-6 py-12 text-center">
                <Icon
                  icon="solar:server-minimalistic-linear"
                  className="mx-auto size-8 text-muted-foreground"
                  aria-hidden="true"
                />
                <h2 className="mt-3 text-base font-bold text-foreground">Стендов пока нет</h2>
                <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">
                  Нужен адрес движка (vLLM, SGLang) или SSH-доступ к серверу с GPU.
                </p>
                {!readOnly && (
                  <Button type="button" className="mt-4" onClick={openNewStandWizard}>
                    <Icon icon="solar:add-circle-linear" aria-hidden="true" />
                    Подключить стенд
                  </Button>
                )}
              </div>
            ) : filteredStands.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border bg-background px-6 py-10 text-center">
                <p className="text-sm text-muted-foreground">
                  По выбранному фильтру стенды не найдены.
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="mt-3"
                  onClick={() => {
                    setSearch('');
                    setStatusFilter('ALL');
                  }}
                >
                  Сбросить фильтры
                </Button>
              </div>
            ) : (
              <div className="space-y-4">
                {pageStands.map((stand) => {
                  const expanded = expandedMap[stand.id] ?? false;
                  return (
                    <StandCard
                      key={stand.id}
                      stand={stand}
                      jobs={jobs}
                      expanded={expanded}
                      canManage={isAdmin}
                      readOnly={readOnly}
                      togglingAccepting={togglingIds.includes(stand.id)}
                      deleting={deletingIds.includes(stand.id)}
                      cancellingJobIds={cancellingJobIds}
                      onToggleExpand={() =>
                        setExpandedMap((prev) => ({
                          ...prev,
                          [stand.id]: !(prev[stand.id] ?? false),
                        }))
                      }
                      onRunJob={(selected) => setRunJobStandId(selected.id)}
                      onToggleAccepting={handleToggleAccepting}
                      onChanged={(updated) => {
                        revisionRef.current += 1;
                        setStands((prev) =>
                          prev.map((item) => (item.id === updated.id ? updated : item))
                        );
                      }}
                      onEdit={(selected) => setEditStandId(selected.id)}
                      onResume={resumeDraft}
                      onDelete={handleDeleteStand}
                      onCancelJob={handleCancelJob}
                      onOpenTest={setPreviewTestId}
                    />
                  );
                })}
                <PaginationBar
                  page={currentStandsPage}
                  pageSize={STANDS_PAGE_SIZE}
                  total={filteredStands.length}
                  onPageChange={(next) => {
                    setStandsPage(next);
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                />
              </div>
            )}
          </TabsContent>

          <TabsContent value="registry" className="min-w-0">
            <StandRegistryTab
              registries={registries}
              images={images}
              canManage={isAdmin}
              onChanged={refreshCatalogs}
            />
          </TabsContent>
        </Tabs>
      )}

      <StandRunJobDialog
        stand={runJobStand}
        models={models}
        gpus={gpus}
        onClose={() => setRunJobStandId(null)}
        onModelAdded={(model) => setModels((prev) => [...prev, model])}
        onGpuAdded={(gpu) => setGpus((prev) => [...prev, gpu])}
        onCreated={() => {
          setRunJobStandId(null);
          refreshLive(true);
        }}
      />

      <StandEditDialog
        stand={editStand}
        models={models}
        gpus={gpus}
        platforms={platforms}
        images={images}
        registries={registries}
        onImageAdded={(image) => setImages((prev) => [image, ...prev])}
        onRegistryAdded={(registry) => setRegistries((prev) => [...prev, registry])}
        onClose={() => setEditStandId(null)}
        onModelAdded={(model) => setModels((prev) => [...prev, model])}
        onGpuAdded={(gpu) => setGpus((prev) => [...prev, gpu])}
        onUpdated={(updated) => {
          revisionRef.current += 1;
          setStands((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
          setEditStandId(null);
          refreshLive(true);
        }}
        onRefreshed={(updated) => {
          revisionRef.current += 1;
          setStands((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
        }}
        onTokenRotated={() => {
          refreshLive(true);
        }}
      />

      <StandTestResultDialog testId={previewTestId} onClose={() => setPreviewTestId(null)} />
    </div>
  );
}
