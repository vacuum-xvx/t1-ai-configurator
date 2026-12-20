import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Icon } from '@iconify/react';
import { toast } from 'sonner';
import { api, getApiError } from '@/api';
import type { AiModel, Gpu, Stand, StandBenchTool, StandJobInput } from '@/api-types';
import { DEFAULT_BENCH_TOOL } from '@/api-types';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { InfoHint } from '@/components/ui/info-hint';
import GpuPicker from '@/components/catalog/GpuPicker';
import ModelPicker from '@/components/catalog/ModelPicker';
import { standRamFits, standRamLabel } from '@/lib/offload';
import { parseWeightVariants, precisionChoices } from '@/lib/weightVariants';
import { isHfGated } from '@/lib/catalogLookup';
import { engineOnlyModels } from './standUtils';
import { checkEngineMemory, formatGb } from './engineMemory';

// Бенч запускает движок только в этих точностях: FP8 весов – квантованием при запуске, KV – флагом,
// INT8 – только готовые INT8-веса (сам движок в INT8 не квантует)
const BENCH_PRECISIONS = ['BF16', 'FP16', 'FP8', 'INT8'];

const formatList = (value?: string | null) =>
  (value ?? '')
    .toUpperCase()
    .split(/[;,]/)
    .map((item) => item.trim())
    .filter(Boolean);

/**
 * Точности весов, в которых можно прогнать тест: из вариантов модели (FP8 – и из 16-битных,
 * движок квантует сам) и только те, что карта умеет сама. В отличие от расчёта BF16 на карте
 * без BF16 не подменяем: движок с --dtype bfloat16 там не запустится.
 * Карта без списка форматов – не ограничиваем.
 */
function testWeightPrecisions(model?: AiModel, gpu?: Gpu) {
  const card = formatList(gpu?.supportedPrecisions);
  const modelWeights = model
    ? precisionChoices(parseWeightVariants(model.precisions, model.quantizationMethod)).map(
        ({ value }) => value
      )
    : BENCH_PRECISIONS;
  // BF16 и FP16 – одни и те же 2 байта: движок приведёт одно к другому (--dtype)
  const has16 = modelWeights.some((value) => ['BF16', 'FP16', 'FP32'].includes(value));
  // INT8 – если сама запись модели и есть INT8-веса (…-W8A8, …-GPTQ-Int8): при 16-битных вариантах
  // под тем же ID движок скачал бы 16-битные веса, и тест был бы подписан неверно
  const int8Checkpoint = modelWeights.includes('INT8') && !has16;
  return BENCH_PRECISIONS.filter(
    (precision) =>
      (precision === 'FP8'
        ? modelWeights.includes('FP8')
        : precision === 'INT8'
          ? int8Checkpoint
          : has16) &&
      (!card.length || card.includes(precision))
  );
}

/**
 * KV-кэш без флага движок держит в той же 16-битной точности, что и веса (у FP8-весов – BF16),
 * поэтому второй 16-битный вариант был бы записан неверно. Плюс FP8, если его умеет карта.
 */
function testKvPrecisions(weights: string, gpu?: Gpu) {
  const card = formatList(gpu?.supportedPrecisions);
  // У INT8-весов вычисления и KV в 16 битах: BF16, а если карта его не умеет (MetaX C550) – FP16
  const int8Kv = card.length && !card.includes('BF16') ? 'FP16' : 'BF16';
  return [
    weights === 'FP16' ? 'FP16' : weights === 'INT8' ? int8Kv : 'BF16',
    ...(!card.length || card.includes('FP8') ? ['FP8'] : []),
  ];
}

export interface StandRunJobDialogProps {
  stand: Stand | null;
  models: AiModel[];
  gpus: Gpu[];
  onClose: () => void;
  onCreated: () => void;
  onModelAdded?: (model: AiModel) => void;
  onGpuAdded?: (gpu: Gpu) => void;
  /** Что подставить сразу – например, из демо выгрузки в ОЗУ. */
  initial?: {
    modelId?: number;
    gpuId?: number;
    gpuCount?: number;
    tp?: number;
    /** Сколько всего вынести в ОЗУ, ГБ; на карту для vLLM поделит само окно. */
    offloadTotalGb?: number;
    inputTokens?: number;
    outputTokens?: number;
    concurrency?: number;
    weightsPrecision?: string;
  };
}

