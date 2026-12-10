import {
  useEffect,
  useRef,
  useState,
  type ClipboardEvent,
  type FormEvent,
  type ReactNode,
} from 'react';
import { Icon } from '@iconify/react';
import { toast } from 'sonner';
import { api, getApiError } from '@/api';
import type {
  AiModel,
  Gpu,
  ServerPlatform,
  Stand,
  StandCreated,
  StandEngineImage,
  StandInput,
  StandOnboardingMode,
  StandRegistry,
  StandSshAuthType,
  StandTask,
} from '@/api-types';
import ErrorText from '@/components/stands/ErrorText';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import { InfoHint } from '@/components/ui/info-hint';
import { Input } from '@/components/ui/input';
import { PasswordInput } from '@/components/ui/password-input';
import { normalizeEngineUrl, parseEngineAddress } from './engineAddress';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import CommandBlock from './CommandBlock';
import GpuPicker from '@/components/catalog/GpuPicker';
import { scopeOf, type ModelScope } from './modelScope';
import StandModelsAndImageFields from './StandModelsAndImageFields';
import { initialImageChoice, pickDefaultImage, resolveImageSelection } from './standImageHelpers';
import { buildEngineDockerCommand, buildEngineServeCommand } from './standUtils';
import ImageCheckDot from './ImageCheckDot';
import StatusDot from './StatusDot';
import { imageVerdict, useImageCheck } from './useImageCheck';
import { useImageCheckOnStand } from './useImageCheckOnStand';

export interface StandConnectWizardProps {
  models: AiModel[];
  gpus: Gpu[];
  platforms: ServerPlatform[];
  images: StandEngineImage[];
  registries?: StandRegistry[];
  /** Черновик, настройку которого продолжаем. */
  resumeStand?: Stand | null;
  /** Стенд создан или сохранён (в том числе черновиком). */
  onCreated: (stand: StandCreated) => void;
  onStandOnline: () => void;
  onGoToPool: () => void;
  onModelAdded?: (model: AiModel) => void;
  onGpuAdded?: (gpu: Gpu) => void;
  onImageAdded?: (image: StandEngineImage) => void;
  onRegistryAdded?: (registry: StandRegistry) => void;
}

/** Два способа: есть адрес движка или есть SSH. Всё остальное – переключатели внутри. */
type Scenario = 'API' | 'SSH';

const SCENARIOS: { id: Scenario; title: string; desc: string; icon: string; hint: ReactNode }[] = [
  {
    id: 'API',
    title: 'Есть адрес движка',
    desc: 'vLLM, SGLang или другой OpenAI-совместимый сервер',
    icon: 'solar:link-round-angle-linear',
    hint: (
      <>
        Сервис сам прогонит тест по HTTP – на стенд ничего ставить не нужно. Подходит любой
        OpenAI-совместимый сервер. Движок ещё не запущен – ниже покажем команду.
      </>
    ),
  },
  {
    id: 'SSH',
    title: 'Есть доступ по SSH',
    desc: 'Сервер или контейнер с GPU – запустим всё сами',
    icon: 'solar:server-minimalistic-linear',
    hint: (
      <>
        Сервис заходит по SSH, проверяет GPU, при необходимости ставит нужное для GPU в Docker,
        запускает движок и тест. После теста движок остаётся запущенным, а веса и образ – на диске:
        следующий тест на той же модели стартует сразу. Для другой модели или образа движок
        перезапустим сами. Docker на машине не обязателен – без него запустим движок процессом.
      </>
    ),
  },
];

function hostFromUrl(raw: string): string {
  try {
    return new URL(raw.trim()).hostname;
  } catch {
    return '';
  }
}

function LabelWithHint({
  htmlFor,
  children,
  hint,
}: {
  htmlFor?: string;
  children: ReactNode;
  hint?: ReactNode;
}) {
  return (
    <span className="flex items-center gap-1.5">
      <FieldLabel htmlFor={htmlFor}>{children}</FieldLabel>
      {hint && <InfoHint>{hint}</InfoHint>}
    </span>
  );
}

