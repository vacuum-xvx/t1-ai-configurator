import {
  Controller,
  useForm,
  useWatch,
  type FieldError as FormError,
  type FieldPath,
  type UseFormReturn,
} from 'react-hook-form';
import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import InfoHint from '@/components/ui/info-hint';
import { Icon } from '@iconify/react';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { api, getApiError, type AuthUser } from '@/api';
import type {
  AiModel,
  CalculationInput,
  Gpu,
  GpuConfiguration,
  LoadProfile,
  ServerPlatform,
} from '@/api-types';
import type { CalculationForm, ManualModelField } from '@/calculation-form';
import { cn } from '@/lib/utils';
import { CalculationTasks, type Task } from '@/components/calculation/CalculationTasks';
import ServerVariantDialog from '@/components/calculation/ServerVariantDialog';
import { switchTask, type CalculationDrafts } from '@/components/calculation/switchTask';
import { Link, useLocation, useNavigate, useOutletContext } from 'react-router';
import { Switch } from '@/components/ui/switch';
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from '@/components/ui/select';
import { useState, useEffect, useRef } from 'react';
import { flushSync } from 'react-dom';
import { toast } from 'sonner';
import ModelTiers from '@/components/calculation/ModelTiers';
import BuildModelsTask from '@/components/calculation/BuildModelsTask';
import OwnEquipmentFields, {
  OwnEquipmentOptions,
  OwnEquipmentPlacementFields,
} from '@/components/calculation/OwnEquipmentFields';
import OwnEquipmentResultPanel, {
  OwnEquipmentStandCheck,
  type OwnEquipmentCheck,
} from '@/components/result/OwnEquipmentResultPanel';
import { formatNumber, resultRows } from '@/components/result/result-data';
import SelectionModelGrid from '@/components/calculation/SelectionModelGrid';
import { loadProfiles, type LoadProfileDefaults } from '@/load-profiles';
import SelectionWizard, {
  WeightPrecisionOptions,
  type SelectionStep,
} from '@/components/calculation/SelectionWizard';
import GpuPicker from '@/components/catalog/GpuPicker';
import { GpuModelsPanel } from '@/components/catalog/GpuModelsDialog';
import ModelPicker from '@/components/catalog/ModelPicker';
import { parseWeightVariants, precisionChoices } from '@/lib/weightVariants';

const MANUAL_MODEL = 'manual';
/** Разрядности весов, которые умеет расчёт (MemoryCalculationService). */
const precisionOptions = ['FP16', 'BF16', 'FP8', 'INT8', 'INT4', 'FP4', 'NVFP4'];
/** KV-кэш хранится не ниже 4 бит с плавающей точкой: INT4 для него не предлагаем. */
const kvPrecisionOptions = ['BF16', 'FP16', 'FP8', 'INT8', 'FP4', 'NVFP4'];

// Используем те же форматы вычислений, что и PrecisionSupport на сервере.
const weightComputeFormats: Partial<Record<string, string>> = {
  BF16: 'FP16',
  INT4: 'FP16',
  NVFP4: 'FP4',
};

interface ModelField {
  name: ManualModelField;
  label: string;
  message?: string;
  validate?: (value: number) => boolean;
  optional?: boolean;
}

const manualModelFields: ModelField[] = [
  {
    name: 'paramsMrd',
    label: 'Полное число параметров N, млрд',
    message: 'Число параметров должно быть от 0,1 до 2000 млрд',
    validate: (value) => value >= 0.1 && value <= 2000,
  },
  {
    name: 'activeParamsMrd',
    label: 'Активные параметры N_акт, млрд',
    message: 'Число активных параметров должно быть больше нуля',
    validate: (value) => Number.isFinite(value) && value > 0,
    optional: true,
  },
  { name: 'layersCount', label: 'Число слоёв' },
  { name: 'attentionHeads', label: 'Число голов внимания' },
  { name: 'kvHeads', label: 'Число KV-голов' },
  { name: 'headSize', label: 'Размер головы' },
  { name: 'maxContextTokens', label: 'Максимальный контекст, токенов' },
];

const manualModelFieldNames = ['modelName', ...manualModelFields.map(({ name }) => name)] as const;

const modelFields: FieldPath<CalculationForm>[] = [
  'model',
  'weight_precision',
  ...manualModelFieldNames.map((name) => `manualModel.${name}` as const),
];
const workloadFields = ['rps', 'sessions', 'request', 'response'] as const;
const advancedFields: FieldPath<CalculationForm>[] = [
  'batch_size',
  'reserve_percent',
  'gpu',
  'server_platform',
  'kv_precision',
];

const validationOrder: FieldPath<CalculationForm>[] = [
  ...modelFields,
  ...workloadFields,
  'ttft_ms',
  'tpot_ms',
  'rack_limit',
  ...advancedFields,
];

const ownCheckFields = [
  'equipment_mode',
  'configuration',
  'gpu',
  'server_platform',
  'cards_per_server',
  'existing_servers',
  'existing_racks',
  'model',
  'weight_precision',
  'kv_precision',
  'load_profile',
  ...workloadFields,
  'ttft_ms',
  'tpot_ms',
  'batch_mode',
  'batch_size',
  'reserve_percent',
  'rack_limit',
  'n_plus_one',
] as const;

const ownDetailsFields: FieldPath<CalculationForm>[] = [
  'request',
  'response',
  'ttft_ms',
  'tpot_ms',
  'existing_racks',
  'batch_size',
  'reserve_percent',
  'kv_precision',
  'rack_limit',
];

const contextError = 'Запрос и ответ вместе превышают максимальный контекст модели';

const inlineFields: Partial<Record<string, FieldPath<CalculationForm>>> = {
  model: 'model',
  'model.modelId': 'model',
  'load.sessionsPerCopy': 'batch_size',
  'load.totalSessions': 'sessions',
  sessionsPerCopy: 'batch_size',
  totalSessions: 'sessions',
  rackLimitKw: 'rack_limit',
  gpuId: 'gpu',
  platformId: 'server_platform',
  configurationId: 'configuration',
  'equipment.cardsPerServer': 'cards_per_server',
  'equipment.servers': 'existing_servers',
  'equipment.racks': 'existing_racks',
  'load.inputTokens': 'request',
  'load.outputTokens': 'response',
  'load.targetTtftSeconds': 'ttft_ms',
  'load.targetTpotMs': 'tpot_ms',
  'load.targetRps': 'rps',
  'load.rackPowerLimitKw': 'rack_limit',
  'load.rpsReservePercent': 'reserve_percent',
  weightsPrecision: 'weight_precision',
  kvPrecision: 'kv_precision',
};

const calculationFieldLabels: Record<string, string> = {
  model: 'Модель из каталога',
  'model.modelId': 'Модель из каталога',
  'model.modelName': 'Название модели',
  'model.maxContextTokens': 'Максимальный контекст модели',
  weightsPrecision: 'Точность весов',
  kvPrecision: 'Точность KV-кэша',
  'load.inputTokens': 'Запрос',
  'load.outputTokens': 'Ответ',
  'load.contextTokens': 'Контекст',
  'load.sessionsPerCopy': 'Сессий на экземпляр',
  'load.totalSessions': 'Сессий одновременно',
  'load.targetTtftSeconds': 'TTFT',
  'load.targetTpotMs': 'TPOT',
  'load.targetRps': 'Целевой RPS',
  gpuId: 'GPU',
};

