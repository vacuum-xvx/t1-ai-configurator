// Экран «Стенды»:
// - Вкладка «Активные стенды»: чистые раскрывающиеся карточки стендов с SVG движков/моделей, тестом и логами
// - Вкладка «Подключить стенд»: 3-шаговый мастер (сервер и GPU → образы и модели → запуск)
// - Вкладка «Образы и Registry»: минималистичная таблица Registry и каталог образов движков
import { useMemo, useState } from 'react';
import { Icon } from '@iconify/react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Panel } from '../components/Panel';
import { PaginationBar } from '../components/PaginationBar';
import { useMockup } from '../store/MockupContext';
import { go } from '../useHashRoute';
import { StandCard } from './stands/StandCard';
import { StandWizard } from './stands/StandWizard';
import { StandRegistryTab } from './stands/StandRegistryTab';
import { StandBenchDialog } from './stands/StandBenchDialog';
import { StandDetailsSheet } from './stands/StandDetailsSheet';
import { Hint } from '../components/Hint';
import {
  AddImageDialog,
  AddRegistryDialog,
  DeleteStandDialog,
  DiagnosticsDialog,
  StandImagesDialog,
  StandLogsDialog,
} from './stands/StandDialogs';
import { ARCH_OPTIONS, createStandIdentity } from './stands/utils';
import { canSeeStand } from './stands/routing';

