// Пошаговый мастер подключения стенда (3 чистых шага: Сервер и GPU → Движок и модели → Запуск)
import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '@iconify/react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Field, FieldLabel } from '@/components/ui/field';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Choice } from '../../components/Fields';
import { Panel } from '../../components/Panel';
import { PaginationBar } from '../../components/PaginationBar';
import { EngineLogo, GpuVendorLogo } from '../../components/VendorLogo';
import { ModelLogo } from '../../components/ModelLogo';
import { ExternalRegistryForm } from './ExternalRegistryForm';
import { ManualInstall } from './ManualInstall';
import { GpuApiLookup } from './GpuApiLookup';
import { ModelApiLookup } from './ModelApiLookup';
import { Hint } from '../../components/Hint';
import { useMockup } from '../../store/MockupContext';
import { allowNotify, notify as browserNotify } from '../../notify';
import { AGENT_IMAGE_REF, INSTALLER_API, shortTag } from './utils';

export function StandWizard({
  wizardStep,
  setWizardStep,
  wizardIdentity,
  connMode,
  setConnMode,
  standForm,
  setStandForm,
  catalogGpus,
  deployableImages,
  registries,
  registryPasswords,
  onAttachExternalImage,
  onFinalizeStand,
  onOpenPool,
  onOpenRequests,
}) {
  const includeAgent = true;
  const { currentUser, pushNotification } = useMockup();
  const isAdmin = currentUser?.role === 'ADMIN';
  const scope = isAdmin ? standForm.scope || 'shared' : 'personal'; // агент ставится всегда: без него стенд не берёт заявки
  const [showCustomReg, setShowCustomReg] = useState(false);
  const [customReg, setCustomReg] = useState({
    domain: '',
    username: '',
    password: '',
    imageName: 'vllm-openai',
    imageTag: 'v0.11.2',
    kind: 'gpu',
  });
  const [selectedImages, setSelectedImages] = useState(() => {
    // По умолчанию — публичный образ: ставится без логина в закрытый Registry
    const first =
      deployableImages.find((e) => e.public && e.kind === 'gpu') ||
      deployableImages.find((e) => e.kind === 'gpu') ||
      deployableImages[0];
    return first ? [first.fullImage] : [];
  });
  const [imgQuery, setImgQuery] = useState('');
  const [imgPage, setImgPage] = useState(1);
  const imgPageSize = 4;

  const [selectedModels, setSelectedModels] = useState(['Llama-3.1-8B-Instruct', 'Qwen3-30B-A3B']);
  const [customModelInput, setCustomModelInput] = useState('');

  const [deployStep, setDeployStep] = useState(0); // 0=idle, 1..4=running, 5=done
  const [deployLogs, setDeployLogs] = useState([]);
  const [deployError, setDeployError] = useState('');
  const [manualCheck, setManualCheck] = useState(null);
  const [agentMissing, setAgentMissing] = useState(false); // SSH: движки встали, а агент нет
  const deployTimerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (deployTimerRef.current) clearInterval(deployTimerRef.current);
    };
  }, []);

  const { standId: wizardStandId, agentId: wizardAgentId, token: generatedToken } = wizardIdentity;

  const effectiveApiUrl =
    typeof window !== 'undefined' && window.location.hostname !== 'localhost'
      ? `${window.location.origin}/api`
      : 'https://dev.it-camp-5/api';

  const gpuChoiceOptions = useMemo(
    () => [
      { value: 'Своя конфигурация', note: 'Ввести вручную', vendor: 'custom' },
      { value: 'CPU (без GPU)', note: 'Симулятор / CPU', vendor: 'cpu' },
      ...catalogGpus.map((g) => ({
        value: g.name,
        note: `${g.memory} ГБ · ${g.vendor}`,
        vendor: g.vendor,
      })),
    ],
    [catalogGpus]
  );

  const resolvedHardwareLabel = useMemo(() => {
    if (standForm.gpuName === 'Своя конфигурация') {
      return standForm.customHardware.trim() || 'Своя конфигурация GPU / CPU';
    }
    if (standForm.gpuName === 'CPU (без GPU)') {
      return 'CPU · x86_64 (без GPU)';
    }
    const gpuObj = catalogGpus.find((g) => g.name === standForm.gpuName);
    const vram = gpuObj ? ` ${gpuObj.memory} ГБ` : '';
    const vendor = gpuObj?.vendor ? `${gpuObj.vendor} ` : '';
    return `${standForm.gpuCount}× ${vendor}${standForm.gpuName}${vram}`;
  }, [standForm.gpuName, standForm.gpuCount, standForm.customHardware, catalogGpus]);

  const resolvedImages = useMemo(() => {
    const list = deployableImages.filter((e) => selectedImages.includes(e.fullImage));
    return list.map((matched) => {
      const regObj = registries.find((r) => r.id === matched?.registryId);
      return { ...matched, registryUser: regObj?.username || 'deploy-token-t1' };
    });
  }, [deployableImages, selectedImages, registries]);

  const uniqueRegistries = useMemo(() => {
    const map = new Map();
    for (const img of resolvedImages) {
      if (img?.registryDomain && !map.has(img.registryDomain)) {
        map.set(img.registryDomain, img.registryUser || 'deploy-token-t1');
      }
    }
    return Array.from(map.entries()).map(([domain, user]) => ({ domain, user }));
  }, [resolvedImages]);

  const privateRegistries = uniqueRegistries.filter((r) => r.user && r.user !== 'anonymous');
  const isMetaX = /metax/i.test(resolvedHardwareLabel);
  const isCpuOnly = /cpu|без gpu/i.test(resolvedHardwareLabel);

  const simulatorsConfigObj = useMemo(() => {
    const map = {};
    for (const m of selectedModels) {
      map[m] = { baseUrl: 'http://127.0.0.1:8000', tokenizer: '/tokenizers/qwen3' };
    }
    return map;
  }, [selectedModels]);

  const simulatorsJsonPretty = useMemo(
    () => JSON.stringify(simulatorsConfigObj, null, 2),
    [simulatorsConfigObj]
  );
  const simulatorsJsonCompact = useMemo(
    () => JSON.stringify(simulatorsConfigObj),
    [simulatorsConfigObj]
  );

  // Всё, что нужно для генерации команд ручной установки (см. ManualInstall.jsx)
  const manualCfg = {
    privateRegistries,
    resolvedImages,
    includeAgent,
    isMetaX,
    isCpuOnly,
    simulatorsJsonPretty,
    simulatorsJsonCompact,
    wizardStandId,
    wizardAgentId,
    effectiveApiUrl,
    generatedToken,
    selectedModels,
    resolvedHardwareLabel,
  };

  function toggleModel(m) {
    setSelectedModels((prev) => (prev.includes(m) ? prev.filter((x) => x !== m) : [...prev, m]));
  }

  function addCustomModel() {
    const val = customModelInput.trim();
    if (!val) return;
    if (!selectedModels.includes(val)) {
      setSelectedModels((prev) => [...prev, val]);
    }
    setCustomModelInput('');
  }

  function handleAttachExternal() {
    const added = onAttachExternalImage(customReg, resolvedHardwareLabel);
    if (added) {
      setSelectedImages((prev) =>
        prev.includes(added.fullImage) ? prev : [...prev, added.fullImage]
      );
      setCustomReg({
        domain: '',
        username: '',
        password: '',
        imageName: 'vllm-openai',
        imageTag: 'v0.11.2',
        kind: 'gpu',
      });
      setShowCustomReg(false);
    }
  }

  function finishConnection(detectedHw = null, liveLogs = null, awaitingAgent = false) {
    let finalList = [...resolvedImages];
    if (showCustomReg && customReg.domain.trim() && customReg.imageName.trim()) {
      const added = onAttachExternalImage(customReg, resolvedHardwareLabel);
      if (added && !finalList.some((x) => x.fullImage === added.fullImage)) {
        finalList.push(added);
      }
      setShowCustomReg(false);
    }
    onFinalizeStand({
      enginesList: finalList,
      resolvedHardwareLabel,
      selectedModels,
      includeAgent,
      effectiveApiUrl,
      manualCheck,
      detectedHw,
      liveLogs,
      awaitingAgent,
    });
  }

  async function startSshDeployment() {
    if (deployStep > 0 && deployStep < 5) return;
    // Спросим разрешение на системные уведомления — чтобы сообщить о готовности, если вкладка в фоне
    allowNotify();
    setDeployStep(1);
    setDeployLogs([]);
    setDeployError('');

    const payload = {
      standId: wizardStandId,
      agentId: wizardAgentId,
      host: standForm.host.trim(),
      port: standForm.sshPort || '22',
      user: standForm.sshUser || 'root',
      authMethod: standForm.authMethod || 'key',
      sshSecret: standForm.sshSecret || '',
      gpuVendor: resolvedHardwareLabel,
      registries: uniqueRegistries.map((r) => ({
        domain: r.domain,
        user: r.user,
        password:
          (customReg.domain.trim() === r.domain ? customReg.password : '') ||
          registryPasswords[r.domain] ||
          '',
      })),
      images: resolvedImages.map((i) => ({ fullImage: i.fullImage, name: i.name, tag: i.tag })),
      models: selectedModels,
      apiUrl: effectiveApiUrl,
      agentToken: generatedToken,
      agentImage: includeAgent ? AGENT_IMAGE_REF : '',
    };

    try {
      const res = await fetch(`${INSTALLER_API}/api/deploy`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      const jobId = data.jobId;
      deployTimerRef.current = setInterval(async () => {
        try {
          const poll = await fetch(`${INSTALLER_API}/api/deploy/${jobId}`);
          const job = await poll.json();
          setDeployStep(job.step || 1);
          setDeployLogs(job.logs || []);
          if (job.status === 'done') {
            clearInterval(deployTimerRef.current);
            deployTimerRef.current = null;
            setDeployStep(5);
            const missing = job.agentStarted === false;
            setAgentMissing(missing);
            const host = standForm.host.trim() || 'сервер';
            pushNotification({
              title: missing ? `Стенд ${host}: движок запущен, агент — нет` : `Стенд ${host} готов`,
              body: missing
                ? 'Проверьте доступ к Registry в журнале установки'
                : 'Агент подключён, стенд принимает заявки',
              kind: missing ? 'warn' : 'success',
              href: 'stands',
            });
            browserNotify(missing ? 'Стенд: агент не запустился' : 'Стенд готов', host);
            finishConnection(job.detectedHardware || null, job.logs || null, missing);
          } else if (job.status === 'error') {
            clearInterval(deployTimerRef.current);
            deployTimerRef.current = null;
            setDeployError(job.error || 'Ошибка установки по SSH');
            setDeployStep(0);
            pushNotification({
              title: 'Установка стенда не удалась',
              body: job.error || 'Ошибка установки по SSH',
              kind: 'error',
              href: 'stands',
            });
            browserNotify('Установка стенда не удалась', job.error || '');
          }
        } catch (err) {
          clearInterval(deployTimerRef.current);
          deployTimerRef.current = null;
          setDeployError(String(err));
          setDeployStep(0);
        }
      }, 800);
    } catch (err) {
      setDeployError(
        `Не удалось подключиться к stand-installer (${INSTALLER_API}): ${err?.message || err}`
      );
      setDeployStep(0);
    }
  }

  async function handleManualCheck() {
    const hostVal = standForm.host.trim();
    setManualCheck({ loading: true, text: `Проверяем ${hostVal || 'стенд'}…` });
    try {
      const r = await fetch(`${INSTALLER_API}/api/check`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          host: hostVal,
          port: 8000,
          standId: wizardStandId,
          agentId: wizardAgentId,
          sshPort: standForm.sshPort || '22',
          sshUser: standForm.sshUser || 'root',
          authMethod: standForm.authMethod || 'key',
          sshSecret: standForm.sshSecret || '',
        }),
      });
      const d = await r.json();
      // Разделяем два факта: отвечает ли движок и запущен ли агент с НАШИМ AGENT_ID.
      // ok (стенд «привязан») — только если агент подтверждён; иначе стенд добавится как «Ожидает агента».
      if (!d.ok) {
        setManualCheck({
          ok: false,
          engine: false,
          agent: undefined,
          error: d.error || 'Стенд недоступен',
        });
      } else if (d.mode === 'ssh') {
        const engine = (d.containers || []).some((c) => c.startsWith('llm-engine'));
        const agentRunning = (d.containers || []).includes('stand-agent');
        const agent = agentRunning ? Boolean(d.agentBound) : false;
        setManualCheck({
          ok: engine && agent,
          engine,
          agent,
          agentOther: agentRunning && !d.agentBound ? d.agentId : null,
          latencyMs: d.latencyMs,
        });
      } else {
        // По HTTP видно только движок; агента подтвердит его первый опрос API после активации
        setManualCheck({ ok: false, engine: true, agent: undefined, latencyMs: d.latencyMs });
      }
    } catch (e) {
      setManualCheck({
        ok: false,
        engine: undefined,
        agent: undefined,
        error: `Сервис проверки (stand-installer, ${INSTALLER_API}) не отвечает: ${e?.message || e}`,
      });
    }
  }

  const wizFilteredImages = useMemo(() => {
    const q = imgQuery.trim().toLowerCase();
    if (!q) return deployableImages;
    return deployableImages.filter(
      (img) =>
        img.name.toLowerCase().includes(q) ||
        img.tag.toLowerCase().includes(q) ||
        (img.arch || '').toLowerCase().includes(q) ||
        (img.registryDomain || '').toLowerCase().includes(q)
    );
  }, [deployableImages, imgQuery]);

  const safeImgPage = Math.min(
    imgPage,
    Math.max(1, Math.ceil(wizFilteredImages.length / imgPageSize))
  );
  const wizShownImages = wizFilteredImages.slice(
    (safeImgPage - 1) * imgPageSize,
    safeImgPage * imgPageSize
  );

  return (
    <div className="max-w-3xl mx-auto flex flex-col gap-4">
      {/* Лаконичный индикатор 3 этапов */}
      <div className="grid grid-cols-3 gap-2">
        {[
          { num: 1, title: '1. Сервер и GPU' },
          { num: 2, title: '2. Движок и модели' },
          { num: 3, title: '3. Запуск' },
        ].map((s) => {
          const active = wizardStep === s.num;
          const passed = wizardStep > s.num;
          return (
            <button
              key={s.num}
              type="button"
              onClick={() => s.num < wizardStep && setWizardStep(s.num)}
              className={`py-2 px-3 rounded-xl border text-xs sm:text-sm font-medium transition-colors flex items-center justify-center gap-1.5 ${
                active
                  ? 'border-sky-300 bg-sky-50/80 text-sky-900 font-semibold'
                  : passed
                    ? 'border-emerald-200 bg-white text-emerald-700 cursor-pointer hover:bg-emerald-50/40'
                    : 'border-slate-200 bg-white text-slate-400 cursor-default'
              }`}
            >
              {passed && (
                <Icon icon="solar:check-circle-linear" className="text-sm text-emerald-600" />
              )}
              <span>{s.title}</span>
            </button>
          );
        })}
      </div>

      {/* Этап 1: Сервер и GPU */}
      {wizardStep === 1 && (
        <Panel
          title="Сервер и ускорители"
          sub="Выберите способ подключения и конфигурацию GPU на узле."
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mb-5">
            {[
              {
                id: 'ssh',
                icon: 'solar:shield-keyhole-linear',
                title: 'По SSH (автоустановка)',
                desc: 'Автоматический запуск движка и агента на сервере',
              },
              {
                id: 'manual',
                icon: 'solar:code-square-linear',
                title: 'Вручную (Docker / k3s)',
                desc: 'Готовая команда запуска для закрытого контура',
              },
            ].map((opt) => {
              const selected = connMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setConnMode(opt.id)}
                  className={`p-3.5 rounded-xl border text-left transition-colors flex items-start gap-3 ${
                    selected
                      ? 'border-sky-300 bg-sky-50/70'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <Icon
                    icon={opt.icon}
                    className={`text-xl shrink-0 mt-0.5 ${selected ? 'text-sky-600' : 'text-slate-400'}`}
                  />
                  <div>
                    <div className="font-semibold text-sm text-slate-900">{opt.title}</div>
                    <div className="text-xs text-slate-500 mt-0.5">{opt.desc}</div>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-3 mb-5">
            <span className="text-sm font-medium text-slate-900 inline-flex items-center gap-1.5">
              Кто сможет тестировать
              <Hint>
                {isAdmin
                  ? 'Общий стенд берёт заявки всех пользователей. Личный — только ваши, другие его не видят.'
                  : 'Стенд, который добавляет пользователь, всегда личный: его видите только вы, и он берёт только ваши заявки. Общий стенд для всех добавляет администратор.'}
              </Hint>
            </span>
            {isAdmin ? (
              <div className="inline-flex gap-1 p-1 rounded-lg border border-slate-200 bg-white">
                {[
                  ['shared', 'Все пользователи'],
                  ['personal', 'Только я'],
                ].map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setStandForm((f) => ({ ...f, scope: id }))}
                    className={`h-8 px-3 rounded-md text-sm ${
                      scope === id
                        ? 'bg-slate-900 text-white font-medium'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            ) : (
              <span className="text-xs font-medium px-2 py-1 rounded-md bg-slate-100 text-slate-700">
                Только я
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <Field>
              <FieldLabel>Название стенда</FieldLabel>
              <Input
                placeholder="gpu-cluster-02"
                value={standForm.name}
                onChange={(e) => setStandForm((f) => ({ ...f, name: e.target.value }))}
                className="h-10 rounded-lg bg-white focus-visible:ring-0 focus-visible:border-slate-900"
              />
            </Field>
            <Field>
              <FieldLabel>IP или домен</FieldLabel>
              <Input
                placeholder="10.24.19.88"
                value={standForm.host}
                onChange={(e) => setStandForm((f) => ({ ...f, host: e.target.value }))}
                className="h-10 rounded-lg bg-white focus-visible:ring-0 focus-visible:border-slate-900"
              />
            </Field>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_140px] gap-3.5 mt-3.5">
            <Choice
              id="stand-gpu-choice"
              label="Ускоритель (GPU / CPU)"
              options={gpuChoiceOptions}
              value={standForm.gpuName}
              placeholder="Поиск GPU (H100, H200, MetaX…)"
              renderPrefix={(val) => {
                const found = gpuChoiceOptions.find((o) => o.value === val);
                return <GpuVendorLogo vendorOrName={`${found?.vendor || ''} ${val}`} size={20} />;
              }}
              onChange={(v) => setStandForm((f) => ({ ...f, gpuName: v }))}
              EmptyState={GpuApiLookup}
            />
            <Field>
              <FieldLabel>Количество</FieldLabel>
              <Select
                value={standForm.gpuCount}
                disabled={
                  standForm.gpuName === 'CPU (без GPU)' || standForm.gpuName === 'Своя конфигурация'
                }
                onValueChange={(v) => setStandForm((f) => ({ ...f, gpuCount: v }))}
              >
                <SelectTrigger className="w-full h-10 rounded-lg bg-white">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {['1', '2', '4', '8', '16'].map((cnt) => (
                    <SelectItem key={cnt} value={cnt}>
                      {cnt}× GPU
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </div>

          {standForm.gpuName === 'Своя конфигурация' && (
            <Field className="mt-3.5">
              <FieldLabel>Конфигурация оборудования</FieldLabel>
              <Input
                placeholder="Например: 2× MetaX C550 64 ГБ или 1× RTX 5090 32 ГБ"
                value={standForm.customHardware}
                onChange={(e) => setStandForm((f) => ({ ...f, customHardware: e.target.value }))}
                className="h-10 rounded-lg bg-white focus-visible:ring-0 focus-visible:border-slate-900"
              />
            </Field>
          )}

          {connMode === 'ssh' && (
            <div className="mt-4 pt-4 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Field>
                <FieldLabel>Пользователь</FieldLabel>
                <Input
                  value={standForm.sshUser}
                  onChange={(e) => setStandForm((f) => ({ ...f, sshUser: e.target.value }))}
                  className="h-10 rounded-lg bg-white focus-visible:ring-0 focus-visible:border-slate-900"
                />
              </Field>
              <Field>
                <FieldLabel>Порт</FieldLabel>
                <Input
                  value={standForm.sshPort}
                  onChange={(e) => setStandForm((f) => ({ ...f, sshPort: e.target.value }))}
                  className="h-10 rounded-lg bg-white focus-visible:ring-0 focus-visible:border-slate-900"
                />
              </Field>
              <Field>
                <FieldLabel>Доступ</FieldLabel>
                <Select
                  value={standForm.authMethod}
                  onValueChange={(v) => setStandForm((f) => ({ ...f, authMethod: v }))}
                >
                  <SelectTrigger className="w-full h-10 rounded-lg bg-white">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="key">SSH-ключ</SelectItem>
                    <SelectItem value="password">Пароль</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
              <Field className="sm:col-span-3">
                <FieldLabel>
                  {standForm.authMethod === 'key' ? 'Приватный SSH-ключ' : 'Пароль'}
                </FieldLabel>
                <Input
                  type={standForm.authMethod === 'password' ? 'password' : 'text'}
                  placeholder={
                    standForm.authMethod === 'key'
                      ? '-----BEGIN OPENSSH PRIVATE KEY----- … (или оставьте пустым для ключа по умолчанию)'
                      : '••••••••••••'
                  }
                  value={standForm.sshSecret}
                  onChange={(e) => setStandForm((f) => ({ ...f, sshSecret: e.target.value }))}
                  className="h-10 rounded-lg bg-white focus-visible:ring-0 focus-visible:border-slate-900"
                />
              </Field>
            </div>
          )}

          <div className="flex justify-end mt-5">
            <Button
              onClick={() => setWizardStep(2)}
              className="rounded-xl gap-1.5 bg-slate-900 text-white hover:bg-slate-800"
            >
              Далее
              <Icon icon="solar:alt-arrow-right-linear" />
            </Button>
          </div>
        </Panel>
      )}

      {/* Этап 2: Образы и модели */}
      {wizardStep === 2 && (
        <Panel
          title="Образы движка и модели"
          sub="Выберите один или несколько образов из каталога или подключите внешний Registry."
        >
          <div className="flex flex-col gap-3">
            {/* Выбранные образы */}
            <div className="flex flex-wrap items-center gap-1.5">
              {resolvedImages.length === 0 && (
                <span className="text-xs text-slate-500">
                  Образ не выбран — отметьте хотя бы один ниже
                </span>
              )}
              {resolvedImages.map((img) => (
                <span
                  key={img.fullImage}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50/70 px-2.5 py-1 text-xs font-medium text-slate-900"
                >
                  <EngineLogo name={img.name} arch={img.arch} kind={img.kind} size={16} />
                  <span className="font-mono">
                    {img.name}:{shortTag(img.tag)}
                  </span>
                  {
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedImages((prev) => prev.filter((x) => x !== img.fullImage))
                      }
                      className="text-slate-400 hover:text-rose-600 ml-0.5"
                    >
                      ×
                    </button>
                  }
                </span>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="relative flex-1 min-w-[200px]">
                <Icon
                  icon="solar:magnifier-linear"
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-sm"
                />
                <Input
                  placeholder="Поиск образа (vLLM, SGLang, MetaX, MindIE…)"
                  value={imgQuery}
                  onChange={(e) => {
                    setImgQuery(e.target.value);
                    setImgPage(1);
                  }}
                  className="pl-9 h-9 text-xs rounded-lg bg-white focus-visible:ring-0 focus-visible:border-slate-900"
                />
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-9 text-xs rounded-lg gap-1.5 bg-white"
                onClick={() => setShowCustomReg((v) => !v)}
              >
                <Icon
                  icon={showCustomReg ? 'solar:minus-circle-linear' : 'solar:add-circle-linear'}
                  className="text-sm"
                />
                Внешний Registry
              </Button>
            </div>

            {showCustomReg && (
              <ExternalRegistryForm
                form={customReg}
                onChange={setCustomReg}
                onSubmit={handleAttachExternal}
                onClose={() => setShowCustomReg(false)}
              />
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {wizShownImages.map((img) => {
                const checked = selectedImages.includes(img.fullImage);
                const isT1 = img.registryId === 'reg-t1';
                const isPublic =
                  img.public || ['reg-ghcr', 'reg-dockerhub'].includes(img.registryId);
                return (
                  <button
                    key={img.id}
                    type="button"
                    onClick={() =>
                      setSelectedImages((prev) =>
                        prev.includes(img.fullImage)
                          ? prev.filter((x) => x !== img.fullImage)
                          : [...prev, img.fullImage]
                      )
                    }
                    className={`flex items-center gap-2.5 rounded-xl border p-3 text-left transition-colors ${
                      checked
                        ? 'border-sky-300 bg-sky-50/70'
                        : 'border-slate-200 bg-white hover:border-slate-300'
                    }`}
                  >
                    <EngineLogo name={img.name} arch={img.arch} kind={img.kind} size={24} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="font-semibold text-xs text-slate-900 truncate">
                          {img.name}:{shortTag(img.tag)}
                        </span>
                        <span
                          title={
                            isPublic
                              ? 'Публичный Registry: логин не нужен'
                              : 'Закрытый Registry: нужен deploy-токен'
                          }
                          className={`text-[10px] px-1.5 rounded shrink-0 ${
                            isPublic
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-slate-100 text-slate-500'
                          }`}
                        >
                          {isPublic
                            ? 'публичный'
                            : isT1
                              ? 'Т1 · закрытый'
                              : img.registryDomain?.split('/')[0]}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 truncate mt-0.5">{img.arch}</div>
                    </div>
                    {checked && (
                      <Icon
                        icon="solar:check-circle-linear"
                        className="text-base text-sky-600 shrink-0"
                      />
                    )}
                  </button>
                );
              })}
            </div>

            {wizFilteredImages.length > imgPageSize && (
              <PaginationBar
                page={safeImgPage}
                pageSize={imgPageSize}
                total={wizFilteredImages.length}
                onPageChange={setImgPage}
              />
            )}
          </div>

          <div className="mt-4 pt-4 border-t border-slate-100">
            <div className="flex items-baseline justify-between gap-2 mb-2">
              <FieldLabel className="block">
                Модели на стенде <span className="font-normal text-slate-400">· необязательно</span>
              </FieldLabel>
              {selectedModels.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedModels([])}
                  className="text-xs text-slate-500 hover:text-slate-900"
                >
                  Снять все
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5 mb-2.5">
              {selectedModels.length === 0 && (
                <span className="text-xs text-slate-400 py-1.5">Пока ни одной — найдите ниже</span>
              )}
              {selectedModels.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => toggleModel(m)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-sky-300 bg-sky-50/80 text-slate-900"
                >
                  <ModelLogo name={m} size={16} />
                  <span>{m}</span>
                  <span className="text-slate-400">×</span>
                </button>
              ))}
            </div>
            <div className="flex gap-2">
              <Input
                placeholder="Найти модель: Qwen3, Llama 3.3, deepseek-ai/DeepSeek-V3…"
                value={customModelInput}
                onChange={(e) => setCustomModelInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addCustomModel();
                  }
                }}
                className="h-9 text-xs rounded-lg bg-white focus-visible:ring-0 focus-visible:border-slate-900"
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-9 rounded-lg bg-white"
                onClick={addCustomModel}
              >
                Добавить
              </Button>
            </div>
            <ModelApiLookup
              key={customModelInput.trim()}
              query={customModelInput.trim()}
              selected={selectedModels}
              onPick={(name) => {
                setSelectedModels((prev) => (prev.includes(name) ? prev : [...prev, name]));
                setCustomModelInput('');
              }}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 mt-5">
            <Button
              variant="outline"
              onClick={() => setWizardStep(1)}
              className="rounded-xl bg-white"
            >
              Назад
            </Button>
            {(resolvedImages.length === 0 || selectedModels.length === 0) && (
              <span className="text-xs text-slate-500 ml-auto">
                {resolvedImages.length === 0
                  ? 'Выберите хотя бы один образ'
                  : 'Без моделей — их скачаем при первом тесте'}
              </span>
            )}
            <Button
              disabled={resolvedImages.length === 0}
              onClick={() => {
                setDeployStep(0);
                setWizardStep(3);
              }}
              className="rounded-xl gap-1.5 bg-slate-900 text-white hover:bg-slate-800"
            >
              Далее
              <Icon icon="solar:alt-arrow-right-linear" />
            </Button>
          </div>
        </Panel>
      )}

      {/* Этап 3: Запуск */}
      {wizardStep === 3 && (
        <Panel
          title={connMode === 'ssh' ? 'Установка по SSH' : 'Ручной запуск стенда'}
          sub={
            connMode === 'ssh'
              ? `${standForm.sshUser}@${standForm.host || '10.24.19.88'} · ${resolvedHardwareLabel}`
              : `${resolvedHardwareLabel} · ${resolvedImages[0]?.name}:${shortTag(resolvedImages[0]?.tag)}`
          }
        >
          {connMode === 'ssh' ? (
            <>
              <p className="text-sm text-slate-600 mb-4">
                Установка займёт 2–5 минут, о готовности придёт уведомление.
              </p>

              <ol className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-100 mb-4">
                {[
                  {
                    step: 1,
                    title: 'Подключаемся к серверу',
                    sub: 'проверяем SSH, Docker и видеокарты',
                  },
                  {
                    step: 2,
                    title: 'Входим в Registry',
                    sub: uniqueRegistries.map((r) => r.domain.split('/')[0]).join(', '),
                  },
                  {
                    step: 3,
                    title: 'Запускаем движок',
                    sub: resolvedImages.map((i) => `${i.name}:${shortTag(i.tag)}`).join(', '),
                  },
                  {
                    step: 4,
                    title: 'Запускаем агент',
                    sub: 'стенд начнёт принимать заявки на тесты',
                  },
                ].map((item) => {
                  const done = deployStep > item.step || deployStep === 5;
                  const current = deployStep === item.step;
                  const failed = current && Boolean(deployError);
                  return (
                    <li key={item.step} className="px-4 py-3 flex items-center gap-3">
                      <span
                        className={`size-7 rounded-full grid place-items-center shrink-0 text-sm font-semibold ${
                          failed
                            ? 'bg-rose-100 text-rose-700'
                            : done
                              ? 'bg-emerald-100 text-emerald-700'
                              : current
                                ? 'bg-sky-100 text-sky-700'
                                : 'bg-slate-100 text-slate-500'
                        }`}
                      >
                        {failed ? (
                          <Icon icon="solar:danger-triangle-linear" className="text-base" />
                        ) : done ? (
                          <Icon icon="solar:check-circle-linear" className="text-base" />
                        ) : current ? (
                          <Icon icon="solar:refresh-linear" className="text-base animate-spin" />
                        ) : (
                          item.step
                        )}
                      </span>
                      <span className="min-w-0">
                        <span
                          className={`block text-[15px] font-medium ${done || current ? 'text-slate-900' : 'text-slate-500'}`}
                        >
                          {item.title}
                        </span>
                        <span className="block text-[13px] text-slate-500 truncate">
                          {item.sub}
                        </span>
                      </span>
                    </li>
                  );
                })}
              </ol>

              {deployError && (
                <div className="mb-3 rounded-xl bg-rose-50 border border-rose-200 p-3.5 text-sm text-rose-800">
                  {deployError}
                </div>
              )}

              {deployLogs.length > 0 && (
                <details className="mb-4 group" open={Boolean(deployError)}>
                  <summary className="cursor-pointer select-none text-sm font-medium text-slate-600 hover:text-slate-900 inline-flex items-center gap-1.5 list-none">
                    <Icon
                      icon="solar:alt-arrow-right-linear"
                      className="text-sm transition-transform group-open:rotate-90"
                    />
                    Подробный журнал установки ({deployLogs.length})
                  </summary>
                  <pre className="mt-2 max-h-56 overflow-auto rounded-xl bg-slate-900 text-slate-100 p-3.5 text-xs font-mono whitespace-pre-wrap">
                    {deployLogs.join('\n')}
                  </pre>
                </details>
              )}

              {deployStep === 5 ? (
                <div
                  className={`rounded-xl border p-4 flex flex-wrap items-center justify-between gap-3 ${
                    agentMissing
                      ? 'bg-amber-50/70 border-amber-200'
                      : 'bg-emerald-50/70 border-emerald-200'
                  }`}
                >
                  {agentMissing ? (
                    <div className="text-sm text-amber-900 flex items-start gap-2 max-w-md">
                      <Icon
                        icon="solar:danger-triangle-linear"
                        className="text-lg text-amber-600 shrink-0"
                      />
                      <span>
                        <b>Движок запущен, агент — нет.</b> Стенд добавлен со статусом «Ожидает
                        агента». Частая причина — сервер не видит закрытый Registry; подробности в
                        журнале установки.
                      </span>
                    </div>
                  ) : (
                    <div className="font-semibold text-emerald-900 flex items-center gap-2 text-sm">
                      <Icon icon="solar:check-circle-linear" className="text-lg text-emerald-600" />
                      Стенд подключён, агент привязан ({wizardAgentId})
                    </div>
                  )}
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      className="bg-slate-900 text-white hover:bg-slate-800 rounded-lg"
                      onClick={onOpenPool}
                    >
                      К стендам
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="rounded-lg bg-white"
                      onClick={onOpenRequests}
                    >
                      К заявкам
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="flex justify-between gap-2">
                  <Button
                    variant="outline"
                    disabled={deployStep > 0}
                    onClick={() => setWizardStep(2)}
                    className="rounded-xl bg-white"
                  >
                    Назад
                  </Button>
                  <Button
                    className="flex-1 rounded-xl gap-2 bg-slate-900 text-white hover:bg-slate-800"
                    disabled={deployStep > 0 && deployStep < 5}
                    onClick={startSshDeployment}
                  >
                    <Icon icon="solar:plug-circle-linear" className="text-base" />
                    {deployStep > 0 ? 'Установка…' : 'Установить и подключить'}
                  </Button>
                </div>
              )}
            </>
          ) : (
            <>
              <ManualInstall cfg={manualCfg} />

              {manualCheck && (
                <div className="mt-4 rounded-xl border border-slate-200 bg-white divide-y divide-slate-100 text-sm">
                  {manualCheck.loading ? (
                    <div className="px-4 py-3 text-slate-600 flex items-center gap-2">
                      <Icon icon="solar:refresh-linear" className="animate-spin text-sky-600" />
                      {manualCheck.text}
                    </div>
                  ) : (
                    <>
                      {[
                        {
                          label: 'Движок',
                          state: manualCheck.engine,
                          ok: `отвечает${manualCheck.latencyMs ? ` · ${manualCheck.latencyMs} мс` : ''}`,
                          bad: 'не отвечает',
                        },
                        {
                          label: 'Агент',
                          state: manualCheck.agent,
                          ok: `привязан · ${wizardAgentId}`,
                          bad: manualCheck.agentOther
                            ? `запущен с другим AGENT_ID (${manualCheck.agentOther}) — перезапустите команду агента`
                            : 'не найден',
                          unknown: 'проверим по первому опросу агента после активации',
                        },
                      ].map((row) => (
                        <div key={row.label} className="px-4 py-3 flex items-center gap-3">
                          <Icon
                            icon={
                              row.state === true
                                ? 'solar:check-circle-linear'
                                : row.state === false
                                  ? 'solar:close-circle-linear'
                                  : 'solar:clock-circle-linear'
                            }
                            className={`text-lg shrink-0 ${
                              row.state === true
                                ? 'text-emerald-600'
                                : row.state === false
                                  ? 'text-rose-600'
                                  : 'text-slate-400'
                            }`}
                          />
                          <span className="w-16 font-medium text-slate-900">{row.label}</span>
                          <span className="text-slate-600 min-w-0">
                            {row.state === true
                              ? row.ok
                              : row.state === false
                                ? row.bad
                                : row.unknown}
                          </span>
                        </div>
                      ))}
                      {manualCheck.error && (
                        <div className="px-4 py-3 text-xs text-slate-500">{manualCheck.error}</div>
                      )}
                    </>
                  )}
                </div>
              )}

              <div className="flex flex-wrap justify-between gap-2 mt-4">
                <Button
                  variant="outline"
                  onClick={() => setWizardStep(2)}
                  className="rounded-xl bg-white"
                >
                  Назад
                </Button>
                <Button
                  variant="outline"
                  className="rounded-xl gap-1.5 bg-white"
                  disabled={manualCheck?.loading}
                  onClick={handleManualCheck}
                >
                  <Icon icon="solar:refresh-linear" className="text-sm" />
                  Проверить связь
                </Button>
                <Button
                  className="flex-1 rounded-xl gap-1.5 bg-slate-900 text-white hover:bg-slate-800"
                  onClick={() => {
                    finishConnection();
                    onOpenPool();
                  }}
                >
                  <Icon icon="solar:check-circle-linear" className="text-base" />
                  {manualCheck?.ok ? 'Активировать стенд' : 'Добавить и ждать агента'}
                </Button>
              </div>
            </>
          )}
        </Panel>
      )}
    </div>
  );
}