function ModelParameterField({
  field,
  form,
  error,
}: {
  field: ModelField;
  form: UseFormReturn<CalculationForm>;
  error?: FormError;
}) {
  const { name, label, message, validate, optional } = field;
  const id = 'manual-' + name;

  return (
    <Field data-invalid={!!error}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Input
        id={id}
        type="number"
        step="any"
        inputMode={validate ? 'decimal' : 'numeric'}
        placeholder={optional ? 'По умолчанию равно N' : undefined}
        aria-invalid={!!error}
        aria-describedby={error ? id + '-error' : undefined}
        {...form.register(`manualModel.${name}`, {
          required: optional ? false : 'Заполните поле',
          deps: name === 'paramsMrd' ? 'manualModel.activeParamsMrd' : undefined,
          validate: (value, values) => {
            if (optional && value === '') return true;

            const number = Number(value);
            if (validate) {
              if (!validate(number)) return message;
            } else if (!Number.isInteger(number) || number < 1 || number > 2147483647) {
              return 'Введите целое число от 1 до 2147483647';
            }

            return (
              name !== 'activeParamsMrd' ||
              !values.manualModel.paramsMrd ||
              number <= Number(values.manualModel.paramsMrd) ||
              'Число активных параметров не должно превышать полное число параметров'
            );
          },
        })}
      />
      <FieldError id={id + '-error'}>{error?.message}</FieldError>
    </Field>
  );
}

export default function CalculatePage() {
  const location = useLocation();
  const navigate = useNavigate();
  const rawTask = new URLSearchParams(location.search).get('task');
  if (rawTask === 'models') {
    return (
      <BuildModelsTask
        taskPicker={
          <CalculationTasks
            task="models"
            disabled={false}
            onChange={(next) => navigate(next === 'new' ? '/' : '/?task=' + next)}
          />
        }
      />
    );
  }
  return (
    <CalculationEditor
      key={location.key}
      task={rawTask === 'check' || rawTask === 'upgrade' ? 'check' : 'new'}
      preferAutoGpu={rawTask === 'upgrade'}
    />
  );
}