export default function StandConnectWizard({
  models,
  gpus,
  platforms,
  images,
  registries = [],
  resumeStand = null,
  onCreated,
  onStandOnline,
  onGoToPool,
  onModelAdded,
  onGpuAdded,
  onImageAdded,
  onRegistryAdded,
}: StandConnectWizardProps) {
  const r = resumeStand;
  const resumeImage = r ? initialImageChoice(r.engineImage?.id, r.engineImageRef) : null;

  // Продолжаем черновик: без GPU – со второго шага, иначе сразу к проверке
  // null – шаг выбираем сами по тому, что заполнено (при продолжении черновика)
  const [stepChoice, setStepState] = useState<1 | 2 | 3 | null>(r ? null : 1);

  // Шаг 1: способ подключения
  const [scenario, setScenario] = useState<Scenario>(r?.ssh?.enabled ? 'SSH' : 'API');
  const [name, setName] = useState(r?.name ?? '');
  const [host, setHost] = useState(r?.ssh?.host ?? r?.host ?? '');
  const [isSimulator, setIsSimulator] = useState(r?.isSimulator ?? false);

  const [apiUrl, setApiUrl] = useState(r?.api?.url ?? '');
  const [apiKey, setApiKey] = useState('');

  // Вставили кусок инструкции («http://host:8000/v1» и ключ, curl с Bearer, OPENAI_API_KEY=…) –
  // раскладываем на адрес и ключ, как ссылку на образ в реестре
  function pasteEngineAddress(event: ClipboardEvent<HTMLInputElement>) {
    const parsed = parseEngineAddress(event.clipboardData.getData('text'));
    if (!parsed) return;
    event.preventDefault();
    setApiUrl(parsed.url);
    if (parsed.apiKey) setApiKey(parsed.apiKey);
  }

  const [sshPort, setSshPort] = useState(String(r?.ssh?.port ?? 22));
  const [sshUser, setSshUser] = useState(r?.ssh?.user ?? 'root');
  const [sshAuthType, setSshAuthType] = useState<StandSshAuthType>(r?.ssh?.authType ?? 'KEY');
  const [sshSecret, setSshSecret] = useState('');
  const [sshAutoManage, setSshAutoManage] = useState(r?.ssh ? r.ssh.autoManage : true);
  const [sshWorkDir, setSshWorkDir] = useState(r?.ssh?.workDir ?? '');
  const [sshHfCacheDir, setSshHfCacheDir] = useState(r?.ssh?.hfCacheDir ?? '');
  const [enginePort, setEnginePort] = useState(String(r?.ssh?.enginePort ?? 8000));

  const [step1Error, setStep1Error] = useState('');

  // Шаг 2: железо и модели
  const [gpuId, setGpuId] = useState<number | null>(r?.gpu?.id ?? null);
  const [gpuCount, setGpuCount] = useState(String(r?.gpuCount || 1));
  const [platformId, setPlatformId] = useState(
    r?.platform?.id != null ? String(r.platform.id) : 'none'
  );
  const [imageChoice, setImageChoice] = useState<string | null>(
    resumeImage && resumeImage.imageChoice !== 'none' ? resumeImage.imageChoice : null
  );
  const [customImageRef, setCustomImageRef] = useState(resumeImage?.customImageRef ?? '');
  const [modelScope, setModelScope] = useState<ModelScope>(() =>
    r ? scopeOf(r.supportsAllModels, r.modelFamilies ?? []) : 'all'
  );
  const [modelFamilies, setModelFamilies] = useState<string[]>(r?.modelFamilies ?? []);
  const [selectedModelIds, setSelectedModelIds] = useState<number[]>(
    () => r?.models.map((item) => item.id) ?? []
  );
  const [creating, setCreating] = useState(false);
  const [step2Error, setStep2Error] = useState('');

  // Шаг 3: проверка
  const [created, setCreated] = useState<StandCreated | null>(r);
  const [liveStand, setLiveStand] = useState<Stand | null>(r);
  const finalizingRef = useRef(false);
  const [checkingApi, setCheckingApi] = useState(false);
  const [sshTask, setSshTask] = useState<StandTask | null>(null);
  const pollingTask = Boolean(sshTask && sshTask.status !== 'DONE' && sshTask.status !== 'FAILED');

  const onStandOnlineRef = useRef(onStandOnline);
  useEffect(() => {
    onStandOnlineRef.current = onStandOnline;
  }, [onStandOnline]);

  const effectiveGpuId = gpuId ?? (gpus.length === 1 ? gpus[0].id : null);

  // Образ по умолчанию подбираем под выбранную карту: CUDA-образ на MetaX не заведётся
  const defaultImage = pickDefaultImage(images, {
    isSimulator,
    gpuName: gpus.find((gpu) => gpu.id === effectiveGpuId)?.name,
  });
  const effectiveImageChoice = imageChoice ?? (defaultImage ? `img:${defaultImage.id}` : 'none');

  // Образ, который стенд будет качать, и доступен ли он: без этого шаг 2 не считается готовым
  const stepImage =
    scenario === 'SSH' ? resolveImageSelection(effectiveImageChoice, customImageRef) : null;
  const stepImageRef = stepImage
    ? stepImage.engineImageId != null
      ? (images.find((image) => image.id === stepImage.engineImageId)?.fullImage ?? '')
      : (stepImage.engineImageRef ?? '')
    : '';
  const imageCheck = useImageCheck(stepImageRef ? { ref: stepImageRef } : null);
  // Образ качает машина – решает проверка с неё; сервис лишь подсказывает, пока SSH не готов
  const savedStand = liveStand ?? created;
  const imageOnStand = savedStand?.imageOnStand ?? null;
  const sshReady =
    scenario === 'SSH' &&
    Boolean(
      savedStand?.ssh?.enabled &&
      savedStand.ssh.status === 'READY' &&
      savedStand.ssh.hasKnownHostKey
    );
  const standImageCheck = useImageCheckOnStand({
    standId: created?.id,
    imageRef: stepImageRef,
    enabled: sshReady,
    checkedRef: imageOnStand?.image,
    onStand: setLiveStand,
  });
  const imageResult = imageVerdict(
    stepImageRef,
    imageCheck,
    imageOnStand,
    standImageCheck.checking
  );
  const imageOk = !stepImageRef || (imageResult.source === 'stand' && imageResult.state === 'ok');

  // Черновик открываем на первом незаполненном шаге: без GPU или с недоступным образом – шаг 2
  const step: 1 | 2 | 3 = stepChoice ?? (r && (r.gpu || r.isSimulator) && imageOk ? 3 : 2);

  // Дошли ли до второго шага: до этого образ, GPU и платформу в стенд не пишем –
  // иначе черновик с первого шага получил бы движок по умолчанию, который никто не выбирал
  const [visitedHardware, setVisitedHardware] = useState(() =>
    Boolean(r && (r.gpu || r.engineImage || r.engineImageRef || r.platform))
  );
  const hardwareTouched = visitedHardware || step >= 2;

  const currentStand: Stand | null =
    created == null ? null : liveStand?.id === created.id ? liveStand : created;
  const isOnline = currentStand?.status === 'ONLINE';

  // Проверка прошла – стенд больше не черновик, заявки на него пойдут
  useEffect(() => {
    if (step === 3 && isOnline && currentStand?.draft) void finalize(true);
    // finalize читает актуальные поля формы
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, isOnline, currentStand?.draft]);

  // Есть ли в окружении Docker, воркер определит сам при проверке SSH
  const onboardingMode: StandOnboardingMode = scenario === 'SSH' ? 'SSH_HOST' : 'INFERENCE_API';

  function selectScenario(next: Scenario) {
    setScenario(next);
    setStep1Error('');
    if (next !== 'API') {
      setIsSimulator(false);
    }
  }

  // SSH-проверка: опрашиваем задачу воркера
  useEffect(() => {
    if (!sshTask || sshTask.status === 'DONE' || sshTask.status === 'FAILED') return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | null = null;
    let active = true;

    async function pollTask() {
      try {
        const next = await api.getStandTask(sshTask!.id, controller.signal);
        if (!active || controller.signal.aborted) return;
        setSshTask(next);
        if (next.status === 'DONE' || next.status === 'FAILED') {
          if (created) {
            const refreshed = await api.getStand(created.id, controller.signal);
            setLiveStand(refreshed);
            if (refreshed.status === 'ONLINE') {
              toast.success(`SSH-проверка пройдена, стенд «${refreshed.name}» на связи`);
              onStandOnlineRef.current();
            }
          }
          return;
        }
      } catch {
        // повторим
      }
      if (active && !controller.signal.aborted) timer = setTimeout(pollTask, 1500);
    }

    timer = setTimeout(pollTask, 1500);
    return () => {
      active = false;
      if (timer) clearTimeout(timer);
      controller.abort();
    };
  }, [sshTask, created]);

  const resolvedHost = scenario === 'API' ? hostFromUrl(apiUrl) : host.trim();
  // У готового движка модели видны сами (/v1/models) – спрашиваем только для SSH
  const showModelScope = scenario === 'SSH';

  function setStep(next: 1 | 2 | 3) {
    if (next >= 2) setVisitedHardware(true);
    setStepState(next);
  }

  function goTo(next: 1 | 2 | 3) {
    setStep(next);
  }

  /** Ошибка первого шага или пустая строка. */
  function step1Problem(): string {
    if (scenario === 'API' && !apiUrl.trim()) {
      return 'Вставьте адрес движка, например http://10.0.0.5:8000';
    }
    if (scenario === 'API' && !resolvedHost) {
      return 'Адрес движка должен начинаться с http:// или https://';
    }
    if (scenario !== 'API' && !resolvedHost) return 'Укажите IP или hostname стенда';
    if (scenario === 'SSH' && !sshUser.trim()) return 'Укажите SSH-пользователя';
    return '';
  }

  function step2Problem(): string {
    const parsedGpuCount = Number(gpuCount);
    if (!isSimulator && !effectiveGpuId) {
      return 'Выберите GPU – начните вводить название, при необходимости найдём в gpu-specs';
    }
    if (!isSimulator && (!Number.isInteger(parsedGpuCount) || parsedGpuCount < 1)) {
      return 'Количество GPU – целое число от 1';
    }
    if (showModelScope && modelScope === 'families' && modelFamilies.length === 0) {
      return 'Выберите хотя бы одно семейство';
    }
    if (showModelScope && modelScope === 'models' && selectedModelIds.length === 0) {
      return 'Добавьте хотя бы одну модель';
    }
    return '';
  }

  function buildPayload(draft: boolean): StandInput {
    const sshEnabled = scenario === 'SSH';
    const apiEnabled = scenario === 'API';
    const parsedGpuCount = Number(gpuCount);
    const { engineImageId, engineImageRef } =
      scenario === 'API' || !hardwareTouched
        ? { engineImageId: null, engineImageRef: null }
        : resolveImageSelection(effectiveImageChoice, customImageRef);
    return {
      name: name.trim() || resolvedHost,
      host: resolvedHost,
      isSimulator,
      draft,
      onboardingMode,
      // На чём гоняют тесты, известно всегда: реальный стенд – в расчёт, симулятор – демо
      verificationLevel: isSimulator ? 'SIMULATOR' : 'VERIFIED_GPU',
      acceptingJobs: true,
      maxConcurrentJobs: created?.maxConcurrentJobs ?? 1,
      supportsAllModels: !showModelScope || modelScope === 'all',
      modelFamilies: showModelScope && modelScope === 'families' ? modelFamilies : [],
      gpuId: isSimulator || !hardwareTouched ? null : effectiveGpuId,
      gpuCount: isSimulator
        ? 0
        : Number.isInteger(parsedGpuCount) && parsedGpuCount > 0
          ? parsedGpuCount
          : 1,
      platformId: hardwareTouched && platformId !== 'none' ? Number(platformId) : null,
      hardwareDescription: created?.hardwareDescription ?? null,
      engineImageId,
      engineImageRef,
      agentEnabled: false,
      sshEnabled,
      sshHost: sshEnabled ? resolvedHost : null,
      sshPort: sshEnabled ? Number(sshPort) || 22 : null,
      sshUser: sshEnabled ? sshUser.trim() : null,
      sshAuthType: sshEnabled ? sshAuthType : null,
      // Пусто – на сервере остаётся сохранённый секрет
      sshSecret: sshEnabled && sshSecret.trim() ? sshSecret : null,
      sshAutoManage: sshEnabled ? sshAutoManage : false,
      sshInstallAgent: false,
      sshWorkDir: sshWorkDir.trim() || null,
      sshHfCacheDir: sshHfCacheDir.trim() || null,
      sshEnginePort: Number(enginePort) || 8000,
      apiEnabled,
      apiUrl: apiEnabled ? apiUrl.trim() : null,
      apiKey: apiEnabled && apiKey.trim() ? apiKey.trim() : null,
      apiViaSshTunnel: false,
      apiRemotePort: Number(enginePort) || 8000,
      modelIds: showModelScope && modelScope === 'models' ? selectedModelIds : [],
      comment: created?.comment ?? null,
    };
  }

  /** Создаёт стенд или сохраняет уже созданный. Возвращает сохранённый стенд или null. */
  async function saveStand(draft: boolean, setError: (message: string) => void) {
    setCreating(true);
    try {
      const saved: StandCreated = created
        ? await api.updateStand(created.id, buildPayload(draft))
        : await api.createStand(buildPayload(draft));
      setCreated(saved);
      setLiveStand(saved);
      // Новый секрет уже на сервере – поле очищаем, пусто значит «оставить сохранённый»
      setSshSecret('');
      setApiKey('');
      onCreated(saved);
      return saved;
    } catch (cause) {
      const apiError = getApiError(cause);
      const details = Object.values(apiError.fieldErrors ?? {}).join(' · ');
      const message = apiError.message || 'Не удалось сохранить стенд';
      setError(details ? `${message}: ${details}` : message);
      return null;
    } finally {
      setCreating(false);
    }
  }

  /** «Далее»: сохраняем черновик и сразу проверяем подключение – к шагу 2 машина уже на связи. */
  async function handleStep1Next(event: FormEvent) {
    event.preventDefault();
    if (creating) return;
    const problem = step1Problem();
    setStep1Error(problem);
    if (problem) return;
    const saved = await saveStand(created?.draft === false ? false : true, setStep1Error);
    if (!saved) return;
    goTo(2);
    if (saved.ssh?.enabled && saved.ssh.status !== 'READY') {
      setSshTask(null);
      void handleInspectSsh(false, saved.id);
    } else if (saved.api?.enabled && saved.api.status !== 'READY') {
      void checkApi(saved.id);
    }
  }

  /** Сохранить и сразу проверить – с любого шага, когда всё заполнено. */
  async function handleSaveAndCheck(event?: FormEvent) {
    event?.preventDefault();
    if (creating) return;
    const problem1 = step1Problem();
    if (problem1) {
      setStep1Error(problem1);
      setStep(1);
      return;
    }
    const problem2 = step2Problem();
    if (problem2) {
      setStep2Error(problem2);
      goTo(2);
      return;
    }
    setStep1Error('');
    setStep2Error('');
    // Пока проверка не прошла – черновик; уже завершённый стенд остаётся завершённым
    const saved = await saveStand(created?.draft === false ? false : true, (message) => {
      if (step === 1) setStep1Error(message);
      else setStep2Error(message);
    });
    if (!saved) return;
    goTo(3);
    setSshTask(null);
    if (saved.api?.enabled) void checkApi(saved.id);
    else if (saved.ssh?.enabled) void handleInspectSsh(false, saved.id);
  }

  /** Остановиться и вернуться позже: сохраняем черновиком то, что уже введено. */
  async function handleSaveDraft() {
    if (creating) return;
    const problem = step1Problem();
    if (problem) {
      setStep1Error(problem);
      setStep(1);
      return;
    }
    const saved = await saveStand(true, (message) => {
      if (step === 1) setStep1Error(message);
      else setStep2Error(message);
    });
    if (!saved) return;
    toast.success(`Черновик «${saved.name}» сохранён – продолжить можно из списка стендов`);
    onGoToPool();
  }

  /** Проверка прошла или пользователь решил добавить без неё – стенд перестаёт быть черновиком. */
  async function finalize(silent = false) {
    if (!created || finalizingRef.current) return;
    finalizingRef.current = true;
    try {
      const saved = await api.updateStand(created.id, buildPayload(false));
      setCreated(saved);
      setLiveStand(saved);
      onCreated(saved);
      if (!silent) toast.success(`Стенд «${saved.name}» добавлен`);
      return saved;
    } catch (cause) {
      toast.error(getApiError(cause).message || 'Не удалось завершить настройку');
      return null;
    } finally {
      finalizingRef.current = false;
    }
  }

  async function checkApi(standId: number) {
    setCheckingApi(true);
    try {
      const updated = await api.checkStandApi(standId);
      setLiveStand(updated);
      if (updated.api?.status === 'READY') {
        toast.success(`Движок отвечает. Моделей: ${updated.api.discoveredModels.length}`);
        onStandOnlineRef.current();
      }
    } catch (cause) {
      toast.error(getApiError(cause).message || 'Не удалось проверить движок');
    } finally {
      setCheckingApi(false);
    }
  }

  async function handleInspectSsh(trustHostKey = false, standId = created?.id) {
    if (standId == null) return;
    try {
      setSshTask(await api.inspectStandSsh(standId, trustHostKey));
    } catch (cause) {
      toast.error(getApiError(cause).message || 'Не удалось запустить проверку SSH');
    }
  }

  async function handleTrustFingerprintAndRetry() {
    if (!created || !sshTask?.result) return;
    const knownHostKey = String(sshTask.result.knownHostKey ?? '');
    const hostFingerprint = String(sshTask.result.hostFingerprint ?? '');
    if (!knownHostKey) return;
    try {
      await api.trustStandHostKey(created.id, knownHostKey, hostFingerprint);
      await handleInspectSsh(true);
    } catch (cause) {
      toast.error(getApiError(cause).message || 'Не удалось закрепить ключ сервера');
    }
  }

  function handleReset() {
    setStep(1);
    setName('');
    setHost('');
    setSshSecret('');
    setApiUrl('');
    setApiKey('');
    setGpuId(null);
    setGpuCount('1');
    setPlatformId('none');
    setImageChoice(null);
    setCustomImageRef('');
    setModelScope('all');
    setModelFamilies([]);
    setSelectedModelIds([]);
    setCreated(null);
    setLiveStand(null);
    setSshTask(null);
  }

  // Что реально заполнено: шаг 1 – подключение, шаг 2 – железо сохранено в стенде,
  // шаг 3 – проверка пройдена или стенд добавлен без неё
  const hardwareSaved = Boolean(created && (created.isSimulator || created.gpu));
  const stepDone: Record<1 | 2 | 3, boolean> = {
    1: !step1Problem(),
    2: hardwareSaved && !step2Problem() && imageOk,
    3: Boolean(currentStand && !currentStand.draft),
  };
  const reachable: Record<1 | 2 | 3, boolean> = {
    1: true,
    2: stepDone[1],
    3: hardwareSaved,
  };

  const selectedImageRef = (() => {
    if (effectiveImageChoice.startsWith('img:')) {
      const id = Number(effectiveImageChoice.slice(4));
      return images.find((image) => image.id === id)?.fullImage ?? '';
    }
    return customImageRef || defaultImage?.fullImage || '';
  })();
  const hostKeyPending =
    sshTask?.status === 'DONE' && Boolean(sshTask.result?.hostKeyTrustRequired);
  const port = Number(enginePort) || 8000;

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-4">
      {/* Этапы */}
      <ol
        className="flex flex-wrap items-center gap-2 text-sm"
        aria-label="Этапы подключения стенда"
      >
        {[
          { num: 1 as const, label: 'Подключение' },
          { num: 2 as const, label: 'Железо и модели' },
          { num: 3 as const, label: 'Проверка' },
        ].map((item, index) => {
          const active = step === item.num;
          // Пройденные шаги и те, до которых уже доходили, – кликабельны в обе стороны
          // Галочка – только за заполненный шаг, а не за то, что на него заходили
          const canGoBack = item.num !== step && reachable[item.num];
          const passed = !active && stepDone[item.num];
          return (
            <li key={item.num} className="flex items-center gap-2">
              {index > 0 && <span className="h-px w-6 bg-border" aria-hidden="true" />}
              <button
                type="button"
                disabled={!canGoBack}
                onClick={() => canGoBack && setStep(item.num)}
                title={canGoBack ? `Перейти: ${item.label}` : undefined}
                aria-current={active ? 'step' : undefined}
                className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 font-medium ${
                  active
                    ? 'bg-primary/10 text-foreground'
                    : passed
                      ? 'text-emerald-700 hover:underline'
                      : 'text-muted-foreground'
                }`}
              >
                <span
                  className={`grid size-5 place-items-center rounded-full text-[11px] ${
                    active
                      ? 'bg-primary text-primary-foreground'
                      : passed
                        ? 'bg-emerald-100 text-emerald-700'
                        : 'bg-muted text-muted-foreground'
                  }`}
                >
                  {passed ? <Icon icon="solar:check-read-linear" aria-hidden="true" /> : item.num}
                </span>
                {item.label}
              </button>
            </li>
          );
        })}
      </ol>

      {/* Шаг 1 */}
      {step === 1 && (
        <form
          onSubmit={handleStep1Next}
          className="space-y-6 rounded-2xl border border-border bg-background p-6 sm:p-8"
        >
          <div
            className="grid grid-cols-1 gap-4 sm:grid-cols-2"
            role="radiogroup"
            aria-label="Способ подключения"
          >
            {SCENARIOS.map((item) => {
              const selected = scenario === item.id;
              return (
                <div
                  key={item.id}
                  className={`relative rounded-2xl border-2 transition-colors ${
                    selected
                      ? 'border-primary bg-primary/5'
                      : 'border-border hover:border-foreground/30'
                  }`}
                >
                  <button
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => selectScenario(item.id)}
                    className="flex h-full w-full flex-col items-start gap-3 p-5 pr-10 text-left sm:p-6"
                  >
                    <Icon
                      icon={item.icon}
                      className={`size-8 ${selected ? 'text-primary' : 'text-muted-foreground'}`}
                      aria-hidden="true"
                    />
                    <span>
                      <span className="block text-base font-semibold text-foreground">
                        {item.title}
                      </span>
                      <span className="mt-1 block text-sm text-muted-foreground">{item.desc}</span>
                    </span>
                  </button>
                  <span className="absolute top-4 right-4">
                    <InfoHint label={`Подробнее: ${item.title}`}>{item.hint}</InfoHint>
                  </span>
                </div>
              );
            })}
          </div>

          {scenario === 'API' && (
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-[2fr_1fr]">
              <Field>
                <LabelWithHint
                  htmlFor="wiz-api-url"
                  hint="Корень OpenAI-совместимого API. Можно вставить кусок инструкции целиком: адрес с /v1, ключ, curl-команду – адрес и ключ разложатся по полям сами. Сервис запросит /v1/models и найдёт модели."
                >
                  Адрес движка
                </LabelWithHint>
                <Input
                  id="wiz-api-url"
                  value={apiUrl}
                  onChange={(e) => setApiUrl(e.target.value)}
                  onPaste={pasteEngineAddress}
                  onBlur={() => setApiUrl((value) => normalizeEngineUrl(value))}
                  placeholder="http://10.24.19.88:8000"
                  autoFocus
                />
              </Field>
              <Field>
                <LabelWithHint
                  htmlFor="wiz-api-key"
                  hint="Только если движок запущен с --api-key. Хранится зашифрованным."
                >
                  API-ключ
                </LabelWithHint>
                <PasswordInput
                  id="wiz-api-key"
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder={
                    created?.api?.hasApiKey ? 'Сохранён – пусто, чтобы не менять' : 'необязательно'
                  }
                />
              </Field>
              <div className="flex flex-col gap-2.5 sm:col-span-2">
                <label className="flex items-center gap-2.5 text-sm text-foreground">
                  <Switch checked={isSimulator} onCheckedChange={setIsSimulator} />
                  Это симулятор, без GPU
                  <InfoHint>
                    Например, llm-d-inference-sim: отвечает как vLLM, но без видеокарты. Результаты
                    помечаются как демо.
                  </InfoHint>
                </label>
              </div>

              <details className="rounded-lg border border-dashed border-border px-3.5 py-2.5 sm:col-span-2">
                <summary className="cursor-pointer text-sm font-medium text-link">
                  Движок ещё не запущен? Покажем команду
                </summary>
                <Tabs defaultValue="docker" className="mt-3 gap-2">
                  <TabsList variant="segmented">
                    <TabsTrigger value="docker">Сервер с Docker</TabsTrigger>
                    <TabsTrigger value="container">Контейнер без Docker</TabsTrigger>
                  </TabsList>
                  <TabsContent value="docker">
                    <CommandBlock
                      title="docker run"
                      command={buildEngineDockerCommand(selectedImageRef, null, port)}
                      hint="Для NVIDIA нужны драйвер и nvidia-container-toolkit, для AMD – драйвер ROCm и ROCm-образ движка. Вместо <HF_MODEL_ID> – модель с Hugging Face, например Qwen/Qwen3-8B. ENGINE_API_KEY – любой длинный ключ, тот же впишите в поле «API-ключ» выше: порт открыт в сеть. HF_TOKEN нужен только для закрытых моделей."
                    />
                  </TabsContent>
                  <TabsContent value="container">
                    <CommandBlock
                      title="В терминале контейнера"
                      command={buildEngineServeCommand(selectedImageRef, null, port)}
                      hint={`Нужен образ с установленным движком (vLLM или SGLang) и открытый порт ${port}. Если провайдер пробрасывает его на другой внешний порт – укажите в адресе выше внешний. ENGINE_API_KEY – тот же ключ, что в поле «API-ключ» выше.`}
                    />
                  </TabsContent>
                </Tabs>
              </details>
            </div>
          )}

          {scenario === 'SSH' && (
            <div className="space-y-3.5">
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-[2fr_1fr_1fr]">
                <Field>
                  <FieldLabel htmlFor="wiz-host">IP или hostname</FieldLabel>
                  <Input
                    id="wiz-host"
                    value={host}
                    onChange={(e) => setHost(e.target.value)}
                    placeholder="10.24.19.88"
                    autoFocus
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="wiz-ssh-port">Порт</FieldLabel>
                  <Input
                    id="wiz-ssh-port"
                    type="number"
                    min={1}
                    max={65535}
                    value={sshPort}
                    onChange={(e) => setSshPort(e.target.value)}
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="wiz-ssh-user">Пользователь</FieldLabel>
                  <Input
                    id="wiz-ssh-user"
                    value={sshUser}
                    onChange={(e) => setSshUser(e.target.value)}
                  />
                </Field>
              </div>
              <Field>
                <div className="flex items-center justify-between gap-2">
                  <LabelWithHint
                    htmlFor="wiz-ssh-secret"
                    hint="Хранится зашифрованным и используется только для запуска тестов."
                  >
                    {sshAuthType === 'KEY' ? 'Приватный ключ' : 'Пароль'}
                  </LabelWithHint>
                  <button
                    type="button"
                    className="text-xs font-medium text-link hover:underline"
                    onClick={() => {
                      setSshAuthType(sshAuthType === 'KEY' ? 'PASSWORD' : 'KEY');
                      setSshSecret('');
                    }}
                  >
                    {sshAuthType === 'KEY' ? 'Войти по паролю' : 'Войти по ключу'}
                  </button>
                </div>
                {sshAuthType === 'KEY' ? (
                  <textarea
                    id="wiz-ssh-secret"
                    rows={3}
                    value={sshSecret}
                    onChange={(e) => setSshSecret(e.target.value)}
                    placeholder={
                      created?.ssh?.hasSecret
                        ? 'Сохранён – оставьте пустым, чтобы не менять'
                        : '-----BEGIN OPENSSH PRIVATE KEY-----'
                    }
                    className="w-full rounded-lg border border-input bg-background px-3 py-2 font-mono text-xs"
                  />
                ) : (
                  <PasswordInput
                    id="wiz-ssh-secret"
                    value={sshSecret}
                    onChange={(e) => setSshSecret(e.target.value)}
                    placeholder={
                      created?.ssh?.hasSecret ? 'Сохранён – оставьте пустым, чтобы не менять' : ''
                    }
                  />
                )}
              </Field>
            </div>
          )}

          <Field>
            <FieldLabel htmlFor="wiz-name">Название</FieldLabel>
            <Input
              id="wiz-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={resolvedHost || 'gpu-h100-01'}
              maxLength={255}
            />
          </Field>

          {scenario === 'SSH' && (
            <details className="group rounded-lg border border-border px-3.5 py-2.5">
              <summary className="cursor-pointer text-xs font-semibold text-muted-foreground">
                Дополнительно
              </summary>
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
                <Field>
                  <LabelWithHint
                    htmlFor="wiz-engine-port"
                    hint="На каком порту стенда поднимать движок. Если порт занят чужим процессом, тест сразу об этом скажет."
                  >
                    Порт движка
                  </LabelWithHint>
                  <Input
                    id="wiz-engine-port"
                    type="number"
                    value={enginePort}
                    onChange={(e) => setEnginePort(e.target.value)}
                  />
                </Field>
                <Field>
                  <LabelWithHint
                    htmlFor="wiz-hf-cache"
                    hint="Где хранить веса моделей. Можно не указывать: уже скачанные модели сервис найдёт сам (например, в /workspace/models или ~/.cache/huggingface)."
                  >
                    Кэш Hugging Face
                  </LabelWithHint>
                  <Input
                    id="wiz-hf-cache"
                    value={sshHfCacheDir}
                    onChange={(e) => setSshHfCacheDir(e.target.value)}
                    placeholder="$HOME/hf_cache"
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="wiz-work-dir">Рабочий каталог</FieldLabel>
                  <Input
                    id="wiz-work-dir"
                    value={sshWorkDir}
                    onChange={(e) => setSshWorkDir(e.target.value)}
                    placeholder="/workspace"
                  />
                </Field>
                <label className="flex items-center gap-2 text-xs text-foreground sm:col-span-3">
                  <Checkbox
                    checked={sshAutoManage}
                    onCheckedChange={(v) => setSshAutoManage(v === true)}
                  />
                  Сервис сам готовит стенд
                  <InfoHint>
                    Сервис сам ставит то, что нужно для GPU в Docker (для NVIDIA – Container
                    Toolkit), скачивает образ, запускает движок и перезапускает его при смене модели
                    или образа. Нужен root или sudo без пароля. Выключите, если ставить пакеты
                    нельзя или движком управляете вы сами – тогда тесты пойдут на уже запущенном
                    движке.
                  </InfoHint>
                </label>
              </div>
            </details>
          )}

          {step1Error && <FieldError>{step1Error}</FieldError>}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button type="button" variant="ghost" disabled={creating} onClick={handleSaveDraft}>
              <Icon icon="solar:diskette-linear" aria-hidden="true" />
              Сохранить черновик
            </Button>
            <div className="flex flex-wrap items-center gap-2">
              {created && (
                <Button
                  type="button"
                  variant="outline"
                  disabled={creating}
                  onClick={() => void handleSaveAndCheck()}
                >
                  {creating ? 'Сохраняем…' : 'Сохранить и проверить'}
                </Button>
              )}
              <Button type="submit" disabled={creating}>
                Далее
                <Icon icon="solar:alt-arrow-right-linear" aria-hidden="true" />
              </Button>
            </div>
          </div>
        </form>
      )}

      {/* Шаг 2 */}
      {step === 2 && (
        <form
          onSubmit={handleSaveAndCheck}
          className="space-y-6 rounded-2xl border border-border bg-background p-6 sm:p-8"
        >
          {/* Подключение проверяется сразу после шага 1 – здесь коротко его состояние */}
          {scenario === 'SSH' && savedStand?.ssh?.enabled && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-lg bg-muted/50 px-3.5 py-2.5 text-xs">
              <StatusDot stand={savedStand} />
              <span className="font-medium text-foreground">Машина</span>
              {hostKeyPending && sshTask?.result ? (
                <>
                  <span className="text-amber-900">
                    Подтвердите отпечаток ключа сервера:{' '}
                    <span className="font-mono break-all">
                      {String(sshTask.result.hostFingerprint ?? '')}
                    </span>
                  </span>
                  <Button type="button" size="xs" onClick={handleTrustFingerprintAndRetry}>
                    Доверять
                  </Button>
                </>
              ) : pollingTask || savedStand.ssh.status === 'CHECKING' ? (
                <span className="text-muted-foreground">Проверяем подключение…</span>
              ) : sshTask?.status === 'FAILED' && sshTask.error ? (
                <>
                  <ErrorText error={sshTask.error} />
                  <button
                    type="button"
                    className="font-medium text-link hover:underline"
                    onClick={() => setStep(1)}
                  >
                    Изменить подключение
                  </button>
                </>
              ) : sshReady ? (
                <span className="min-w-0 truncate text-emerald-700">
                  на связи
                  {savedStand.hardwareDescription ? ` · ${savedStand.hardwareDescription}` : ''}
                </span>
              ) : (
                <button
                  type="button"
                  className="font-medium text-link hover:underline"
                  onClick={() => void handleInspectSsh(false)}
                >
                  Проверить подключение
                </button>
              )}
            </div>
          )}

          {!isSimulator && (
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-[3fr_1fr]">
              <Field>
                <LabelWithHint
                  htmlFor="wiz-gpu"
                  hint="Ищем в каталоге. Если карты там нет – найдём в gpu-specs и добавим в каталог одним нажатием."
                >
                  GPU
                </LabelWithHint>
                <GpuPicker
                  id="wiz-gpu"
                  gpus={gpus}
                  value={effectiveGpuId}
                  onChange={setGpuId}
                  onGpuAdded={onGpuAdded}
                />
              </Field>
              <Field>
                <FieldLabel htmlFor="wiz-gpu-count">Сколько</FieldLabel>
                <Input
                  id="wiz-gpu-count"
                  type="number"
                  min={1}
                  step={1}
                  value={gpuCount}
                  onChange={(e) => setGpuCount(e.target.value)}
                />
              </Field>
            </div>
          )}

          {showModelScope ? (
            <StandModelsAndImageFields
              idPrefix="wiz"
              isSimulator={isSimulator}
              images={images}
              models={models}
              imageChoice={effectiveImageChoice}
              onImageChoiceChange={setImageChoice}
              customImageRef={customImageRef}
              onCustomImageRefChange={setCustomImageRef}
              scope={modelScope}
              onScopeChange={setModelScope}
              families={modelFamilies}
              onFamiliesChange={setModelFamilies}
              selectedModelIds={selectedModelIds}
              onSelectedModelIdsChange={setSelectedModelIds}
              onModelAdded={onModelAdded}
              registries={registries}
              onImageAdded={onImageAdded}
              onRegistryAdded={onRegistryAdded}
              imageOnStand={imageOnStand}
              standChecking={standImageCheck.checking}
              onRecheckOnStand={
                scenario !== 'SSH'
                  ? undefined
                  : sshReady
                    ? standImageCheck.recheck
                    : // SSH ещё не готов: проверяем подключение, образ проверится сам после него
                      () => void handleInspectSsh(false)
              }
            />
          ) : (
            <p className="flex items-center gap-2 rounded-lg bg-muted/50 px-4 py-3 text-sm text-muted-foreground">
              <Icon
                icon="solar:info-circle-linear"
                className="size-5 shrink-0"
                aria-hidden="true"
              />
              Модели определим сами: спросим у движка, какие у него запущены.
            </p>
          )}

          <Field className="sm:max-w-md">
            <span className="flex items-center gap-1.5">
              <FieldLabel htmlFor="wiz-platform">Серверная платформа</FieldLabel>
              <InfoHint>
                В какой сервер установлены GPU. Нужна, чтобы результат теста попал в расчёт TCO для
                этой конфигурации. Можно не указывать.
              </InfoHint>
            </span>
            <Select value={platformId} onValueChange={setPlatformId}>
              <SelectTrigger id="wiz-platform">
                <SelectValue placeholder="Не выбрана" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Не выбрана</SelectItem>
                {platforms.map((p) => (
                  <SelectItem key={p.id} value={String(p.id)}>
                    {p.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>

          {step2Error && <FieldError>{step2Error}</FieldError>}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={creating}
                onClick={() => setStep(1)}
              >
                <Icon icon="solar:alt-arrow-left-linear" aria-hidden="true" />
                Назад
              </Button>
              <Button type="button" variant="ghost" disabled={creating} onClick={handleSaveDraft}>
                <Icon icon="solar:diskette-linear" aria-hidden="true" />
                Сохранить черновик
              </Button>
            </div>
            <Button type="submit" disabled={creating}>
              {creating ? 'Сохраняем…' : 'Сохранить и проверить'}
            </Button>
          </div>
        </form>
      )}

      {/* Шаг 3 */}
      {step === 3 && created && currentStand && (
        <div className="space-y-6 rounded-2xl border border-border bg-background p-6 sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-bold text-foreground">{currentStand.name}</h2>
            <StatusDot stand={currentStand} size={12} />
          </div>

          {(!isOnline || currentStand.draft) && (
            <p className="flex items-start gap-2 rounded-lg bg-muted/50 px-3.5 py-2.5 text-sm text-muted-foreground">
              <Icon
                icon="solar:inbox-linear"
                className="mt-0.5 size-4 shrink-0"
                aria-hidden="true"
              />
              {currentStand.draft
                ? 'Стенд сохранён черновиком, чтобы его можно было проверить. Проверка пройдёт – он станет обычным стендом и начнёт брать заявки.'
                : 'Стенд добавлен. Тесты можно ставить уже сейчас – заявки подождут в очереди и запустятся, когда стенд выйдет на связь.'}
            </p>
          )}

          {/* Готовый движок */}
          {currentStand.api?.enabled && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border p-3.5">
              <div className="min-w-0 text-sm">
                <div className="truncate font-mono text-foreground">{currentStand.api.url}</div>
                {currentStand.api.status === 'READY' && (
                  <div className="text-xs text-emerald-700">
                    Отвечает · модели: {currentStand.api.discoveredModels.join(', ') || 'нет'}
                  </div>
                )}
                {currentStand.api.lastError && (
                  <div className="text-xs text-destructive-text">{currentStand.api.lastError}</div>
                )}
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={checkingApi}
                onClick={() => checkApi(currentStand.id)}
              >
                <Icon
                  icon="solar:refresh-linear"
                  className={checkingApi ? 'animate-spin' : undefined}
                  aria-hidden="true"
                />
                {checkingApi ? 'Проверяем…' : 'Проверить ещё раз'}
              </Button>
            </div>
          )}

          {/* Образ движка: с сервиса сразу, со стенда – после проверки SSH. Не блокируем */}
          {stepImageRef && imageResult.state !== 'none' && (
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-border px-3.5 py-2.5 text-xs">
              <ImageCheckDot
                checking={imageResult.state === 'checking'}
                result={
                  imageResult.state === 'checking'
                    ? null
                    : { ok: imageResult.state === 'ok', code: 'OK', message: imageResult.message }
                }
              />
              <span className="font-medium text-foreground">Образ движка</span>
              <span
                className={`min-w-0 truncate ${
                  imageResult.state === 'ok'
                    ? 'text-emerald-700'
                    : imageResult.state === 'fail'
                      ? 'text-destructive-text'
                      : 'text-muted-foreground'
                }`}
                title={imageResult.message}
              >
                {imageResult.source === 'stand' ? 'с машины: ' : 'предварительно, с сервиса: '}
                {imageResult.message}
              </span>
              {imageResult.source === 'service' && (
                <InfoHint>
                  Пока проверено только с сервиса. Образ скачивает машина – проверим с неё, как
                  только подключение будет готово. Решает её результат.
                </InfoHint>
              )}
              {imageResult.state === 'fail' && (
                <button
                  type="button"
                  className="font-medium whitespace-nowrap text-link hover:underline"
                  onClick={() => setStep(2)}
                >
                  Сменить образ
                </button>
              )}
            </div>
          )}

          {/* SSH */}
          {currentStand.ssh?.enabled && (
            <div className="space-y-2.5 rounded-lg border border-border p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-sm font-semibold">
                  Проверка SSH
                  <InfoHint>
                    Проверку выполняет исполнитель тестов сервиса. Дальше сервис сам проверяет связь
                    раз в несколько минут.
                  </InfoHint>
                </span>
                <Button
                  type="button"
                  size="sm"
                  disabled={pollingTask}
                  onClick={() => handleInspectSsh(false)}
                >
                  <Icon icon="solar:shield-check-linear" aria-hidden="true" />
                  {pollingTask ? 'Проверяем…' : 'Проверить'}
                </Button>
              </div>
              {hostKeyPending && sshTask?.result && (
                <div className="space-y-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950">
                  <div className="flex items-center gap-1.5 font-semibold">
                    Подтвердите отпечаток ключа сервера
                    <InfoHint>
                      Сверьте отпечаток с тем, что показывает провайдер или <code>ssh-keyscan</code>
                      . После подтверждения он закрепится, и подмену сервера мы заметим.
                    </InfoHint>
                  </div>
                  <div className="font-mono break-all">
                    {String(sshTask.result.hostFingerprint ?? '')}
                  </div>
                  <Button type="button" size="xs" onClick={handleTrustFingerprintAndRetry}>
                    Доверять и продолжить
                  </Button>
                </div>
              )}
              {sshTask?.status === 'DONE' && !hostKeyPending && sshTask.result && (
                <p className="text-xs text-emerald-800">
                  {sshTask.result.hasDocker
                    ? 'Движок запустим в Docker'
                    : sshTask.result.isContainer
                      ? 'Контейнер без Docker внутри – запустим движок как процесс'
                      : 'Docker не установлен – запустим движок как процесс'}
                  {sshTask.result.hasDocker || sshTask.result.hasVllmCli ? '' : ' · vLLM не найден'}
                  {sshTask.result.hardwareDescription
                    ? ` · ${String(sshTask.result.hardwareDescription)}`
                    : ''}
                </p>
              )}
              {sshTask?.status === 'FAILED' && sshTask.error && (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <ErrorText error={sshTask.error} />
                  <button
                    type="button"
                    className="text-xs font-medium text-link hover:underline"
                    onClick={() => setStep(1)}
                  >
                    Изменить подключение
                  </button>
                </div>
              )}
              {sshTask && sshTask.status === 'PENDING' && (
                <p className="text-xs text-muted-foreground">Ждём свободного исполнителя тестов…</p>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <Button type="button" variant="ghost" onClick={handleReset}>
              <Icon icon="solar:add-circle-linear" aria-hidden="true" />
              Ещё один стенд
            </Button>
            {currentStand.draft ? (
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  onClick={async () => {
                    if (await finalize()) onGoToPool();
                  }}
                >
                  Добавить без проверки
                </Button>
                <Button type="button" onClick={onGoToPool}>
                  Закончить позже
                </Button>
              </div>
            ) : (
              <Button type="button" onClick={onGoToPool}>
                Готово
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