function parsePositiveInt(raw: string): number | null {
  const num = Number(raw.trim());
  return Number.isInteger(num) && num > 0 ? num : null;
}

function parsePositiveDecimal(raw: string): number | null {
  const normalized = raw.trim().replace(',', '.');
  if (!normalized) return null;
  const num = Number(normalized);
  return Number.isFinite(num) && num > 0 ? num : NaN;
}

/** Свежие записи каталога поверх списка страницы; добавленные в этом окне – тоже на месте. */
function mergeById<T extends { id: number }>(fresh: T[] | undefined, page: T[]): T[] {
  if (!fresh) return page;
  const ids = new Set(fresh.map(({ id }) => id));
  return [...fresh, ...page.filter(({ id }) => !ids.has(id))];
}

function StandRunJobForm({
  stand,
  models: pageModels,
  gpus: pageGpus,
  onClose,
  onCreated,
  onModelAdded,
  onGpuAdded,
  initial,
}: Omit<StandRunJobDialogProps, 'stand'> & { stand: Stand }) {
  // Страница стендов грузит каталог один раз; если форматы карты или веса модели поправили
  // в каталоге, окно должно видеть новое – перечитываем при каждом открытии
  const [fresh, setFresh] = useState<{ models?: AiModel[]; gpus?: Gpu[] }>({});
  useEffect(() => {
    let active = true;
    api.getModels().then(
      (items) => active && setFresh((current) => ({ ...current, models: items })),
      () => undefined
    );
    api.getGpus().then(
      (items) => active && setFresh((current) => ({ ...current, gpus: items })),
      () => undefined
    );
    return () => {
      active = false;
    };
  }, []);
  const models = mergeById(fresh.models, pageModels);
  const gpus = mergeById(fresh.gpus, pageGpus);
  const defaultGpuId =
    stand.gpu?.id != null ? String(stand.gpu.id) : gpus[0]?.id != null ? String(gpus[0].id) : '';
  const initialGpuCount = initial?.gpuCount ?? (stand.gpuCount > 0 ? stand.gpuCount : 1);
  // Выгрузку в ОЗУ задаёт движку сам сервис – только на SSH-стенде с автоуправлением
  const offloadAllowed = Boolean(stand.ssh?.enabled && stand.ssh.autoManage);

  const suggestions = useMemo(() => {
    const names = [
      ...(stand.api?.discoveredModels ?? []),
      ...stand.models.map((item) => item.hfId ?? item.name),
    ];
    return [...new Set(names)].slice(0, 6);
  }, [stand]);

  const defaultModel = stand.models[0]
    ? (models.find((m) => m.id === stand.models[0].id) ?? null)
    : (models.find((m) => stand.api?.discoveredModels.includes(m.hfId ?? '')) ?? null);

  const [modelId, setModelId] = useState<number | null>(
    initial?.modelId ?? defaultModel?.id ?? null
  );
  const [gpuId, setGpuId] = useState<number | null>(
    initial?.gpuId ?? (defaultGpuId ? Number(defaultGpuId) : null)
  );
  const [gpuCount, setGpuCount] = useState(String(initialGpuCount));
  const [tp, setTp] = useState(String(initial?.tp ?? initialGpuCount));
  // Человек думает суммой – «вынести 140 ГБ»; vLLM задаёт выгрузку на каждую карту (--cpu-offload-gb)
  const [offloadGb, setOffloadGb] = useState(
    initial?.offloadTotalGb ? String(initial.offloadTotalGb) : ''
  );
  const offloadTotal = Number(offloadGb.trim().replace(',', '.')) || 0;
  const offloadCards = parsePositiveInt(tp) ?? 1;
  const offloadPerCard = offloadTotal > 0 ? Math.ceil(offloadTotal / offloadCards) : 0;
  const [weightsChoice, setWeightsPrecision] = useState<string>(
    initial?.weightsPrecision ?? 'BF16'
  );
  const [kvChoice, setKvPrecision] = useState<string>('BF16');
  const [inputTokens, setInputTokens] = useState(String(initial?.inputTokens ?? 1024));
  const [outputTokens, setOutputTokens] = useState(String(initial?.outputTokens ?? 256));
  const [concurrency, setConcurrency] = useState(String(initial?.concurrency ?? 8));
  const [requestRate, setRequestRate] = useState('');
  const [benchTool, setBenchTool] = useState<StandBenchTool>(DEFAULT_BENCH_TOOL);
  const [targetOnly, setTargetOnly] = useState(true);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Закрытая модель без токена у исполнителя: веса не скачать – не даём запустить заранее.
  // Касается только стенда, где движок запускает сервис: готовый API или уже скачанная модель
  // токена не требуют. Нет сети до Hugging Face – не знаем и не мешаем, проверит сам исполнитель
  const hfId = models.find((m) => m.id === modelId)?.hfId?.trim() ?? '';
  const [gated, setGated] = useState<{ hfId: string; value: boolean | null } | null>(null);
  const [hfTokenConfigured, setHfTokenConfigured] = useState<boolean | null>(null);
  useEffect(() => {
    let active = true;
    api.getWorkerStatus().then(
      (status) => active && setHfTokenConfigured(status.hfTokenConfigured),
      () => undefined
    );
    return () => {
      active = false;
    };
  }, []);
  useEffect(() => {
    if (!hfId) return;
    let active = true;
    void isHfGated(hfId).then((value) => active && setGated({ hfId, value }));
    return () => {
      active = false;
    };
  }, [hfId]);
  const downloadsWeights =
    Boolean(stand.ssh?.enabled && stand.ssh.autoManage) &&
    !stand.models.some((item) => item.hfId === hfId) &&
    !stand.api?.discoveredModels.includes(hfId);
  const missingHfToken =
    downloadsWeights && gated?.hfId === hfId && gated.value === true && hfTokenConfigured === false;

  // Стенд только с адресом движка: другую модель сервис запустить не может – заявка ждала бы вечно
  const runningModels = engineOnlyModels(stand);
  const notRunning =
    targetOnly &&
    runningModels != null &&
    hfId !== '' &&
    !runningModels.some((id) => id.toLowerCase() === hfId.toLowerCase());

  // Сменили модель или карту – выбранная точность могла стать недоступной: берём первую доступную
  const selectedGpu = gpus.find((g) => g.id === gpuId);
  const weightOptions = testWeightPrecisions(
    models.find((m) => m.id === modelId),
    selectedGpu
  );
  const weightsPrecision = weightOptions.includes(weightsChoice)
    ? weightsChoice
    : (weightOptions[0] ?? '');
  const kvOptions = weightsPrecision ? testKvPrecisions(weightsPrecision, selectedGpu) : [];
  const kvPrecision = kvOptions.includes(kvChoice) ? kvChoice : (kvOptions[0] ?? '');

  function handleGpuCountChange(raw: string) {
    setGpuCount(raw);
    const parsedCount = parsePositiveInt(raw);
    const parsedTp = parsePositiveInt(tp);
    if (parsedCount != null && parsedTp != null && parsedTp > parsedCount) {
      setTp(String(parsedCount));
    }
  }

  function handleTpChange(raw: string) {
    const parsedCount = parsePositiveInt(gpuCount);
    const parsedTp = parsePositiveInt(raw);
    if (parsedCount != null && parsedTp != null && parsedTp > parsedCount) {
      setTp(String(parsedCount));
      return;
    }
    setTp(raw);
  }

  // Влезет ли тест: веса без запаса расчёта, служебное движка и остаток под KV-кэш
  const memory = checkEngineMemory({
    model: models.find((m) => m.id === modelId),
    vramGb: gpus.find((g) => g.id === gpuId)?.vramGb,
    gpuCount: parsePositiveInt(gpuCount) ?? 1,
    weightsPrecision,
    kvPrecision,
    inputTokens: parsePositiveInt(inputTokens) ?? 0,
    outputTokens: parsePositiveInt(outputTokens) ?? 0,
    concurrency: parsePositiveInt(concurrency) ?? 1,
  });

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (submitting) return;

    const parsedModelId = modelId;
    const parsedGpuId = gpuId;
    const parsedGpuCount = parsePositiveInt(gpuCount);
    const parsedTp = parsePositiveInt(tp);
    const parsedInput = parsePositiveInt(inputTokens);
    const parsedOutput = parsePositiveInt(outputTokens);
    const parsedConcurrency = parsePositiveInt(concurrency);
    const parsedRate = parsePositiveDecimal(requestRate);

    if (!parsedModelId) {
      setError('Выберите модель для тестирования');
      return;
    }
    if (!weightsPrecision || !kvPrecision) {
      setError('У модели и карты нет общей точности, в которой стенд может прогнать тест');
      return;
    }
    // Старые записи каталога могут быть без ID – иначе заявка упадёт уже на стенде
    if (!models.find((m) => m.id === parsedModelId)?.hfId?.trim()) {
      setError('У модели в каталоге не указан ID на Hugging Face – по нему стенд скачивает веса');
      return;
    }
    if (!parsedGpuId) {
      setError('Выберите GPU для заявки');
      return;
    }
    if (!parsedGpuCount) {
      setError('Количество GPU должно быть целым числом больше 0');
      return;
    }
    if (targetOnly && !stand.isSimulator && parsedGpuCount > initialGpuCount) {
      setError('На выбранном стенде доступно GPU: ' + initialGpuCount);
      return;
    }
    if (targetOnly && !stand.isSimulator && stand.gpu && parsedGpuId !== stand.gpu.id) {
      setError(
        'На этом стенде установлена другая GPU. Отключите «Только на этом стенде» для поиска.'
      );
      return;
    }
    if (!parsedTp || parsedTp > parsedGpuCount) {
      setError('TP должен быть целым числом от 1 до количества GPU');
      return;
    }
    if (!parsedInput || !parsedOutput || !parsedConcurrency) {
      setError('Токены запроса и ответа и число параллельных запросов – целые числа больше 0');
      return;
    }
    if (Number.isNaN(parsedRate)) {
      setError('Частота запросов (RPS) должна быть числом больше 0');
      return;
    }

    const parsedOffload = offloadPerCard;
    if (!Number.isFinite(offloadTotal) || offloadTotal < 0 || parsedOffload > 512) {
      setError('Выгрузка в ОЗУ – число больше 0 и не больше 512 ГБ на каждую карту');
      return;
    }
    const offloaded = offloadAllowed && parsedOffload > 0;

    const payload: StandJobInput = {
      calculationId: null,
      // С выгрузкой – только этот стенд: её задаёт сервис при запуске движка
      targetStandId: targetOnly || offloaded ? stand.id : null,
      benchTool,
      variant: {
        model: { id: parsedModelId },
        gpu: { id: parsedGpuId },
        platform: stand.platform?.id ? { id: stand.platform.id } : null,
        gpuCount: parsedGpuCount,
        tp: parsedTp,
        weightsPrecision,
        kvPrecision,
        cpuOffloadGb: offloaded ? parsedOffload : null,
      },
      load: {
        inputTokens: parsedInput,
        outputTokens: parsedOutput,
        concurrency: parsedConcurrency,
        requestRate: parsedRate,
      },
    };

    setError('');
    setSubmitting(true);
    try {
      const created = await api.createStandJob(payload);
      toast.success(`Заявка №${created.id} создана`, {
        description: targetOnly
          ? `Направлена на стенд «${stand.name}»`
          : 'Отправлена в общий пул маршрутизации',
      });
      onCreated();
    } catch (cause) {
      const apiError = getApiError(cause);
      const details = Object.values(apiError.fieldErrors ?? {}).join(' · ');
      const message = apiError.message || 'Не удалось создать заявку на тест';
      setError(details ? `${message}: ${details}` : message);
      toast.error(message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <Field>
        <FieldLabel htmlFor="job-model">Модель</FieldLabel>
        <ModelPicker
          id="job-model"
          models={models}
          value={modelId}
          onChange={setModelId}
          suggestions={suggestions}
          onModelAdded={onModelAdded}
        />
      </Field>

      <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-3">
        <Field>
          <FieldLabel htmlFor="job-input-tokens">Запрос, токенов</FieldLabel>
          <Input
            id="job-input-tokens"
            type="number"
            min={1}
            step={1}
            value={inputTokens}
            onChange={(event) => setInputTokens(event.target.value)}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="job-output-tokens">Ответ, токенов</FieldLabel>
          <Input
            id="job-output-tokens"
            type="number"
            min={1}
            step={1}
            value={outputTokens}
            onChange={(event) => setOutputTokens(event.target.value)}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="job-concurrency">Параллельных запросов</FieldLabel>
          <Input
            id="job-concurrency"
            type="number"
            min={1}
            step={1}
            value={concurrency}
            onChange={(event) => setConcurrency(event.target.value)}
          />
        </Field>
      </div>

      <label className="flex items-center gap-2.5 text-sm text-foreground">
        <Switch id="job-target-only" checked={targetOnly} onCheckedChange={setTargetOnly} />
        Только на этом стенде
        <InfoHint>
          Выключите, и сервис сам выберет любой свободный подходящий стенд. Если стенд сейчас не на
          связи, заявка подождёт в очереди.
        </InfoHint>
      </label>

      {/* Пришли из демо выгрузки – раздел с выгрузкой открыт сразу */}
      <details
        open={Boolean(initial?.offloadTotalGb)}
        className="rounded-xl border border-border px-3.5 py-2.5"
      >
        <summary className="cursor-pointer text-xs font-medium text-muted-foreground">
          Дополнительно: GPU, точность, выгрузка в ОЗУ, RPS
        </summary>
        <div className="mt-3 space-y-3">
          <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-[2fr_1fr_1fr]">
            <Field>
              <FieldLabel htmlFor="job-gpu">GPU</FieldLabel>
              <GpuPicker
                id="job-gpu"
                gpus={gpus}
                value={gpuId}
                onChange={setGpuId}
                onGpuAdded={onGpuAdded}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="job-gpu-count">Карт GPU</FieldLabel>
              <Input
                id="job-gpu-count"
                type="number"
                min={1}
                step={1}
                value={gpuCount}
                onChange={(event) => handleGpuCountChange(event.target.value)}
              />
            </Field>
            <Field>
              <FieldLabel htmlFor="job-tp">Tensor Parallel (TP)</FieldLabel>
              <Input
                id="job-tp"
                type="number"
                min={1}
                max={parsePositiveInt(gpuCount) ?? undefined}
                step={1}
                value={tp}
                onChange={(event) => handleTpChange(event.target.value)}
              />
            </Field>
          </div>

          <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-3">
            <Field>
              <span className="flex items-center gap-1.5">
                <FieldLabel htmlFor="job-weights-precision">Точность весов</FieldLabel>
                <InfoHint>
                  Только то, что есть у модели и умеет карта. FP8 из 16-битных весов движок делает
                  сам при запуске. INT8 – только для модели, которая сама в INT8 (например, …-W8A8
                  или …-GPTQ-Int8): добавьте её в каталог отдельно.
                </InfoHint>
              </span>
              <Select value={weightsPrecision} onValueChange={setWeightsPrecision}>
                <SelectTrigger id="job-weights-precision">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {weightOptions.map((precision) => (
                    <SelectItem key={precision} value={precision}>
                      {precision}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field>
              <FieldLabel htmlFor="job-kv-precision">Точность KV-кэша</FieldLabel>
              <Select value={kvPrecision} onValueChange={setKvPrecision}>
                <SelectTrigger id="job-kv-precision">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {kvOptions.map((precision) => (
                    <SelectItem key={precision} value={precision}>
                      {precision}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field>
              <FieldLabel htmlFor="job-rps">Ограничение RPS</FieldLabel>
              <Input
                id="job-rps"
                type="number"
                min={0.1}
                step="any"
                placeholder="Авто"
                value={requestRate}
                onChange={(event) => setRequestRate(event.target.value)}
              />
            </Field>
          </div>

          {offloadAllowed && (
            <Field>
              <FieldLabel htmlFor="job-offload" className="flex items-center gap-1.5">
                Выгрузка весов в ОЗУ, ГБ
                <InfoHint>
                  Часть весов модели держится в оперативной памяти сервера, а не на видеокарте: так
                  запускается модель, которой не хватает видеопамяти. Генерация медленнее. Такой
                  замер не попадает в расчёт – подбор считает модель целиком на видеокартах.
                  Укажите, сколько вынести всего: vLLM задаёт выгрузку на каждую карту, поделим
                  сами.
                </InfoHint>
              </FieldLabel>
              <Input
                id="job-offload"
                type="number"
                min={0}
                step="1"
                placeholder="Без выгрузки"
                value={offloadGb}
                onChange={(event) => setOffloadGb(event.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                {offloadTotal > 0 &&
                  offloadCards > 1 &&
                  `по ${offloadPerCard.toLocaleString('ru-RU')} ГБ с каждой из ${offloadCards} карт · `}
                {standRamLabel(stand) ?? 'ОЗУ стенда ещё не проверяли'}
                {offloadTotal > 0 &&
                  !standRamFits(stand, offloadPerCard * offloadCards) &&
                  ' – для такой выгрузки не хватит, тест остановится до запуска'}
              </p>
            </Field>
          )}

          <Field>
            <FieldLabel htmlFor="job-bench-tool" className="flex items-center gap-1.5">
              Инструмент замера
              <InfoHint>
                Чем давать нагрузку. Оба гоняют одинаковые запросы, результат приводится к одним
                метрикам (TTFT, TPOT, p99), в тесте записано, чем мерили. Для сравнения тестов между
                собой берите один инструмент.
              </InfoHint>
            </FieldLabel>
            <Select
              value={benchTool}
              onValueChange={(value) => setBenchTool(value as StandBenchTool)}
            >
              <SelectTrigger id="job-bench-tool" className="sm:w-64">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="GUIDELLM">GuideLLM</SelectItem>
                <SelectItem value="VLLM_BENCH">vllm bench serve</SelectItem>
              </SelectContent>
            </Select>
          </Field>
        </div>
      </details>

      {memory && (
        <p
          className={
            'flex items-start gap-2 rounded-lg border px-3.5 py-2.5 text-sm ' +
            (memory.kind === 'tight'
              ? 'border-amber-200 bg-amber-50 text-amber-950'
              : 'border-red-200 bg-red-50 text-red-950')
          }
        >
          <Icon
            icon="solar:danger-triangle-linear"
            className="mt-0.5 size-4 shrink-0"
            aria-hidden="true"
          />
          <span>
            {memory.kind === 'no-fit' &&
              `Не влезет в память: веса ≈ ${formatGb(memory.weightsGb)} ГБ и служебное движка ≈ ${formatGb(memory.overheadGb)} ГБ, а движку доступно ≈ ${formatGb(memory.availableGb)} ГБ. Возьмите FP8 или INT8, больше GPU или модель поменьше.`}
            {memory.kind === 'no-start' &&
              `Веса влезут, но под KV-кэш останется ≈ ${formatGb(memory.kvGb)} ГБ, а на один запрос длиной ${memory.maxModelLen.toLocaleString('ru-RU')} токенов нужно ≈ ${formatGb(memory.oneRequestGb)} ГБ – движок не запустится. Возьмите KV-кэш в FP8, больше GPU или запрос покороче.`}
            {memory.kind === 'tight' &&
              `Влезет впритык: под KV-кэш ≈ ${formatGb(memory.kvGb)} ГБ, одновременно поместится ≈ ${memory.fitRequests} из ${memory.concurrency} запросов. Остальные подождут, и скорость в замере выйдет ниже.`}
          </span>
        </p>
      )}

      {missingHfToken && (
        <FieldError>
          Модель закрытая, а сервису не задан токен Hugging Face – веса не скачать. Задайте секрет
          HF_TOKEN исполнителя тестов и примите условия модели на huggingface.co.
        </FieldError>
      )}
      {notRunning && runningModels && (
        <p className="text-sm text-muted-foreground">
          При последней проверке движок показывал{' '}
          {runningModels.map((id) => id.split('/').pop() ?? id).join(', ')}. При отправке сервис
          уточнит устаревшие данные. Чтобы найти другой стенд, отключите «Только на этом стенде».
        </p>
      )}
      {error && <FieldError>{error}</FieldError>}

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose} disabled={submitting}>
          Отмена
        </Button>
        <Button type="submit" disabled={submitting || missingHfToken}>
          <Icon icon="solar:bolt-linear" aria-hidden="true" />
          {submitting ? 'Отправка…' : 'Запустить тест'}
        </Button>
      </DialogFooter>
    </form>
  );
}

export default function StandRunJobDialog({
  stand,
  models,
  gpus,
  onClose,
  onCreated,
  onModelAdded,
  onGpuAdded,
  initial,
}: StandRunJobDialogProps) {
  return (
    <Dialog open={Boolean(stand)} onOpenChange={(open) => !open && onClose()}>
      {/* Без автофокуса: иначе сразу раскрывается список моделей */}
      <DialogContent size="md" onOpenAutoFocus={(event) => event.preventDefault()}>
        <DialogHeader>
          <DialogTitle>Тест на стенде {stand?.name}</DialogTitle>
          <DialogDescription>Результат появится в «Тестах скорости».</DialogDescription>
        </DialogHeader>
        {stand && (
          <StandRunJobForm
            key={stand.id}
            stand={stand}
            models={models}
            gpus={gpus}
            onClose={onClose}
            onCreated={onCreated}
            onModelAdded={onModelAdded}
            onGpuAdded={onGpuAdded}
            initial={initial}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