function CalculationEditor({ task, preferAutoGpu }: { task: Task; preferAutoGpu: boolean }) {
  const ownEquipment = task !== 'new';
  const [catalog, setCatalog] = useState<{
    models: AiModel[];
    gpus: Gpu[];
    platforms: ServerPlatform[];
    builds: GpuConfiguration[];
    loadFailed: boolean;
    platformsLoaded: boolean;
    weightsReserve: number;
  } | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [ownCheck, setOwnCheck] = useState<OwnEquipmentCheck | null>(null);
  const ownSubmit = useRef<HTMLButtonElement>(null);
  const [modelGridRevision, setModelGridRevision] = useState(0);
  const [step, setStep] = useState<SelectionStep>(1);
  const [ownRightTab, setOwnRightTab] = useState<'check' | 'models'>('check');
  const navigate = useNavigate();
  const { username, role } = useOutletContext<AuthUser>();
  const location = useLocation();
  const state = location.state as {
    copiedForm?: Partial<CalculationForm>;
    drafts?: CalculationDrafts;
    /** Пришли по «Выбрать» из «Что потянет сборка»: сразу посчитать, без второго клика. */
    autoRun?: boolean;
  } | null;
  const copiedForm = state?.copiedForm;
  const [isAdvancedOpen, setIsAdvancedOpen] = useState(
    !ownEquipment &&
      ((copiedForm?.gpu != null && copiedForm.gpu !== 'auto') ||
        (copiedForm?.server_platform != null && copiedForm.server_platform !== 'auto'))
  );
  const settingsLoading = catalog == null;
  const models = catalog?.models ?? [];
  const gpus = catalog?.gpus ?? [];
  const platforms = catalog?.platforms ?? [];
  const builds = catalog?.builds ?? [];
  const missingPlatforms =
    !ownEquipment && catalog?.platformsLoaded === true && platforms.length === 0;

  const form = useForm<CalculationForm>({
    defaultValues: {
      model: '',
      load_profile: ownEquipment || copiedForm ? 'MANUAL' : 'CHAT',
      ttft_ms: '500',
      tpot_ms: '50',
      rps: '10',
      sessions: '100',
      request: '2000',
      response: '500',
      batch_mode: 'auto',
      batch_size: '16',
      reserve_percent: '20',
      rack_limit: '8',
      server_platform: 'auto',
      configuration: '',
      cards_per_server: '4',
      existing_servers: '1',
      existing_racks: '',
      n_plus_one: false,
      ...copiedForm,
      kv_precision:
        copiedForm?.kv_precision && copiedForm.kv_precision !== '16'
          ? copiedForm.kv_precision.toUpperCase()
          : 'BF16',
      gpu:
        preferAutoGpu || copiedForm?.equipment_mode === 'upgrade'
          ? 'auto'
          : (copiedForm?.gpu ?? 'auto'),
      equipment_mode:
        task === 'check' && copiedForm?.equipment_mode === 'catalog' ? 'catalog' : 'manual',
      weight_precision: ownEquipment
        ? copiedForm?.weight_precision === '16'
          ? ''
          : (copiedForm?.weight_precision ?? '')
        : (copiedForm?.weight_precision ?? '16'),
      manualModel: {
        ...Object.fromEntries(manualModelFieldNames.map((name) => [name, ''])),
        ...copiedForm?.manualModel,
      },
    },
    mode: 'onTouched',
    shouldFocusError: ownEquipment,
  });

  const { getFieldState, getValues, resetField, setValue } = form;
  const ownValues = useWatch({
    control: form.control,
    name: ownCheckFields,
    disabled: !ownEquipment,
  });

  // Найдено во внешнем источнике и уже сохранено в каталог – добавляем в списки формы
  const addModel = (model: AiModel) =>
    setCatalog((prev) => prev && { ...prev, models: [...prev.models, model] });
  const addGpu = (gpu: Gpu) => setCatalog((prev) => prev && { ...prev, gpus: [...prev.gpus, gpu] });
  // «Изменить конфигурацию»: копия сервера с другой начинкой – новой сборкой, исходная не меняется
  const [variantOf, setVariantOf] = useState<ServerPlatform | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let failedCount = 0;

    let currentModels: AiModel[] = [];
    let currentGpus: Gpu[] = [];
    let currentPlatforms: ServerPlatform[] = [];
    let currentBuilds: GpuConfiguration[] = [];
    let platformsLoaded = false;
    let settingsDone = false;
    let weightsReserve = 1.2;
    let initialized = false;

    const syncCatalog = () => {
      if (signal.aborted || !settingsDone) return;
      if (!initialized && currentModels.length === 0 && currentGpus.length === 0) return;
      initialized = true;
      setCatalog({
        models: currentModels,
        gpus: currentGpus,
        platforms: currentPlatforms,
        builds: currentBuilds,
        loadFailed: failedCount > 0,
        platformsLoaded,
        weightsReserve,
      });
    };

    const settingsPromise = api.getSettings().then(
      (settingsVersion) => {
        if (signal.aborted) return;
        const settings = settingsVersion?.settings ?? [];
        const rackLimit = settings.find((setting) => setting.settingKey === 'rack_power_limit_kw');
        const nPlusOne = settings.find((setting) => setting.settingKey === 'n_plus_one');
        if (rackLimit) {
          resetField('rack_limit', { defaultValue: String(rackLimit.value) });
          if (copiedForm?.rack_limit != null) {
            setValue('rack_limit', copiedForm.rack_limit, { shouldDirty: true });
          }
        }
        if (nPlusOne) {
          resetField('n_plus_one', { defaultValue: Number(nPlusOne.value) !== 0 });
          if (copiedForm?.n_plus_one != null) {
            setValue('n_plus_one', copiedForm.n_plus_one, { shouldDirty: true });
          }
        }
        const reserveSetting = settings.find(
          (setting) => setting.settingKey === 'activation_runtime_reserve'
        );
        weightsReserve = Number(reserveSetting?.value ?? 1.2);
        settingsDone = true;
        syncCatalog();
      },
      () => {
        settingsDone = true;
        syncCatalog();
      }
    );

    const modelsPromise = api
      .loadProgressive<AiModel>('models', '/models', {
        firstChunk: 48,
        nextChunk: 80,
        signal,
        onProgress: (items) => {
          currentModels = items;
          const firstModel = items[0];
          if (!ownEquipment && firstModel && !getValues('model')) {
            resetField('model', { defaultValue: String(firstModel.id) });
          }
          syncCatalog();
        },
      })
      .catch(() => {
        failedCount += 1;
      });

    const gpusPromise = api
      .loadProgressive<Gpu>('gpus', '/gpus', {
        firstChunk: 48,
        nextChunk: 80,
        signal,
        onProgress: (items) => {
          currentGpus = items;
          syncCatalog();
        },
      })
      .catch(() => {
        failedCount += 1;
      });

    const platformsPromise = api
      .loadProgressive<ServerPlatform>('platforms', '/platforms', {
        firstChunk: 48,
        nextChunk: 80,
        signal,
        onProgress: (items, done) => {
          currentPlatforms = items;
          if (done) platformsLoaded = true;
          syncCatalog();
        },
      })
      .catch(() => {
        failedCount += 1;
      });

    const buildsPromise = ownEquipment
      ? api
          .loadProgressive<GpuConfiguration>('configurations', '/configurations', {
            firstChunk: 48,
            nextChunk: 80,
            signal,
            onProgress: (items) => {
              currentBuilds = items.filter(
                // Сборки с тестами и серверы заказчиков с картами: на имеющемся железе
                ({ configurationType, fromPlatformId }) =>
                  configurationType === 'BUILD' || fromPlatformId != null
              );
              syncCatalog();
            },
          })
          .catch(() => {
            failedCount += 1;
          })
      : Promise.resolve();

    void Promise.allSettled([
      settingsPromise,
      modelsPromise,
      gpusPromise,
      platformsPromise,
      buildsPromise,
    ]).then(() => {
      if (signal.aborted) return;
      initialized = true;
      settingsDone = true;
      syncCatalog();
    });

    return () => {
      controller.abort();
    };
  }, [copiedForm, getValues, ownEquipment, resetField, setValue]);

  const { errors } = form.formState;
  const [
    modelChoice,
    loadProfile,
    batchMode,
    request,
    response,
    weightPrecision,
    gpu,
    platform,
    kvPrecision,
    manualMaxContext,
    manualParams,
  ] = useWatch({
    control: form.control,
    name: [
      'model',
      'load_profile',
      'batch_mode',
      'request',
      'response',
      'weight_precision',
      'gpu',
      'server_platform',
      'kv_precision',
      'manualModel.maxContextTokens',
      'manualModel.paramsMrd',
    ],
  });
  const isManualModel = !ownEquipment && modelChoice === MANUAL_MODEL;
  const selectedModel = models.find((model) => String(model.id) === modelChoice);
  // У модели из каталога – только её варианты весов («INT4 · AWQ, GPTQ»), иначе общий список
  const modelWeightChoices = selectedModel
    ? precisionChoices(
        parseWeightVariants(selectedModel.precisions, selectedModel.quantizationMethod)
      ).filter(({ value }) => precisionOptions.includes(value))
    : precisionOptions.map((value) => ({ value, label: value }));
  const [equipmentMode, configurationId, , , cardsPerServerValue] = ownValues;
  const upgrade = ownEquipment && equipmentMode === 'manual' && (gpu === 'auto' || !gpu);
  const configuredBuild =
    ownEquipment && equipmentMode === 'catalog'
      ? builds.find(({ id }) => String(id) === configurationId)
      : undefined;
  const buildWeight =
    configuredBuild?.modelId === selectedModel?.id
      ? configuredBuild?.weightsPrecision?.trim().toUpperCase()
      : undefined;
  const buildWeightMissing =
    buildWeight &&
    precisionOptions.includes(buildWeight) &&
    !modelWeightChoices.some(({ value }) => value === buildWeight);
  const ownGpu = ownEquipment
    ? equipmentMode === 'manual'
      ? gpus.find(({ id }) => String(id) === gpu)
      : gpus.find(({ name }) => name === configuredBuild?.gpuName)
    : undefined;
  const ownCardsPerServer = ownEquipment
    ? equipmentMode === 'catalog'
      ? Math.max(1, configuredBuild?.cardsPerServer ?? 1)
      : Math.max(1, Number(cardsPerServerValue) || 1)
    : 1;
  const ownAvailableVramGb = ownGpu?.vramGb != null ? ownGpu.vramGb * ownCardsPerServer : undefined;
  const ownGpuFormats =
    ownGpu?.supportedPrecisions
      ?.toUpperCase()
      .split(/[;,]/)
      .map((value) => value.trim())
      .filter(Boolean) ?? [];
  const ownGpuFormatsKey = ownGpuFormats.join(';');
  const ownWeightChoices = selectedModel
    ? [
        ...modelWeightChoices,
        ...(buildWeightMissing ? [{ value: buildWeight, label: buildWeight }] : []),
      ].filter(({ value }) => {
        const computeFormat = weightComputeFormats[value];
        return (
          !ownGpuFormats.length ||
          ownGpuFormats.includes(value) ||
          (computeFormat != null && ownGpuFormats.includes(computeFormat))
        );
      })
    : [];
  const weightChoices = ownEquipment ? ownWeightChoices : modelWeightChoices;
  const availablePrecisions = weightChoices.map(({ value }) => value);
  const weightChoicesKey = availablePrecisions.join(';');
  const catalogPrecision = availablePrecisions.includes('BF16')
    ? 'BF16'
    : availablePrecisions.includes('FP16')
      ? 'FP16'
      : availablePrecisions[0];
  const modelId = selectedModel?.id;

  // При смене модели или GPU сохраняем совместимый формат весов.
  useEffect(() => {
    if (ownEquipment && modelId == null) return;
    if (
      ownEquipment &&
      weightChoicesKey &&
      form.getFieldState('weight_precision').error?.type === 'availability'
    ) {
      form.clearErrors('weight_precision');
    }
    const current = weightPrecision.trim().toUpperCase();
    const fallback = ownEquipment ? (catalogPrecision ?? '') : '16';
    if (current !== fallback && !weightChoicesKey.split(';').includes(current)) {
      form.setValue('weight_precision', fallback);
    }
  }, [catalogPrecision, form, modelId, ownEquipment, weightChoicesKey, weightPrecision]);

  useEffect(() => {
    if (!ownEquipment || !ownGpuFormatsKey) return;
    const formats = ownGpuFormatsKey.split(';');
    if (
      kvPrecision.toUpperCase() === 'BF16' &&
      !formats.includes('BF16') &&
      formats.includes('FP16')
    ) {
      form.setValue('kv_precision', 'FP16');
    }
  }, [form, kvPrecision, ownEquipment, ownGpuFormatsKey]);

  const reqLen = Number(request) || 0;
  const resLen = Number(response) || 0;
  const currentCtx = reqLen + resLen;
  const maxCtx = isManualModel ? Number(manualMaxContext) : (selectedModel?.maxContextTokens ?? 0);

  const noWeightChoicesMessage = !selectedModel
    ? 'Выберите модель, чтобы увидеть доступные форматы.'
    : ownGpuFormats.length && (modelWeightChoices.length || buildWeightMissing)
      ? 'У выбранных модели и GPU нет общего формата весов.'
      : 'Для выбранной модели в каталоге нет поддерживаемого формата весов.';

  function revealErrors(names: FieldPath<CalculationForm>[]) {
    if (ownEquipment) {
      if (names.some((name) => ownDetailsFields.includes(name))) setIsAdvancedOpen(true);
      return;
    }
    if (names.some((name) => advancedFields.includes(name))) setIsAdvancedOpen(true);

    const first = validationOrder.find((name) => names.includes(name));
    if (!first) return;
    if (modelFields.includes(first)) setStep(1);
    else if (workloadFields.some((name) => name === first)) setStep(2);
    else setStep(3);
  }

  function onInvalid() {
    const fields = ownEquipment ? ownDetailsFields : validationOrder;
    const invalid = fields.filter((name) => getFieldState(name).invalid);
    revealErrors(invalid);
  }

  async function goToStep(next: SelectionStep) {
    if (isLoading) return;
    if (next > step) {
      const names = isManualModel ? modelFields : (['model', 'weight_precision'] as const);
      if (!(await form.trigger([...names], { shouldFocus: step === 1 }))) {
        setStep(1);
        return;
      }
      if (!isManualModel && weightPrecision === '16' && !catalogPrecision) {
        form.setError('weight_precision', {
          message: 'У модели нет поддерживаемых форматов весов. Выберите точность.',
        });
        setStep(1);
        return;
      }
      if (next === 3) {
        const loadValid = await form.trigger([...workloadFields], { shouldFocus: step === 2 });
        if (maxCtx > 0 && currentCtx > maxCtx) {
          form.setError('response', { message: contextError });
          setStep(2);
          return;
        }
        if (!loadValid) {
          setStep(2);
          return;
        }
      }
    }
    setStep(next);
  }

  const onSubmit = async (data: CalculationForm) => {
    const manual = !ownEquipment && data.model === MANUAL_MODEL;

    const model = models.find((item) => String(item.id) === data.model);

    if (!manual && !model) {
      form.setError(
        'model',
        { message: 'Выберите модель' },
        { shouldFocus: ownEquipment || step === 1 }
      );
      revealErrors(['model']);
      return;
    }

    const { modelName, ...manualParameters } = data.manualModel;
    const modelInput: NonNullable<CalculationInput['model']> = model
      ? { modelId: model.id, maxContextTokens: model.maxContextTokens }
      : {
          modelName: modelName.trim(),
          ...Object.fromEntries(
            Object.entries(manualParameters)
              .filter(([, value]) => value !== '')
              .map(([name, value]) => [name, Number(value)])
          ),
        };
    const inputTokens = Number(data.request);
    const outputTokens = Number(data.response);
    const totalSessions = Number(data.sessions);

    if (
      modelInput.maxContextTokens != null &&
      inputTokens + outputTokens > modelInput.maxContextTokens
    ) {
      form.setError(
        'response',
        {
          message: contextError,
        },
        { shouldFocus: ownEquipment }
      );
      revealErrors(['response']);
      return;
    }

    const requestedPrecision = data.weight_precision.trim().toUpperCase();
    const weightsPrecision =
      !ownEquipment && requestedPrecision === '16'
        ? manual
          ? 'FP16'
          : catalogPrecision
        : requestedPrecision;
    if (!weightsPrecision || (ownEquipment && !availablePrecisions.includes(weightsPrecision))) {
      form.setError('weight_precision', {
        type: 'availability',
        message: ownEquipment
          ? availablePrecisions.length
            ? 'Выберите доступную точность весов.'
            : noWeightChoicesMessage
          : 'У модели нет поддерживаемых форматов весов. Выберите точность.',
      });
      revealErrors(['weight_precision']);
      return;
    }

    const usingBuild = ownEquipment && data.equipment_mode === 'catalog';
    const build = usingBuild
      ? builds.find(({ id }) => String(id) === data.configuration)
      : undefined;
    if (usingBuild && !build) {
      form.setError('configuration', { message: 'Выберите конфигурацию из каталога' });
      return;
    }
    const pickingGpu =
      ownEquipment && data.equipment_mode !== 'catalog' && (data.gpu === 'auto' || !data.gpu);
    const targetServer = platforms.find((p) => String(p.id) === data.server_platform);
    if (pickingGpu && !targetServer) {
      form.setError('server_platform', {
        message: 'Выберите сервер для автоподбора GPU или укажите конкретную GPU',
      });
      return;
    }
    const selectedGpu = pickingGpu
      ? undefined
      : gpus.find(({ id, name }) => (build ? name === build.gpuName : String(id) === data.gpu));
    if (ownEquipment && !pickingGpu && !usingBuild && !selectedGpu) {
      form.setError('gpu', { message: 'Выберите GPU' });
      return;
    }
    const gpuFormats = selectedGpu?.supportedPrecisions?.toUpperCase().split(/[;,/\s]+/) ?? [];
    const kvPrecision =
      data.kv_precision === '16'
        ? weightsPrecision === 'FP16' ||
          (!gpuFormats.includes('BF16') && gpuFormats.includes('FP16'))
          ? 'FP16'
          : 'BF16'
        : data.kv_precision.toUpperCase();

    const payload: CalculationInput = {
      scenario: ownEquipment && !pickingGpu ? 'OWN_EQUIPMENT' : 'NEW_SELECTION',

      model: modelInput,

      weightsPrecision,
      kvPrecision,

      load: {
        profile: data.load_profile,
        inputTokens,
        outputTokens,
        contextTokens: inputTokens + outputTokens,
        sessionsPerCopy: data.batch_mode === 'manual' ? Number(data.batch_size) : totalSessions,
        totalSessions,
        targetTtftSeconds: Number(data.ttft_ms) / 1000,
        targetTpotMs: Number(data.tpot_ms),
        targetRps: Number(data.rps),
        // Значения из «Дополнительно»; пустое поле – бэкенд возьмёт значение из «Настроек»
        rpsReservePercent: data.reserve_percent === '' ? undefined : Number(data.reserve_percent),
        nPlusOne: data.n_plus_one,
        rackPowerLimitKw: data.rack_limit === '' ? undefined : Number(data.rack_limit),
        // «Авто» – сервис сам перебирает батч; sessionsPerCopy выше – верхняя граница
        autoBatch: data.batch_mode !== 'manual',
      },

      gpuId: selectedGpu?.id,
      platformId:
        build?.platformId ??
        (!usingBuild
          ? platforms.find(({ id }) => String(id) === data.server_platform)?.id
          : undefined),
      configurationId: build?.id,
      equipment: pickingGpu
        ? {
            cardsPerServer: targetServer?.gpuSlots ?? undefined,
            servers: Number(data.existing_servers),
          }
        : ownEquipment
          ? {
              cardsPerServer: usingBuild
                ? (build?.cardsPerServer ?? undefined)
                : Number(data.cards_per_server),
              servers: usingBuild ? (build?.servers ?? undefined) : Number(data.existing_servers),
              racks: data.existing_racks ? Number(data.existing_racks) : undefined,
            }
          : null,

      author: username,
      comment: pickingGpu
        ? 'Подбор GPU для сервера заказчика'
        : ownEquipment
          ? 'Проверка своего оборудования'
          : 'Подбор через интерфейс',
    };
    const resultInput = {
      formData: pickingGpu
        ? {
            ...data,
            equipment_mode: 'upgrade' as const,
            gpu: 'auto',
            configuration: '',
            cards_per_server: String(targetServer?.gpuSlots ?? ''),
          }
        : data,
      calculationInput: payload,
      modelName: model?.name ?? modelInput.modelName,
    };
    if (ownEquipment && !pickingGpu) setOwnRightTab('check');
    setIsLoading(true);
    try {
      // Первые 50 самых выгодных кандидатов показываем сразу, остальные догружаются в фоне на странице результата
      const res = await api.calculate(
        payload,
        ownEquipment && !pickingGpu ? undefined : { candidateLimit: 50 }
      );
      const completed = { ...resultInput, result: res };
      if (ownEquipment && !pickingGpu) setOwnCheck(completed);
      else navigate('/result', { state: completed });
    } catch (cause) {
      const error = getApiError(cause);
      console.error(error);
      const apiFieldErrors = Object.entries(error.fieldErrors ?? {});
      const inlineErrors: FieldPath<CalculationForm>[] = [];
      const fieldErrors = apiFieldErrors.filter(([field, message]) => {
        const manualField = manual
          ? manualModelFieldNames.find((name) => field === 'model.' + name || field === name)
          : undefined;
        const inputName = manualField
          ? (`manualModel.${manualField}` as const)
          : field.startsWith('model.')
            ? 'model'
            : inlineFields[field];
        const name =
          inputName === 'batch_size' && data.batch_mode !== 'manual' ? 'sessions' : inputName;

        if (!name) return true;

        inlineErrors.push(name);
        form.setError(name, { message });
        return false;
      });
      revealErrors(inlineErrors);
      if (!fieldErrors.length && apiFieldErrors.length) return;
      toast.error(error.message || 'Сервер недоступен или ошибка в данных', {
        description: fieldErrors.length ? (
          <ul>
            {fieldErrors.map(([field, message]) => (
              <li key={field}>
                {calculationFieldLabels[field] ?? field}: {message}
              </li>
            ))}
          </ul>
        ) : undefined,
      });
    } finally {
      setIsLoading(false);
    }
  };

  const tokenRules = {
    required: 'Укажите число токенов',
    validate: (value: string) =>
      (Number.isInteger(Number(value)) && Number(value) >= 1 && Number(value) <= 2147483647) ||
      'Введите целое число от 1 до 2147483647',
  };

  const modelField = (
    <Field className={ownEquipment ? undefined : 'col-span-2'} data-invalid={!!errors.model}>
      <div className="flex items-center justify-between gap-2">
        <FieldLabel htmlFor="model">Модель</FieldLabel>
        <ModelTiers
          models={models}
          form={form}
          availableVramGb={ownAvailableVramGb}
          onModelAdded={addModel}
          onSelect={(id) => {
            form.setValue('model', String(id), { shouldDirty: true });
            form.clearErrors('model');
            setModelGridRevision((revision) => revision + 1);
          }}
        />
      </div>
      <Controller
        name="model"
        control={form.control}
        rules={{
          required: 'Выберите модель',
          validate: (value) =>
            ownEquipment ||
            value === MANUAL_MODEL ||
            models.some(({ id }) => String(id) === value) ||
            'Выберите модель',
        }}
        render={({ field }) => {
          const selectedId =
            field.value && field.value !== MANUAL_MODEL ? Number(field.value) : null;
          const describedBy = errors.model ? 'model-error' : undefined;
          if (ownEquipment) {
            return (
              <ModelPicker
                id="model"
                models={models}
                value={selectedId}
                onChange={(modelId) => field.onChange(modelId == null ? '' : String(modelId))}
                onModelAdded={addModel}
                placeholder={field.value === MANUAL_MODEL ? 'Вручную, ниже' : 'Выберите модель'}
                invalid={!!errors.model}
                describedBy={describedBy}
              />
            );
          }

          return (
            <SelectionModelGrid
              key={modelGridRevision}
              models={models}
              selectedId={selectedId}
              manual={isManualModel}
              loading={settingsLoading}
              invalid={!!errors.model}
              describedBy={describedBy}
              inputRef={field.ref}
              onBlur={field.onBlur}
              onSelect={(modelId) => field.onChange(String(modelId))}
              onManual={() => field.onChange(MANUAL_MODEL)}
              onModelAdded={addModel}
            />
          );
        }}
      />
      <FieldError id="model-error">{errors.model?.message}</FieldError>
    </Field>
  );

  const latencyFields = (
    <>
      <Field data-invalid={!!errors.ttft_ms}>
        <FieldLabel htmlFor="ttft_ms">
          TTFT p99{' '}
          <Tooltip>
            <TooltipTrigger asChild>
              <Icon icon="solar:question-circle-linear" className="inline text-muted-foreground" />
            </TooltipTrigger>
            <TooltipContent>
              <p>Время до первого токена</p>
            </TooltipContent>
          </Tooltip>
        </FieldLabel>
        <div className="relative">
          <Input
            id="ttft_ms"
            type="number"
            inputMode="decimal"
            step="any"
            className="pr-10"
            aria-invalid={!!errors.ttft_ms}
            aria-describedby={errors.ttft_ms ? 'ttft_ms-error' : undefined}
            {...form.register('ttft_ms', {
              required: 'Укажите TTFT',
              validate: (value) =>
                (Number.isFinite(Number(value)) && Number(value) >= 50) || 'Введите число от 50 мс',
            })}
          />
          <span className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground text-xs">
            мс
          </span>
        </div>
        <FieldError id="ttft_ms-error">{errors.ttft_ms?.message}</FieldError>
      </Field>
      <Field data-invalid={!!errors.tpot_ms}>
        <FieldLabel htmlFor="tpot_ms">
          TPOT p99{' '}
          <Tooltip>
            <TooltipTrigger asChild>
              <Icon icon="solar:question-circle-linear" className="inline text-muted-foreground" />
            </TooltipTrigger>
            <TooltipContent>
              <p>Задержка следующего токена</p>
            </TooltipContent>
          </Tooltip>
        </FieldLabel>
        <div className="relative">
          <Input
            id="tpot_ms"
            type="number"
            inputMode="decimal"
            step="any"
            className="pr-10"
            aria-invalid={!!errors.tpot_ms}
            aria-describedby={errors.tpot_ms ? 'tpot_ms-error' : undefined}
            {...form.register('tpot_ms', {
              required: 'Укажите TPOT',
              validate: (value) =>
                (Number.isFinite(Number(value)) && Number(value) >= 5) || 'Введите число от 5 мс',
            })}
          />
          <span className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground text-xs">
            мс
          </span>
        </div>
        <FieldError id="tpot_ms-error">{errors.tpot_ms?.message}</FieldError>
      </Field>
    </>
  );

  function applyLoadProfile(profile: LoadProfile, overrides?: Partial<LoadProfileDefaults>) {
    setValue('load_profile', profile, { shouldDirty: true });
    const defaults = { ...loadProfiles[profile].defaults, ...overrides };
    for (const field of Object.keys(defaults) as (keyof LoadProfileDefaults)[]) {
      const value = defaults[field];
      if (value == null) continue;
      setValue(field, value, { shouldDirty: true });
      form.clearErrors(field);
    }
  }

  const loadTargets = (
    <>
      <Field>
        <FieldLabel htmlFor="target-rps">Целевой RPS</FieldLabel>
        <div className="relative">
          <Input
            id="target-rps"
            type="text"
            inputMode="decimal"
            className="pr-14"
            aria-invalid={!!errors.rps}
            aria-describedby={errors.rps ? 'target-rps-error' : undefined}
            {...form.register('rps', {
              setValueAs: (value) => value.trim().replace(',', '.'),
              required: 'Введите целевой RPS',
              validate: (value) =>
                (/^(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value) &&
                  Number.isFinite(Number(value))) ||
                'Введите целевой RPS числом, например 2,5',
            })}
          />
          <span className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground text-xs">
            запр/с
          </span>
        </div>
        <FieldError id="target-rps-error">{errors.rps?.message}</FieldError>
      </Field>
      <Field data-invalid={!!errors.sessions}>
        <FieldLabel htmlFor="sessions">
          {loadProfile === 'BATCH'
            ? 'Заданий одновременно'
            : ownEquipment
              ? 'Сессий'
              : 'Сессий одновременно'}
        </FieldLabel>
        <Input
          id="sessions"
          type="number"
          step="any"
          inputMode="numeric"
          aria-invalid={!!errors.sessions}
          aria-describedby={errors.sessions ? 'sessions-error' : undefined}
          {...form.register('sessions', {
            required: 'Укажите число сессий',
            validate: {
              positive: (value) => Number(value) > 0 || 'Число сессий должно быть больше нуля',
              integer: (value) =>
                (Number.isInteger(Number(value)) && Number(value) <= 2147483647) ||
                'Введите целое число от 1 до 2147483647',
            },
          })}
        />
        <FieldError id="sessions-error">{errors.sessions?.message}</FieldError>
      </Field>
    </>
  );

  const tokenFields = (
    <>
      <Field data-invalid={!!errors.request}>
        <FieldLabel htmlFor="request">Запрос</FieldLabel>
        <div className="relative">
          <Input
            id="request"
            type="number"
            className="pr-10"
            aria-invalid={!!errors.request}
            aria-describedby={errors.request ? 'request-error' : undefined}
            {...form.register('request', tokenRules)}
          />
          <span className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground text-xs">
            ток.
          </span>
        </div>
        <FieldError id="request-error">{errors.request?.message}</FieldError>
      </Field>
      <Field data-invalid={!!errors.response}>
        <FieldLabel htmlFor="response">Ответ</FieldLabel>
        <div className="relative">
          <Input
            id="response"
            type="number"
            className="pr-10"
            aria-invalid={!!errors.response}
            aria-describedby={errors.response ? 'response-error' : undefined}
            {...form.register('response', tokenRules)}
          />
          <span className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground text-xs">
            ток.
          </span>
        </div>
        <FieldError id="response-error">{errors.response?.message}</FieldError>
      </Field>
    </>
  );

  const contextSummary = (
    <div className="mt-3 text-sm text-muted-foreground">
      Контекст {currentCtx}
      {maxCtx > 0 && ` из ${maxCtx}`} токенов
      <Tooltip>
        <TooltipTrigger asChild>
          <Icon icon="solar:question-circle-linear" className="inline ml-1" />
        </TooltipTrigger>
        <TooltipContent>
          <p>Сумма токенов запроса и ответа</p>
        </TooltipContent>
      </Tooltip>
      {maxCtx > 0 && currentCtx > maxCtx && (
        <span className="text-destructive-text font-bold ml-2">Превышает максимум!</span>
      )}
    </div>
  );

  const batchField = (
    <Field>
      <FieldLabel>
        Батч на экземпляр
        <Tooltip>
          <TooltipTrigger asChild>
            <Icon icon="solar:question-circle-linear" className="inline text-muted-foreground" />
          </TooltipTrigger>
          <TooltipContent>
            <p>
              Сколько запросов один экземпляр модели обрабатывает одновременно. «Авто» – самый
              большой батч, при котором TPOT укладывается в норму и хватает видеопамяти
            </p>
          </TooltipContent>
        </Tooltip>
      </FieldLabel>
      <ToggleGroup
        type="single"
        aria-label="Батч на экземпляр"
        value={batchMode}
        onValueChange={(v) => v && form.setValue('batch_mode', v)}
        className="bg-muted p-1 rounded-lg w-fit justify-center"
      >
        <ToggleGroupItem
          value="auto"
          className="flex-1 justify-center rounded-md px-6 data-[state=on]:bg-background data-[state=on]:text-foreground data-[state=on]:shadow-sm focus-visible:outline-none focus-visible:ring-0 focus-visible:ring-offset-0"
        >
          Авто
        </ToggleGroupItem>
        <ToggleGroupItem
          value="manual"
          className="flex-1 justify-center rounded-md px-6 data-[state=on]:bg-background data-[state=on]:text-foreground data-[state=on]:shadow-sm focus-visible:outline-none focus-visible:ring-0 focus-visible:ring-offset-0"
        >
          Вручную
        </ToggleGroupItem>
      </ToggleGroup>
      {batchMode === 'manual' && (
        <div className="flex flex-col gap-2">
          <FieldLabel htmlFor="batch-size">Запросов одновременно</FieldLabel>
          <Input
            id="batch-size"
            type="number"
            step="any"
            inputMode="numeric"
            aria-invalid={!!errors.batch_size}
            aria-describedby={errors.batch_size ? 'batch-size-error' : undefined}
            {...form.register('batch_size', {
              required: 'Укажите размер батча',
              validate: (value) => {
                const size = Number(value);
                return (
                  (Number.isInteger(size) && size >= 1 && size <= 2147483647) ||
                  'Введите целое число от 1 до 2147483647'
                );
              },
            })}
          />
          <FieldError id="batch-size-error">{errors.batch_size?.message}</FieldError>
        </div>
      )}
    </Field>
  );

  const reserveField = (
    <Field>
      <FieldLabel>
        Запас по RPS{' '}
        <Tooltip>
          <TooltipTrigger asChild>
            <Icon icon="solar:question-circle-linear" className="inline text-muted-foreground" />
          </TooltipTrigger>
          {!ownEquipment && (
            <TooltipContent>Запас пропускной способности сверх целевого RPS</TooltipContent>
          )}
        </Tooltip>
      </FieldLabel>
      <div className="relative">
        <Input
          type="number"
          className="pr-8"
          aria-invalid={!!errors.reserve_percent}
          {...form.register('reserve_percent', {
            validate: (value) =>
              value === '' ||
              (Number(value) >= 0 && Number(value) <= 100) ||
              'Запас – от 0 до 100%',
          })}
        />
        <span className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground text-xs">
          %
        </span>
      </div>
      <FieldError>{errors.reserve_percent?.message}</FieldError>
    </Field>
  );

  const rackLimitField = (
    <Field data-invalid={!!errors.rack_limit}>
      <FieldLabel htmlFor="rack-limit">Лимит стойки</FieldLabel>
      <div className="relative">
        <Input
          id="rack-limit"
          readOnly={settingsLoading}
          type="number"
          step="any"
          inputMode="decimal"
          className="pr-10"
          aria-invalid={!!errors.rack_limit}
          aria-describedby={errors.rack_limit ? 'rack-limit-error' : undefined}
          {...form.register('rack_limit', {
            required: 'Укажите лимит стойки',
            validate: (value) =>
              (Number(value) >= 8 && Number(value) <= 20) ||
              'Лимит стойки должен быть от 8 до 20 кВт',
          })}
        />
        <span className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground text-xs">
          кВт
        </span>
      </div>
      <FieldError id="rack-limit-error">{errors.rack_limit?.message}</FieldError>
    </Field>
  );

  const selectionFilters = (
    <>
      <Field data-invalid={!!errors.gpu}>
        <FieldLabel htmlFor="selection-gpu">GPU</FieldLabel>
        <GpuPicker
          id="selection-gpu"
          gpus={gpus}
          value={gpu && gpu !== 'auto' ? Number(gpu) : null}
          onChange={(gpuId) => {
            form.setValue('gpu', gpuId == null ? 'auto' : String(gpuId));
            form.clearErrors('gpu');
          }}
          onGpuAdded={addGpu}
          emptyLabel="Любые из каталога"
          invalid={!!errors.gpu}
          describedBy={errors.gpu ? 'selection-gpu-error' : undefined}
        />
        <FieldError id="selection-gpu-error">{errors.gpu?.message}</FieldError>
      </Field>
      <Field data-invalid={!!errors.server_platform}>
        <FieldLabel htmlFor="selection-platform">Сборка</FieldLabel>
        <Select
          value={platform}
          onValueChange={(v) => {
            form.setValue('server_platform', v);
            form.clearErrors('server_platform');
          }}
        >
          <SelectTrigger
            id="selection-platform"
            aria-invalid={!!errors.server_platform}
            aria-describedby={errors.server_platform ? 'selection-platform-error' : undefined}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="auto">Любые из каталога</SelectItem>
            {platforms.map(({ id, name }) => (
              <SelectItem key={id} value={String(id)}>
                {name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <FieldError id="selection-platform-error">{errors.server_platform?.message}</FieldError>
      </Field>
    </>
  );

  const kvField = (
    <Field data-invalid={!!errors.kv_precision}>
      <FieldLabel htmlFor="kv-precision">Точность KV-кэша</FieldLabel>
      <Select
        value={kvPrecision.toUpperCase()}
        onValueChange={(value) => form.setValue('kv_precision', value, { shouldValidate: true })}
      >
        <SelectTrigger
          id="kv-precision"
          aria-invalid={!!errors.kv_precision}
          aria-describedby={errors.kv_precision ? 'kv-precision-error' : undefined}
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {kvPrecisionOptions.map((precision) => (
            <SelectItem key={precision} value={precision}>
              {precision}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <FieldError id="kv-precision-error">{errors.kv_precision?.message}</FieldError>
    </Field>
  );

  const redundancyField = (
    <Field className={ownEquipment ? undefined : 'pt-8'}>
      <div className="flex items-center justify-between gap-3">
        <FieldLabel htmlFor="n-plus-one" className="font-normal mb-0">
          Запасной экземпляр (N+1)
        </FieldLabel>
        <Controller
          name="n_plus_one"
          control={form.control}
          render={({ field }) => (
            <Switch
              id="n-plus-one"
              checked={field.value}
              disabled={settingsLoading}
              onCheckedChange={field.onChange}
            />
          )}
        />
      </div>
    </Field>
  );

  const notices = (
    <>
      {missingPlatforms && (
        <p role="status" className="text-sm">
          Для подбора нужна сборка. В каталоге пока нет ни одной.{' '}
          <Link to="/catalog?tab=platform" className="text-link underline">
            Открыть каталог платформ
          </Link>
        </p>
      )}
      {catalog?.loadFailed && (
        <p role="alert" className="text-sm text-destructive">
          Не удалось загрузить часть данных каталога.
        </p>
      )}
    </>
  );

  const calculationDisabled =
    settingsLoading || isLoading || missingPlatforms || form.formState.isSubmitting;
  const submit = form.handleSubmit(onSubmit, onInvalid);
  const autoRan = useRef(false);
  useEffect(() => {
    if (!state?.autoRun || !ownEquipment || settingsLoading || autoRan.current) return;
    autoRan.current = true;
    void submit();
  }, [state?.autoRun, ownEquipment, settingsLoading, submit]);

  function changeTask(next: Task) {
    if (task === next || settingsLoading || isLoading || form.formState.isSubmitting) return;
    if (next === 'models') {
      navigate('/?task=models');
      return;
    }
    navigate(next === 'new' ? '/' : '/?task=' + next, {
      replace: true,
      state: switchTask(
        task,
        next,
        form.getValues(),
        state?.drafts ?? {},
        platforms,
        configuredBuild
      ),
    });
  }

  const taskPicker = (
    <CalculationTasks
      task={task}
      disabled={settingsLoading || isLoading || form.formState.isSubmitting}
      onChange={changeTask}
    />
  );
  if (!ownEquipment) {
    return (
      <div className="@container w-full min-w-0">
        <div className="mx-auto w-full max-w-[calc(908px_+_max(0px,_(1280px_-_100cqw)_/_2))] px-4 pt-4 sm:px-6 sm:pt-6">
          {taskPicker}
        </div>
        <form
          className="mx-auto flex w-full max-w-[calc(908px_+_max(0px,_(1280px_-_100cqw)_/_2))] flex-col gap-5 p-4 sm:p-6"
          noValidate
          onSubmit={(event) => {
            if (step < 3) {
              event.preventDefault();
              void goToStep(step === 1 ? 2 : 3);
            } else if (!calculationDisabled) {
              void submit(event);
            } else {
              event.preventDefault();
            }
          }}
        >
          <SelectionWizard
            step={step}
            onStep={goToStep}
            form={form}
            model={
              <div className="flex flex-col gap-5">
                {modelField}
                {isManualModel && (
                  <div className="grid gap-4 border-t border-border pt-4 sm:grid-cols-3">
                    <Field className="col-span-full" data-invalid={!!errors.manualModel?.modelName}>
                      <FieldLabel htmlFor="manual-model-name">Название модели</FieldLabel>
                      <Input
                        id="manual-model-name"
                        aria-invalid={!!errors.manualModel?.modelName}
                        aria-describedby={
                          errors.manualModel?.modelName ? 'manual-model-name-error' : undefined
                        }
                        {...form.register('manualModel.modelName', {
                          required: 'Введите название модели',
                          validate: (value) => !!value.trim() || 'Введите название модели',
                        })}
                      />
                      <FieldError id="manual-model-name-error">
                        {errors.manualModel?.modelName?.message}
                      </FieldError>
                    </Field>
                    {manualModelFields.map((field) => (
                      <ModelParameterField
                        key={field.name}
                        field={field}
                        form={form}
                        error={errors.manualModel?.[field.name]}
                      />
                    ))}
                  </div>
                )}
                <Field
                  className="border-t border-border pt-4"
                  data-invalid={!!errors.weight_precision}
                >
                  <WeightPrecisionOptions
                    options={weightChoices}
                    selected={weightPrecision.toUpperCase()}
                    autoPrecision={isManualModel ? 'FP16' : catalogPrecision}
                    params={isManualModel ? Number(manualParams) : selectedModel?.paramsMrd}
                    reserve={catalog?.weightsReserve ?? 1.2}
                    errorId={errors.weight_precision ? 'weight-precision-error' : undefined}
                    onChange={(value) => {
                      form.setValue('weight_precision', value, { shouldDirty: true });
                      form.clearErrors('weight_precision');
                    }}
                  />
                  <FieldError id="weight-precision-error">
                    {errors.weight_precision?.message}
                  </FieldError>
                </Field>
              </div>
            }
            onApplyProfile={applyLoadProfile}
            workload={
              <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
                {loadTargets}
                {tokenFields}
              </div>
            }
            context={maxCtx > 0 && currentCtx > maxCtx ? contextSummary : undefined}
            latency={latencyFields}
            rackLimit={rackLimitField}
            advanced={
              <>
                {selectionFilters}
                {kvField}
                {reserveField}
                {batchField}
                {redundancyField}
              </>
            }
            advancedOpen={isAdvancedOpen}
            onAdvancedChange={() => setIsAdvancedOpen(!isAdvancedOpen)}
            gpuName={gpus.find(({ id }) => String(id) === gpu)?.name}
            platformName={platforms.find(({ id }) => String(id) === platform)?.name}
            notices={notices}
            busy={isLoading}
            disabled={calculationDisabled}
          />
        </form>
      </div>
    );
  }

  const ownRows = ownCheck ? resultRows(ownCheck.result) : [];
  const ownCandidate = ownRows.find(({ isSelected }) => isSelected) ?? ownRows[0];
  const ownPlatformName = ownEquipment
    ? equipmentMode === 'catalog'
      ? (configuredBuild?.platformName ?? undefined)
      : platforms.find(({ id }) => String(id) === platform)?.name
    : undefined;
  const ownResultStale =
    ownCheck != null &&
    ownCheckFields.some((name, index) => ownCheck.formData[name] !== ownValues[index]);

  function applyOwnChanges(changes: Partial<CalculationForm>) {
    const submitButton = ownSubmit.current;
    if (calculationDisabled || !submitButton?.form) return;

    // При переходе в ручной режим поля должны зарегистрироваться до валидации.
    flushSync(() => {
      for (const name of ownCheckFields) {
        const value = changes[name];
        if (value == null) continue;
        setValue(name, value, { shouldDirty: true });
        form.clearErrors(name);
      }
    });
    submitButton.form.requestSubmit(submitButton);
  }

  const ownWeightPrecisionField = (
    <Field data-invalid={!!errors.weight_precision}>
      <FieldLabel>
        Точность весов
        <InfoHint label="Как выбирается точность весов">
          Доступные форматы зависят от модели и GPU.
        </InfoHint>
      </FieldLabel>
      {weightChoices.length ? (
        <div className="max-w-lg">
          <OwnEquipmentOptions
            label="Точность весов"
            options={weightChoices.map(({ value, label }) => ({
              value,
              label: value,
              title: label,
            }))}
            value={weightPrecision.trim().toUpperCase()}
            onChange={(value) => {
              setValue('weight_precision', value, { shouldDirty: true });
              form.clearErrors('weight_precision');
            }}
            describedBy={errors.weight_precision ? 'weight-precision-error' : undefined}
          />
        </div>
      ) : (
        !errors.weight_precision && (
          <p className="text-xs text-muted-foreground">{noWeightChoicesMessage}</p>
        )
      )}
      <FieldError id="weight-precision-error">{errors.weight_precision?.message}</FieldError>
    </Field>
  );

  return (
    <div className="@container/own-page mx-auto w-full min-w-0 max-w-[1920px] px-3 py-4 sm:px-6 sm:py-6">
      <div className="mb-5">{taskPicker}</div>
      {variantOf && (
        <ServerVariantDialog
          server={variantOf}
          onClose={() => setVariantOf(null)}
          onSaved={(created) => {
            setCatalog((prev) => prev && { ...prev, platforms: [...prev.platforms, created] });
            setValue('server_platform', String(created.id), { shouldDirty: true });
            setVariantOf(null);
            toast.success('Сборка «' + created.name + '» сохранена – пересчитываем');
            // Пересчёт после того, как форма увидит новый сервер
            window.setTimeout(() => void submit(), 0);
          }}
        />
      )}
      <div className="grid min-w-0 items-start gap-4 @min-[1152px]/own-page:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] @min-[1152px]/own-page:gap-6">
        <form
          onSubmit={(event) => {
            if (calculationDisabled) event.preventDefault();
            else void submit(event);
          }}
          noValidate
          className="@container/own-form flex min-w-0 flex-col gap-4 rounded-2xl border border-border bg-background p-4 [&_input]:h-10 [&_[data-slot=select-trigger]]:h-10"
        >
          <OwnEquipmentFields
            form={form}
            builds={builds}
            gpus={gpus}
            platforms={platforms}
            loading={settingsLoading}
            modelField={modelField}
            weightPrecisionField={ownWeightPrecisionField}
            onGpuAdded={addGpu}
            onEditPlatform={role === 'ADMIN' ? setVariantOf : undefined}
          />
          <div className="grid grid-cols-2 gap-3 @max-[256px]/own-form:grid-cols-1">
            {loadTargets}
          </div>

          {notices}
          <div className="rounded-xl border border-border">
            <button
              type="button"
              aria-expanded={isAdvancedOpen}
              aria-controls="own-advanced"
              onClick={() => setIsAdvancedOpen((open) => !open)}
              className="flex min-h-10 w-full flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-xl px-3 py-2 text-left text-sm font-medium focus-visible:outline-2 focus-visible:outline-ring"
            >
              <span className="inline-flex items-center gap-1.5">
                <Icon
                  icon={
                    isAdvancedOpen ? 'solar:alt-arrow-down-linear' : 'solar:alt-arrow-right-linear'
                  }
                  aria-hidden="true"
                />
                Токены, KV-кэш и SLA
              </span>
              <span className="text-xs font-normal text-muted-foreground tabular-nums">
                {formatNumber(request)} / {formatNumber(response)} ток.
              </span>
            </button>
            <div id="own-advanced" hidden={!isAdvancedOpen} className="border-t border-border p-3">
              <div className="grid grid-cols-2 gap-3 @max-[256px]/own-form:grid-cols-1 @min-[560px]/own-form:grid-cols-4">
                <Field className="col-span-full" data-invalid={!!errors.kv_precision}>
                  <FieldLabel>Точность KV-кэша</FieldLabel>
                  <OwnEquipmentOptions
                    label="Точность KV-кэша"
                    options={[
                      { value: '16', label: '16 бит (авто)' },
                      ...kvPrecisionOptions.map((value) => ({ value, label: value })),
                    ]}
                    value={kvPrecision.toUpperCase()}
                    onChange={(value) => {
                      setValue('kv_precision', value, { shouldDirty: true });
                      form.clearErrors('kv_precision');
                    }}
                    describedBy={errors.kv_precision ? 'kv-precision-error' : undefined}
                  />
                  <FieldError id="kv-precision-error">{errors.kv_precision?.message}</FieldError>
                </Field>
                {tokenFields}
                {maxCtx > 0 && currentCtx > maxCtx && (
                  <div className="col-span-full">{contextSummary}</div>
                )}
                {latencyFields}
              </div>
              <div className="mt-4 grid grid-cols-2 gap-3 border-t border-border pt-3 @max-[256px]/own-form:grid-cols-1 @min-[512px]/own-form:grid-cols-3">
                <OwnEquipmentPlacementFields form={form} />
                {rackLimitField}
                {reserveField}
                <div className="col-span-full">{batchField}</div>
                <div className="col-span-full">{redundancyField}</div>
              </div>
            </div>
          </div>
          <div className="grid gap-2">
            <Button
              type="submit"
              size="lg"
              className="h-11 w-full gap-2 rounded-xl font-bold"
              ref={ownSubmit}
              disabled={calculationDisabled}
            >
              {isLoading && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
              {isLoading ? 'Считаем…' : 'Проверить оборудование'}
            </Button>
            <OwnEquipmentStandCheck
              check={ownCheck}
              candidate={ownCandidate}
              disabled={ownResultStale || isLoading}
            />
          </div>
        </form>
        {upgrade || (!ownCheck && !isLoading && !ownGpu) ? (
          <section className="flex flex-col items-start gap-3 rounded-2xl border border-dashed bg-background p-6">
            <span className="grid size-11 place-items-center rounded-xl bg-primary/10 text-primary">
              <Icon
                icon={upgrade ? 'solar:cpu-bolt-linear' : 'solar:server-square-linear'}
                className="size-6"
                aria-hidden
              />
            </span>
            <h2 className="text-lg font-semibold">
              {upgrade ? 'Подбор GPU для сервера' : 'Хватит ли текущего оборудования?'}
            </h2>
            <p className="text-sm text-muted-foreground">
              {upgrade
                ? 'Сравним подходящие карты по памяти, скорости и цене.'
                : 'Выберите сборку, модель и нагрузку – покажем, хватит ли памяти и скорости.'}
            </p>
            <Link
              className="text-sm font-medium text-link hover:underline"
              to={role === 'ADMIN' ? '/catalog?tab=platform&add=true' : '/catalog?tab=platform'}
            >
              {role === 'ADMIN' ? 'Добавить сборку заказчика' : 'Сборки в каталоге'}
            </Link>
          </section>
        ) : (
          <div className="flex min-w-0 flex-col gap-3">
            {ownGpu && (ownCheck || isLoading) && (
              <div
                role="tablist"
                aria-label="Режим результата"
                className="inline-flex w-fit flex-wrap gap-1 rounded-xl bg-muted p-1"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={ownRightTab === 'check'}
                  onClick={() => setOwnRightTab('check')}
                  className={cn(
                    'h-8 rounded-lg px-3 text-xs font-medium transition-colors',
                    ownRightTab === 'check'
                      ? 'bg-background text-foreground shadow-xs'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  Проверка модели
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={ownRightTab === 'models'}
                  onClick={() => setOwnRightTab('models')}
                  className={cn(
                    'h-8 rounded-lg px-3 text-xs font-medium transition-colors',
                    ownRightTab === 'models'
                      ? 'bg-background text-foreground shadow-xs'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  Подходящие LLM ({ownCardsPerServer} × {ownGpu.name})
                </button>
              </div>
            )}

            {ownGpu && ((!ownCheck && !isLoading) || ownRightTab === 'models') ? (
              <section className="rounded-2xl border border-border bg-background p-5 sm:p-6">
                <GpuModelsPanel
                  key={`${ownGpu.id}-${ownCardsPerServer}`}
                  gpu={ownGpu}
                  cardsPerServer={ownCardsPerServer}
                  platformName={ownPlatformName}
                  ramGb={
                    platforms.find((p) =>
                      equipmentMode === 'catalog'
                        ? p.name === ownPlatformName
                        : String(p.id) === platform
                    )?.ramGb
                  }
                  initialWeightsPrecision={weightPrecision || undefined}
                  initialRequest={reqLen}
                  initialResponse={resLen}
                  initialSessions={Number(getValues('sessions')) || undefined}
                  showHeader
                  onSelectModel={(selectedModelId, precision, values) => {
                    // Перед проверкой пересобираем варианты точности для новой модели и GPU.
                    flushSync(() => {
                      const { load_profile, ...overrides } = values;
                      applyLoadProfile(load_profile, overrides);
                      setValue('model', String(selectedModelId), { shouldDirty: true });
                      setValue('weight_precision', precision, { shouldDirty: true });
                      form.clearErrors(['model', 'weight_precision']);
                      setOwnRightTab('check');
                    });
                    void submit();
                  }}
                />
              </section>
            ) : (
              <OwnEquipmentResultPanel
                check={ownCheck}
                candidate={ownCandidate}
                loading={isLoading}
                stale={ownResultStale}
                formats={availablePrecisions}
                apply={applyOwnChanges}
                onShowCompatibleModels={ownGpu ? () => setOwnRightTab('models') : undefined}
              />
            )}
          </div>
        )}
      </div>
    </div>
  );
}