export default function StandsScreen() {
  const {
    stands: allStands,
    currentUser,
    registries,
    engineImages,
    catalogData,
    can,
    addRegistry,
    addEngineImage,
    connectStand,
    toggleStandJobs,
    updateStandEngine,
    removeStand,
    pushNotification,
    standRequests,
  } = useMockup();

  // Видимость: общие стенды видят все, личные — только владелец (админ видит всё)
  const stands = useMemo(
    () => allStands.filter((s) => canSeeStand(s, currentUser)),
    [allStands, currentUser]
  );
  const isAdmin = currentUser?.role === 'ADMIN';
  const [scopeFilter, setScopeFilter] = useState('all');

  const [tab, setTab] = useState('pool');
  const [diagOpen, setDiagOpen] = useState(false);

  // Раскрытые карточки стендов (первый стенд открыт по умолчанию для наглядности)
  const [expandedIds, setExpandedIds] = useState(() =>
    stands[0]?.id ? { [stands[0].id]: true } : {}
  );

  // Поиск и пагинация
  const [standQuery, setStandQuery] = useState('');
  const [standPage, setStandPage] = useState(1);
  const [standPageSize, setStandPageSize] = useState(5);

  const [regQuery, setRegQuery] = useState('');
  const [regPage, setRegPage] = useState(1);
  const [regPageSize, setRegPageSize] = useState(4);

  const [imgQuery, setImgQuery] = useState('');
  const [imgPage, setImgPage] = useState(1);
  const [imgPageSize, setImgPageSize] = useState(6);

  // Модальные окна
  const [logsStandId, setLogsStandId] = useState(null);
  const [engineDialogStandId, setEngineDialogStandId] = useState(null);
  const [selectedStandImages, setSelectedStandImages] = useState([]);
  const [confirmDeleteStand, setConfirmDeleteStand] = useState(null);
  const [benchStand, setBenchStand] = useState(null);
  const [detailsStandId, setDetailsStandId] = useState(null);

  const [addRegOpen, setAddRegOpen] = useState(false);
  const [regForm, setRegForm] = useState({ name: '', domain: '', username: '', password: '' });
  const [registryPasswords, setRegistryPasswords] = useState({});

  const [addImgOpen, setAddImgOpen] = useState(false);
  const [imgForm, setImgForm] = useState({
    registryId: registries[0]?.id || 'reg-t1',
    name: '',
    tag: 'latest',
    kind: 'gpu',
    arch: ARCH_OPTIONS[0],
    summary: '',
  });

  // Состояние мастера подключения
  const [wizardStep, setWizardStep] = useState(1);
  const [connMode, setConnMode] = useState('ssh');
  const [wizardIdentity, setWizardIdentity] = useState(createStandIdentity);
  const [standForm, setStandForm] = useState({
    name: '',
    host: '',
    sshPort: '22',
    sshUser: 'root',
    authMethod: 'key',
    sshSecret: '',
    gpuName: catalogData.gpus[1]?.name || 'H100 SXM',
    gpuCount: '2',
    customHardware: '',
    scope: '',
  });

  const deployableImages = useMemo(
    () => engineImages.filter((e) => e.kind !== 'agent'),
    [engineImages]
  );

  const activeStands = stands.filter((s) => s.status === 'active' && s.acceptingJobs);
  const logsStand = stands.find((s) => s.id === logsStandId) || null;
  const engineDialogStand = stands.find((s) => s.id === engineDialogStandId) || null;
  const detailsStand = stands.find((s) => s.id === detailsStandId) || null;

  // Сводка над списком: крупные плашки, которые видно с первого взгляда
  const kpi = useMemo(() => {
    const online = stands.filter((s) => s.latencyMs != null);
    const avgLatency = online.length
      ? Math.round(online.reduce((sum, s) => sum + s.latencyMs, 0) / online.length)
      : null;
    const jobsDone = stands.reduce((sum, s) => sum + (s.jobsDone || 0), 0);
    const jobsFailed = stands.reduce((sum, s) => sum + (s.jobsFailed || 0), 0);
    const queue = (standRequests || []).filter(
      (r) => r.status === 'queued' || r.status === 'running'
    );
    return {
      avgLatency,
      jobsDone,
      jobsFailed,
      queued: queue.filter((r) => r.status === 'queued').length,
      running: queue.filter((r) => r.status === 'running').length,
      offline: stands.filter((s) => s.status === 'offline').length,
    };
  }, [stands, standRequests]);

  const filteredStands = useMemo(() => {
    const q = standQuery.trim().toLowerCase();
    const scoped =
      scopeFilter === 'all'
        ? stands
        : scopeFilter === 'mine'
          ? stands.filter((s) => s.scope === 'personal' && s.ownerId === currentUser?.id)
          : stands.filter((s) =>
              scopeFilter === 'personal' ? s.scope === 'personal' : s.scope !== 'personal'
            );
    if (!q) return scoped;
    return scoped.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.host.toLowerCase().includes(q) ||
        (s.hardware || '').toLowerCase().includes(q) ||
        (s.engineShort || '').toLowerCase().includes(q) ||
        (s.models || []).some((m) => m.toLowerCase().includes(q))
    );
  }, [stands, standQuery, scopeFilter, currentUser]);

  const safeStandPage = Math.min(
    standPage,
    Math.max(1, Math.ceil(filteredStands.length / standPageSize))
  );
  const pagedStands = filteredStands.slice(
    (safeStandPage - 1) * standPageSize,
    safeStandPage * standPageSize
  );

  const filteredRegistries = useMemo(() => {
    const q = regQuery.trim().toLowerCase();
    if (!q) return registries;
    return registries.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        r.domain.toLowerCase().includes(q) ||
        (r.username || '').toLowerCase().includes(q)
    );
  }, [registries, regQuery]);

  const filteredImages = useMemo(() => {
    const q = imgQuery.trim().toLowerCase();
    if (!q) return engineImages;
    return engineImages.filter(
      (img) =>
        img.name.toLowerCase().includes(q) ||
        img.tag.toLowerCase().includes(q) ||
        (img.arch || '').toLowerCase().includes(q) ||
        (img.summary || '').toLowerCase().includes(q)
    );
  }, [engineImages, imgQuery]);

  const canConnect = can('stands.connect');
  const canDelete = can('stands.delete');

  function openWizard() {
    setWizardIdentity(createStandIdentity());
    setWizardStep(1);
    setTab('connect');
  }

  function handleAttachExternalImage(formState, archFallback) {
    const cleanDom = formState.domain
      .trim()
      .replace(/^https?:\/\//, '')
      .replace(/\/+$/, '');
    const cleanImg = formState.imageName.trim();
    if (!cleanDom || !cleanImg) return null;

    const reg = addRegistry({
      name: `Registry (${cleanDom.split('/')[0]})`,
      domain: cleanDom,
      username: formState.username.trim() || 'registry-user',
    });
    if (formState.password?.trim()) {
      setRegistryPasswords((prev) => ({ ...prev, [cleanDom]: formState.password.trim() }));
    }
    const createdImg = addEngineImage({
      name: cleanImg,
      tag: formState.imageTag.trim() || 'latest',
      registryId: reg.id,
      registryDomain: reg.domain,
      kind: formState.kind || 'gpu',
      arch: archFallback || 'Linux x86_64 / GPU',
    });
    pushNotification({
      title: `Образ подключён из ${reg.domain.split('/')[0]}`,
      body: `${createdImg.name}:${createdImg.tag}`,
      kind: 'success',
    });
    return { ...createdImg, registryUser: reg.username };
  }

  function handleFinalizeStand({
    enginesList,
    resolvedHardwareLabel,
    selectedModels,
    includeAgent,
    effectiveApiUrl,
    manualCheck,
    detectedHw,
    liveLogs,
    awaitingAgent,
  }) {
    const finalEngine = enginesList[0];
    const hostVal = standForm.host.trim() || (connMode === 'ssh' ? '10.24.19.88' : '10.24.22.15');
    const nameVal =
      standForm.name.trim() ||
      (connMode === 'ssh' ? `gpu-node · ${hostVal}` : `manual-stand · ${hostVal}`);

    const newId = wizardIdentity.standId;
    connectStand({
      id: newId,
      agentId: wizardIdentity.agentId,
      name: nameVal,
      subtitle:
        connMode === 'ssh'
          ? `Подключён по SSH (${standForm.sshUser}@${hostVal}:${standForm.sshPort})`
          : 'Подключён вручную (Docker / k3s)',
      host: hostVal,
      sshPort: standForm.sshPort || '22',
      sshUser: standForm.sshUser || 'root',
      containerName: enginesList.length > 1 ? 'llm-engine-1' : 'llm-engine',
      mode: connMode,
      env: 'dev',
      apiUrl: effectiveApiUrl,
      includeAgent,
      verified: connMode === 'manual' ? Boolean(manualCheck?.ok) : true,
      awaitingAgent: Boolean(awaitingAgent),
      // Пользователь всегда добавляет личный стенд; админ выбирает в мастере
      scope: isAdmin ? standForm.scope || 'shared' : 'personal',
      ownerId: currentUser?.id,
      capability:
        standForm.gpuName === 'CPU (без GPU)'
          ? { gpu: 'CPU', gpuCount: 0, vramGb: 0, simulator: true }
          : {
              gpu: standForm.gpuName,
              gpuCount: Number(standForm.gpuCount) || 1,
              vramGb:
                (catalogData.gpus.find((g) => g.name === standForm.gpuName)?.memory || 0) *
                (Number(standForm.gpuCount) || 1),
            },
      latencyMs: manualCheck?.latencyMs ?? undefined,
      hardware: detectedHw?.hardware || resolvedHardwareLabel,
      gpuShort:
        detectedHw?.gpuShort ||
        (standForm.gpuName === 'Своя конфигурация'
          ? resolvedHardwareLabel
          : standForm.gpuName === 'CPU (без GPU)'
            ? 'CPU Симулятор'
            : `${standForm.gpuCount}× ${standForm.gpuName}`),
      engineImage: finalEngine.fullImage,
      engineShort: `${finalEngine.name}:${finalEngine.tag}`,
      engines: enginesList.map((e) => ({ fullImage: e.fullImage, short: `${e.name}:${e.tag}` })),
      registryDomain: finalEngine.registryDomain,
      registryUser: finalEngine.registryUser,
      models: selectedModels,
      tokenPreview: `${wizardIdentity.token.slice(0, 12)}••••••••${wizardIdentity.token.slice(-4)}`,
      logs: liveLogs?.length ? liveLogs : undefined,
    });
    setExpandedIds((prev) => ({ ...prev, [newId]: true }));
    setWizardIdentity(createStandIdentity());
  }

  function handleSaveRegistry(e) {
    e.preventDefault();
    if (!regForm.domain.trim()) return;
    const created = addRegistry({
      name: regForm.name,
      domain: regForm.domain,
      username: regForm.username,
    });
    if (regForm.password?.trim()) {
      setRegistryPasswords((prev) => ({ ...prev, [created.domain]: regForm.password.trim() }));
    }
    pushNotification({
      title: `Registry подключён: ${created.domain}`,
      body: `Пользователь: ${created.username}`,
      kind: 'success',
    });
    setRegForm({ name: '', domain: '', username: '', password: '' });
    setAddRegOpen(false);
  }

  function handleSaveImage(e) {
    e.preventDefault();
    if (!imgForm.name.trim()) return;
    const reg = registries.find((r) => r.id === imgForm.registryId) || registries[0];
    const created = addEngineImage({
      name: imgForm.name,
      tag: imgForm.tag,
      registryId: reg.id,
      registryDomain: reg.domain,
      kind: imgForm.kind,
      arch: imgForm.arch,
      summary: imgForm.summary,
    });
    pushNotification({
      title: `Образ добавлен: ${created.name}:${created.tag}`,
      body: created.fullImage,
      kind: 'success',
    });
    setImgForm({
      registryId: registries[0]?.id || 'reg-t1',
      name: '',
      tag: 'latest',
      kind: 'gpu',
      arch: ARCH_OPTIONS[0],
      summary: '',
    });
    setAddImgOpen(false);
  }

  return (
    <div className="flex flex-col gap-5">
      {/* Чистая шапка */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-[22px] font-bold tracking-tight text-slate-900">Стенды</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Серверы, на которых агент гоняет нагрузочные тесты для каталога «Тесты скорости»
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            className="h-9 rounded-lg gap-1.5 bg-white"
            onClick={() => go('tests/requests')}
          >
            <Icon icon="solar:stopwatch-linear" className="text-base" />
            Заявки
          </Button>
          {canConnect && (
            <Button
              size="sm"
              className="h-9 rounded-lg gap-1.5 bg-slate-900 text-white hover:bg-slate-800"
              onClick={openWizard}
            >
              <Icon icon="solar:add-circle-linear" className="text-base" />
              Подключить стенд
            </Button>
          )}
        </div>
      </div>

      {/* Сводка */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          {
            label: 'Принимают заявки',
            value: `${activeStands.length} из ${stands.length}`,
            sub: kpi.offline ? `${kpi.offline} офлайн` : 'все на связи',
            subTone: kpi.offline ? 'text-rose-600' : 'text-emerald-700',
            icon: 'solar:server-path-linear',
          },
          {
            label: 'Заявки в работе',
            value: kpi.running + kpi.queued,
            sub: `${kpi.running} идёт · ${kpi.queued} в очереди`,
            icon: 'solar:stopwatch-linear',
            onClick: () => go('tests/requests'),
          },
          {
            label: 'Прогонов выполнено',
            value: kpi.jobsDone,
            sub: kpi.jobsFailed ? `${kpi.jobsFailed} с ошибкой` : 'без ошибок',
            icon: 'solar:chart-2-linear',
          },
          {
            label: 'Средний отклик агентов',
            hint: 'Среднее время ответа агентов, которые сейчас на связи. Больше 200 мс — повод проверить сеть до стенда.',
            value: kpi.avgLatency != null ? `${kpi.avgLatency} мс` : '—',
            sub: 'опрос каждые 10 с',
            icon: 'solar:bolt-linear',
          },
        ].map((k) => {
          const Tag = k.onClick ? 'button' : 'div';
          return (
            <Tag
              key={k.label}
              type={k.onClick ? 'button' : undefined}
              onClick={k.onClick}
              className={`rounded-2xl border border-slate-200 bg-white p-5 text-left flex flex-col gap-2 min-w-0 ${
                k.onClick ? 'hover:border-slate-300 transition-colors cursor-pointer' : ''
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[13px] text-slate-500 inline-flex items-center gap-1">
                  {k.label}
                  {k.hint && <Hint>{k.hint}</Hint>}
                </span>
                <Icon icon={k.icon} className="text-xl text-sky-600 shrink-0" />
              </div>
              <div className="text-[28px] leading-none font-bold tracking-tight text-slate-900 tabular-nums">
                {k.value}
              </div>
              <div className={`text-[13px] ${k.subTone || 'text-slate-500'}`}>{k.sub}</div>
            </Tag>
          );
        })}
      </div>

      <Tabs value={tab} onValueChange={setTab} className="flex flex-col gap-4">
        <TabsList className="w-fit">
          <TabsTrigger value="pool" className="rounded-lg gap-1.5 text-xs sm:text-sm">
            <Icon icon="solar:server-square-linear" className="text-base" />
            Стенды ({stands.length})
          </TabsTrigger>
          <TabsTrigger value="connect" className="rounded-lg gap-1.5 text-xs sm:text-sm">
            <Icon icon="solar:plug-circle-linear" className="text-base" />
            Подключить
          </TabsTrigger>
          <TabsTrigger value="registry" className="rounded-lg gap-1.5 text-xs sm:text-sm">
            <Icon icon="solar:layers-linear" className="text-base" />
            Образы и Registry
          </TabsTrigger>
        </TabsList>

        {/* Вкладка 1: Список стендов */}
        <TabsContent value="pool" className="flex flex-col gap-3 mt-0">
          {stands.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[220px] max-w-sm">
                <Icon
                  icon="solar:magnifier-linear"
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-sm"
                />
                <Input
                  placeholder="Поиск стенда, хоста, GPU или модели…"
                  value={standQuery}
                  onChange={(e) => {
                    setStandQuery(e.target.value);
                    setStandPage(1);
                  }}
                  className="pl-9 h-10 text-sm rounded-lg bg-white focus-visible:ring-0 focus-visible:border-slate-900"
                />
              </div>
              <div className="inline-flex gap-1 p-1 rounded-lg border border-slate-200 bg-white">
                {(isAdmin
                  ? [
                      ['all', 'Все'],
                      ['shared', 'Общие'],
                      ['personal', 'Личные'],
                    ]
                  : [
                      ['all', 'Доступные мне'],
                      ['mine', 'Мои'],
                    ]
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      setScopeFilter(id);
                      setStandPage(1);
                    }}
                    className={`h-8 px-3 rounded-md text-sm ${
                      scopeFilter === id
                        ? 'bg-slate-900 text-white font-medium'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <Hint>
                Общий стенд добавляет администратор — на нём тестируют все. Личный стенд добавляет
                пользователь — он видит его один и прогоняет на нём только свои заявки.
              </Hint>
            </div>
          )}

          {filteredStands.length === 0 ? (
            <Panel className="text-center py-12">
              <Icon
                icon="solar:server-minimalistic-linear"
                className="text-3xl text-slate-400 mx-auto mb-2"
              />
              <div className="font-semibold text-slate-900">
                {stands.length === 0 ? 'Стенды не подключены' : 'Ничего не найдено'}
              </div>
              <p className="text-sm text-slate-500 mt-1 mb-4">
                {stands.length === 0
                  ? 'Подключите сервер по SSH или разверните агент вручную.'
                  : 'Попробуйте изменить поисковый запрос.'}
              </p>
              {stands.length === 0 && (
                <Button size="sm" onClick={openWizard}>
                  Подключить стенд
                </Button>
              )}
            </Panel>
          ) : (
            <div className="flex flex-col gap-5">
              {pagedStands.map((s) => {
                const standEngines =
                  s.engines?.length > 0
                    ? s.engines
                    : [{ fullImage: s.engineImage, short: s.engineShort }];
                return (
                  <StandCard
                    key={s.id}
                    stand={s}
                    expanded={Boolean(expandedIds[s.id])}
                    onToggleExpand={() =>
                      setExpandedIds((prev) => ({ ...prev, [s.id]: !prev[s.id] }))
                    }
                    onToggleJobs={() => toggleStandJobs(s.id)}
                    onOpenImages={() => {
                      setEngineDialogStandId(s.id);
                      setSelectedStandImages(standEngines.map((e) => e.fullImage));
                    }}
                    onOpenBench={() => setBenchStand(s)}
                    onOpenLogs={() => setLogsStandId(s.id)}
                    onOpenDetails={() => setDetailsStandId(s.id)}
                    onRequestDelete={() => setConfirmDeleteStand(s)}
                    canDelete={canDelete}
                  />
                );
              })}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <PaginationBar
              page={safeStandPage}
              pageSize={standPageSize}
              total={filteredStands.length}
              onPageChange={setStandPage}
              onPageSizeChange={setStandPageSize}
              pageSizes={[5, 10, 20]}
            />
            <Button
              variant="ghost"
              size="sm"
              className="text-xs text-slate-500 gap-1.5 ml-auto"
              onClick={() => setDiagOpen(true)}
            >
              <Icon icon="solar:info-circle-linear" className="text-sm" />
              Шпаргалка по ошибкам агента
            </Button>
          </div>
        </TabsContent>

        {/* Вкладка 2: Пошаговый мастер подключения */}
        <TabsContent value="connect" className="mt-0">
          <StandWizard
            key={wizardIdentity.standId}
            wizardStep={wizardStep}
            setWizardStep={setWizardStep}
            wizardIdentity={wizardIdentity}
            connMode={connMode}
            setConnMode={setConnMode}
            standForm={standForm}
            setStandForm={setStandForm}
            catalogGpus={catalogData.gpus}
            deployableImages={deployableImages}
            registries={registries}
            registryPasswords={registryPasswords}
            onAttachExternalImage={handleAttachExternalImage}
            onFinalizeStand={handleFinalizeStand}
            onOpenPool={() => setTab('pool')}
            onOpenRequests={() => go('tests/requests')}
          />
        </TabsContent>

        {/* Вкладка 3: Образы и Registry */}
        <TabsContent value="registry" className="mt-0">
          <StandRegistryTab
            registries={filteredRegistries}
            regQuery={regQuery}
            onRegQueryChange={setRegQuery}
            regPage={regPage}
            regPageSize={regPageSize}
            onRegPageChange={setRegPage}
            onRegPageSizeChange={setRegPageSize}
            onOpenAddRegistry={() => setAddRegOpen(true)}
            images={filteredImages}
            imgQuery={imgQuery}
            onImgQueryChange={setImgQuery}
            imgPage={imgPage}
            imgPageSize={imgPageSize}
            onImgPageChange={setImgPage}
            onImgPageSizeChange={setImgPageSize}
            onOpenAddImage={() => setAddImgOpen(true)}
          />
        </TabsContent>
      </Tabs>

      {/* Модальные окна */}
      <StandDetailsSheet
        stand={detailsStand}
        onClose={() => setDetailsStandId(null)}
        onOpenLogs={() => {
          setLogsStandId(detailsStandId);
        }}
        onOpenBench={() => {
          setBenchStand(detailsStand);
        }}
        // Окна открываются поверх панели стенда — характеристики справа остаются на месте
        onOpenDiagnostics={() => setDiagOpen(true)}
      />

      <StandLogsDialog stand={logsStand} onClose={() => setLogsStandId(null)} />

      <StandImagesDialog
        stand={engineDialogStand}
        deployableImages={deployableImages}
        selectedImages={selectedStandImages}
        setSelectedImages={setSelectedStandImages}
        onAttachExternalImage={handleAttachExternalImage}
        onClose={() => setEngineDialogStandId(null)}
        onSave={() => {
          const chosenList = deployableImages.filter((e) =>
            selectedStandImages.includes(e.fullImage)
          );
          if (chosenList.length > 0 && engineDialogStand) {
            const primary = chosenList[0];
            const reg = registries.find((r) => r.id === primary.registryId);
            updateStandEngine(engineDialogStand.id, {
              engineImage: primary.fullImage,
              engineShort: `${primary.name}:${primary.tag}`,
              engines: chosenList.map((c) => ({
                fullImage: c.fullImage,
                short: `${c.name}:${c.tag}`,
              })),
              registryDomain: primary.registryDomain,
              registryUser: reg?.username,
            });
          }
          setEngineDialogStandId(null);
        }}
      />

      <StandBenchDialog
        stand={benchStand}
        defaultSshUser={standForm.sshUser}
        defaultSshPort={standForm.sshPort}
        onClose={() => setBenchStand(null)}
      />

      <AddRegistryDialog
        open={addRegOpen}
        onOpenChange={setAddRegOpen}
        form={regForm}
        setForm={setRegForm}
        onSubmit={handleSaveRegistry}
      />

      <AddImageDialog
        open={addImgOpen}
        onOpenChange={setAddImgOpen}
        registries={registries}
        form={imgForm}
        setForm={setImgForm}
        onSubmit={handleSaveImage}
      />

      <DiagnosticsDialog open={diagOpen} onOpenChange={setDiagOpen} />

      <DeleteStandDialog
        stand={confirmDeleteStand}
        onClose={() => setConfirmDeleteStand(null)}
        onConfirm={() => {
          if (confirmDeleteStand) removeStand(confirmDeleteStand.id);
          setConfirmDeleteStand(null);
        }}
      />
    </div>
  );
}
