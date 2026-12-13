import { useEffect, useState } from 'react';
import { Icon } from '@iconify/react';
import { Check, ChevronDown } from 'lucide-react';
import { DropdownMenu } from 'radix-ui';
import {
  Controller,
  useForm,
  useWatch,
  type Control,
  type FieldValues,
  type FieldError as FormError,
  type RegisterOptions,
  type UseFormRegister,
} from 'react-hook-form';
import { api, getApiError } from '@/api';
import type {
  AiModel,
  BenchmarkTest,
  CatalogPayload,
  CatalogRow,
  CatalogType,
  Gpu,
  GpuConfiguration,
  ServerPlatform,
} from '@/api-types';
import { cacheFormats, weightFormats } from '@/components/catalog/catalogFormats';
import {
  decodeVariants,
  encodeVariants,
  parseWeightVariants,
  serializeWeightVariants,
} from '@/lib/weightVariants';
import GpuPicker from '@/components/catalog/GpuPicker';
import ModelPicker from '@/components/catalog/ModelPicker';
import GpuFormatsField from '@/components/catalog/GpuFormatsField';
import WeightVariantsField from '@/components/catalog/WeightVariantsField';
import ComponentPriceDialog, {
  type PickedComponent,
} from '@/components/catalog/ComponentPriceDialog';
import { componentDefaultQuantity, shortTitle } from '@/lib/componentTitle';
import type { ComponentKind } from '@/lib/priceFeed';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

type FormValues = Record<string, string | number | boolean | number[] | null>;
type ConfigurationKind = NonNullable<GpuConfiguration['configurationType']>;

interface CatalogFieldDefinition {
  label: string;
  hint?: string;
  type?: 'number' | 'date' | 'textarea';
  required?: boolean;
  showOnCreate?: boolean;
  step?: string;
  min?: number;
  max?: number;
  maxLength?: number;
  options?: Record<string, string>;
  formats?: string[];
  /** Варианты весов модели (разрядность + метод) – одно поле вместо двух колонок. */
  variants?: boolean;
  /** Форматы GPU и пиковые TFLOPS по разрядностям – одно поле. */
  gpuFormats?: boolean;
  /** Значение есть в форме и уходит при сохранении, но рисует его другое поле. */
  hidden?: boolean;
  /** Поле с поиском по каталогу и во внешнем источнике (gpu-specs, Hugging Face). */
  picker?: 'gpu' | 'model';
  validate?: (value: FormValues[string], values: FormValues) => boolean | string;
}

function text(
  label: string,
  options: Omit<CatalogFieldDefinition, 'label'> = {}
): CatalogFieldDefinition {
  return { label, ...options };
}

function number(
  label: string,
  options: Omit<CatalogFieldDefinition, 'label'> = {}
): CatalogFieldDefinition {
  return { label, type: 'number', ...options };
}

const source = text('Источник', { required: true });
const sourceDate = text('Дата сверки', { type: 'date', required: true });

function formatOptions(formats: string[], saved?: string | null) {
  const available = saved ? [...new Set([...formats, saved])] : formats;
  return Object.fromEntries(available.map((format) => [format, format]));
}

const fieldsByType: Record<CatalogType, Record<string, CatalogFieldDefinition>> = {
  model: {
    developer: text('Разработчик', { required: true, maxLength: 255 }),
    paramsMrd: number('Параметры (млрд)', { required: true, step: 'any' }),
    activeParamsMrd: number('Активные параметры (MoE), млрд', {
      showOnCreate: true,
      hint: 'Число параметров, используемых для обработки одного токена. Полное число параметров указано в поле «Параметры (млрд)».',
      step: 'any',
      validate: (value, { paramsMrd }) =>
        Number(value) <= Number(paramsMrd) ||
        'Активных параметров не может быть больше общего числа',
    }),
    maxContextTokens: number('Контекст (токенов)', { required: true }),
    modality: text('Модальность', { required: true, maxLength: 100 }),
    precisions: text('Варианты весов', {
      required: true,
      variants: true,
      hint: 'Разрядность задаёт память и скорость в расчёте: BF16 и FP16 – 2 байта на параметр, FP8 и INT8 – 1, INT4 и FP4 – 0,5. Метод (AWQ, GPTQ, NVFP4) – чем сжаты веса, на память не влияет. Точность KV-кэша выбирается в самом расчёте.',
      validate: (value) => {
        const variants = decodeVariants(value);
        if (!variants.length) return 'Добавьте хотя бы один вариант весов';
        const { precisions, quantizationMethod } = serializeWeightVariants(variants);
        return (
          (precisions.length <= 100 && (quantizationMethod ?? '').length <= 50) ||
          'Слишком много вариантов – уберите лишние'
        );
      },
    }),
    // Без слоёв и голов не посчитать KV-кэш – как и при добавлении с Hugging Face, без них модель не берём
    layersCount: number('Слои', { required: true }),
    attentionHeads: number('Головы', { required: true }),
    kvHeads: number('KV-головы', { required: true }),
    headSize: number('Размер головы', { required: true }),
    hfId: text('ID на Hugging Face', {
      required: true,
      maxLength: 255,
      hint: 'Например, Qwen/Qwen3-8B. По нему стенд скачивает веса и токенизатор для теста, а у стенда по API – находит модель среди запущенных.',
    }),
    source,
    sourceDate,
  },
  gpu: {
    vramGb: number('Память (ГБ)', { required: true }),
    // Без скорости памяти и TDP не посчитать TPOT и энергопотребление – карта в расчёт не попадёт
    memoryBandwidthTbS: number('Пропускная способность (ТБ/с)', { required: true, step: 'any' }),
    // Пиковые TFLOPS вводятся в поле «Форматы и производительность»
    tflopsFp16: number('16 бит, TFLOPS', { step: 'any', hidden: true }),
    tflopsFp8: number('8 бит, TFLOPS', { step: 'any', hidden: true }),
    tflopsFp4: number('4 бита, TFLOPS', { step: 'any', hidden: true }),
    topsInt8: number('INT8, TOPS', { step: 'any', hidden: true }),
    powerW: number('Мощность (Вт)', { required: true }),
    formFactor: text('Форм-фактор', { required: true, maxLength: 50 }),
    supportedPrecisions: text('Форматы и производительность', {
      required: true,
      maxLength: 100,
      gpuFormats: true,
      hint: 'Какие форматы карта считает аппаратно и её пиковую производительность без разреженности. Расчёт берёт её по точности весов: без цифры скорость будет «нет данных». INT8 указывается отдельно в TOPS: у A100 FP8 нет, а у B300 INT8 в 30 раз медленнее FP8. INT4 (AWQ, GPTQ) считается в 16 битах.',
    }),
    source,
    sourceDate,
    priceRub: number('Цена (₽)', {
      step: '0.01',
      showOnCreate: true,
      hint: 'Нужна для нового подбора и TCO. Для расчёта на своём оборудовании можно не указывать.',
    }),
    priceSource: text('Источник цены', { required: true }),
    priceDate: text('Дата сверки цены', { type: 'date', required: true }),
  },
  config: {
    gpuName: text('GPU', { required: true, maxLength: 255 }),
    cardsPerServer: number('Карт на сервере', { required: true }),
    servers: number('Серверов', { required: true }),
    loadType: text('Тип нагрузки', { required: true, maxLength: 100 }),
    rackLimitKw: number('Лимит стойки (кВт)', { required: true, step: 'any', min: 8, max: 20 }),
    source,
    sourceDate,
  },
  platform: {
    manufacturer: text('Производитель', { required: true, maxLength: 255 }),
    customer: text('Заказчик', {
      showOnCreate: true,
      maxLength: 255,
      hint: 'Если это сборка заказчика – чья. Пусто – типовая сборка из прайса.',
    }),
    gpuSlots: number('Слоты GPU', { required: true, max: 8 }),
    gpuFormFactor: text('Форм-фактор GPU', {
      required: true,
      options: { SXM: 'SXM', PCIe: 'PCIe', OAM: 'OAM' },
    }),
    nvlink: text('Связь между картами', {
      required: true,
      options: { true: 'Да', false: 'Нет' },
      hint: 'Прямая связь карт внутри сервера в обход PCIe: NVLink у NVIDIA, MetaXLink у MetaX, HCCS у Huawei Ascend и т. п. Нужна, чтобы модель, разделённая на несколько карт, не упиралась в обмен данными.',
    }),
    heightU: number('Высота, U', {
      showOnCreate: true,
      min: 1,
      max: 20,
      hint: 'Сколько юнитов сервер занимает в стойке. По ней считается, сколько серверов влезет в стойку по месту. Не знаете – оставьте пустым, оценим по слотам: SXM и OAM на 8 карт – 8U, PCIe на 8 карт – 4U, меньше – 2U.',
    }),
    interconnect: text('Тип связи карт', {
      showOnCreate: true,
      maxLength: 100,
      hint: 'NVLink, MetaXLink, HCCS и т. п. Пусто – только «да/нет» выше.',
    }),
    cpuModel: text('Модель CPU', { showOnCreate: true, maxLength: 255 }),
    cpuCount: number('Количество CPU', { required: true, max: 2 }),
    cpuTdpW: number('TDP одного CPU (Вт)', { required: true }),
    otherPowerW: number('Прочее энергопотребление (Вт)', { required: true }),
    ramGb: number('ОЗУ, ГБ', {
      showOnCreate: true,
      min: 1,
      hint: 'Расчёт предупредит, если ОЗУ меньше видеопамяти карт в сервере: веса грузятся через ОЗУ.',
    }),
    storage: text('Накопители', {
      showOnCreate: true,
      maxLength: 255,
      hint: 'Как у заказчика, например «2 × 3,84 ТБ NVMe».',
    }),
    storageTb: number('Объём дисков, ТБ', {
      showOnCreate: true,
      step: 'any',
      hint: 'Всего. Расчёт предупредит, если веса модели не поместятся.',
    }),
    network: text('Сеть', {
      showOnCreate: true,
      maxLength: 255,
      hint: 'Например «2 × 100 GbE» или «4 × 400G InfiniBand».',
    }),
    priceWithoutGpuRub: number('Цена сервера без GPU (₽)', {
      required: true,
      step: '0.01',
      hint: 'Сервер целиком, кроме карт: шасси, процессоры, ОЗУ, диски и сеть. Карты расчёт добавит сам. В CAPEX: цена сервера × серверов + цена карт.',
    }),
    source: text('Источник (ссылка)', { required: true }),
    sourceDate,
    comment: text('Комментарий', { type: 'textarea', showOnCreate: true }),
  },
};

function fieldRules(field: CatalogFieldDefinition): RegisterOptions<FormValues> {
  return {
    required: field.required && 'Обязательное поле',
    maxLength: field.maxLength
      ? {
          value: field.maxLength,
          message: 'Не более ' + field.maxLength + ' символов',
        }
      : undefined,
    validate: (value, values) => {
      if (value === '' || value == null) return true;

      if (field.type === 'number') {
        const numeric = Number(value);
        if (!Number.isFinite(numeric) || numeric <= 0) return 'Введите число больше 0';
        if (!field.step && !Number.isInteger(numeric)) return 'Введите целое число';
        if (field.min != null && numeric < field.min) {
          return 'Введите число не меньше ' + field.min;
        }
        if (field.max != null && numeric > field.max) {
          return 'Введите число от ' + (field.min ?? 1) + ' до ' + field.max;
        }
      }

      if (field.required && !String(value).trim()) return 'Обязательное поле';
      return field.validate?.(value, values) ?? true;
    },
  };
}

function PrecisionSelect({
  id,
  label,
  value,
  options,
  error,
  onChange,
  onBlur,
  triggerRef,
}: {
  id: string;
  label: string;
  value: FormValues[string];
  options: string[];
  error?: FormError;
  onChange: (value: string) => void;
  onBlur: () => void;
  triggerRef: (element: HTMLButtonElement | null) => void;
}) {
  const selected = [
    ...new Set(
      String(value ?? '')
        .split(/[;,]+/)
        .map((format) => format.trim())
        .filter(Boolean)
    ),
  ];
  const formats = [...new Set([...options, ...selected])];

  return (
    <DropdownMenu.Root modal={false} onOpenChange={(open) => !open && onBlur()}>
      <DropdownMenu.Trigger
        ref={triggerRef}
        id={id}
        type="button"
        aria-label={label}
        aria-invalid={!!error}
        aria-describedby={error ? id + '-error' : undefined}
        className="flex h-10 w-full items-center justify-between gap-2 rounded-lg border border-input px-2.5 text-left text-sm focus-visible:outline-ring"
      >
        <span className="truncate">{selected.join(', ') || 'Выберите форматы'}</span>
        <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="start"
          sideOffset={4}
          className="z-50 max-h-56 min-w-[var(--radix-dropdown-menu-trigger-width)] overflow-y-auto rounded-lg border border-border bg-popover p-1 text-sm text-popover-foreground shadow-md"
        >
          {formats.map((format) => (
            <DropdownMenu.CheckboxItem
              key={format}
              checked={selected.includes(format)}
              onSelect={(event) => event.preventDefault()}
              onCheckedChange={(checked) => {
                const next = checked
                  ? [...selected, format]
                  : selected.filter((item) => item !== format);
                onChange(next.join(';'));
              }}
              className="flex cursor-default items-center gap-2 rounded-md px-2 py-1.5 outline-none focus:bg-accent focus:text-accent-foreground"
            >
              <span className="size-4">
                <DropdownMenu.ItemIndicator>
                  <Check aria-hidden="true" className="size-4" />
                </DropdownMenu.ItemIndicator>
              </span>
              {format}
            </DropdownMenu.CheckboxItem>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

interface CatalogLookupData {
  gpus: Gpu[];
  models: AiModel[];
  onGpuAdded: (gpu: Gpu) => void;
  onModelAdded: (model: AiModel) => void;
}

/**
 * Что помечать у подписи: если необязательных полей меньше – их («необязательно»),
 * если меньше обязательных – их. Все поля одного вида – не помечаем ничего.
 */
type RequiredMark = 'optional' | 'required' | null;

function requiredMark(fields: Record<string, CatalogFieldDefinition>): RequiredMark {
  const visible = Object.values(fields).filter(({ hidden }) => !hidden);
  const required = visible.filter((field) => field.required).length;
  const optional = visible.length - required;
  if (!required || !optional) return null;
  return optional <= required ? 'optional' : 'required';
}

/** Разделы сборки, детали которых можно взять из прайсов поставщиков. */
const SECTION_COMPONENTS: Record<string, ComponentKind[]> = {
  Основное: ['platform'],
  Процессоры: ['cpu'],
  'Память и диски': ['ram', 'disk'],
  'Сеть и связь карт': ['nic'],
};

const componentButton: Record<ComponentKind, string> = {
  platform: 'Платформа',
  cpu: 'CPU',
  ram: 'ОЗУ',
  disk: 'Диски',
  nic: 'Сетевая карта',
};

const rubles = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 });

/** Сборка вводится по шагам: сначала сам сервер, потом начинка, карты и цена. */
const PLATFORM_STEPS: {
  title: string;
  note: string;
  groups: { title: string; names: string[] }[];
}[] = [
  {
    title: 'Сервер',
    note: 'Что за сервер и чей',
    groups: [
      { title: 'Основное', names: ['name', 'manufacturer', 'customer'] },
      { title: 'Шасси', names: ['gpuSlots', 'gpuFormFactor', 'heightU'] },
    ],
  },
  {
    title: 'Начинка',
    note: 'CPU, память, диски, сеть',
    groups: [
      { title: 'Процессоры', names: ['cpuModel', 'cpuCount', 'cpuTdpW'] },
      { title: 'Память и диски', names: ['ramGb', 'storage', 'storageTb'] },
      { title: 'Сеть и связь карт', names: ['network', 'nvlink', 'interconnect'] },
    ],
  },
  {
    title: 'GPU',
    note: 'Если карты уже стоят',
    groups: [{ title: 'Карты в сборке', names: ['gpuId', 'gpuCount', 'serverCount'] }],
  },
  {
    title: 'Цена',
    note: 'Цена и источник',
    groups: [
      { title: 'Питание и цена', names: ['otherPowerW', 'priceWithoutGpuRub'] },
      { title: 'Источник', names: ['source', 'sourceDate', 'comment'] },
    ],
  },
];

function groupPlatformFields(fields: Record<string, CatalogFieldDefinition>) {
  const used = new Set<string>();
  const steps = PLATFORM_STEPS.map(({ title, note, groups }) => ({
    title,
    note,
    groups: groups.map((group) => ({
      title: group.title,
      entries: group.names
        .filter((name) => fields[name] && !used.has(name) && used.add(name))
        .map((name) => [name, fields[name]] as [string, CatalogFieldDefinition]),
    })),
  }));
  // Поле, которого нет в шагах (новое), не теряем – в последний шаг
  const rest = Object.entries(fields).filter(([name]) => !used.has(name));
  steps[steps.length - 1].groups.at(-1)!.entries.push(...rest);
  return steps.map((step) => ({
    ...step,
    groups: step.groups.filter(({ entries }) => entries.length > 0),
    names: step.groups.flatMap(({ entries }) => entries.map(([name]) => name)),
  }));
}

function CatalogField({
  name,
  field,
  mark,
  storedValue,
  control,
  register,
  error,
  lookup,
  wide,
}: {
  name: string;
  field: CatalogFieldDefinition;
  mark: RequiredMark;
  storedValue?: FormValues[string];
  control: Control<FormValues>;
  register: UseFormRegister<FormValues>;
  error?: FormError;
  lookup?: CatalogLookupData;
  /** Поле на всю ширину раздела (комментарий в форме платформы). */
  wide?: boolean;
}) {
  if (field.hidden) return null;
  const inputProps = {
    ...(!field.formats &&
      !field.picker &&
      !field.variants &&
      !field.gpuFormats &&
      register(name, fieldRules(field))),
    id: 'catalog-' + name,
    'aria-invalid': error ? true : undefined,
    'aria-describedby': error ? 'catalog-' + name + '-error' : undefined,
  };
  const controlClass = 'h-10 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm';
  const markText =
    mark === 'optional' && !field.required
      ? 'необязательно'
      : mark === 'required' && field.required
        ? 'обязательно'
        : null;
  const label = (
    <FieldLabel htmlFor={inputProps.id} className="min-h-5 whitespace-nowrap">
      {field.label}
      {markText && <span className="text-xs font-normal text-muted-foreground">{markText}</span>}
    </FieldLabel>
  );
  const formats = field.formats;
  const options = field.options && Object.entries(field.options);
  if (
    options &&
    typeof storedValue === 'string' &&
    storedValue &&
    !options.some(([value]) => value === storedValue)
  ) {
    options.push([storedValue, storedValue]);
  }

  return (
    <Field
      data-invalid={!!error}
      className={
        wide
          ? 'sm:col-span-full'
          : field.type === 'textarea' || field.variants || field.gpuFormats
            ? 'sm:col-span-2'
            : ''
      }
    >
      {field.hint ? (
        <div className="flex items-center gap-1">
          {label}
          <Tooltip>
            <TooltipTrigger
              type="button"
              aria-label={`Что означает ${field.label}`}
              className="inline-flex text-muted-foreground"
            >
              <Icon icon="solar:question-circle-linear" aria-hidden="true" />
            </TooltipTrigger>
            <TooltipContent sideOffset={5}>{field.hint}</TooltipContent>
          </Tooltip>
        </div>
      ) : (
        label
      )}
      {field.gpuFormats ? (
        <GpuFormatsField
          control={control as unknown as Control<FieldValues>}
          formatsRules={fieldRules(field) as RegisterOptions<FieldValues>}
          tflopsRules={
            fieldRules({
              label: 'TFLOPS',
              type: 'number',
              step: 'any',
            }) as RegisterOptions<FieldValues>
          }
        />
      ) : field.variants ? (
        <Controller
          name={name}
          control={control}
          rules={fieldRules(field)}
          defaultValue=""
          render={({ field: selection }) => (
            <WeightVariantsField
              id={inputProps.id}
              value={selection.value}
              onChange={selection.onChange}
              onBlur={selection.onBlur}
              invalid={!!error}
              describedBy={error ? inputProps.id + '-error' : undefined}
            />
          )}
        />
      ) : field.picker && lookup ? (
        <Controller
          name={name}
          control={control}
          rules={fieldRules(field)}
          defaultValue=""
          render={({ field: selection }) =>
            field.picker === 'gpu' ? (
              <GpuPicker
                id={inputProps.id}
                gpus={lookup.gpus}
                value={lookup.gpus.find((gpu) => gpu.name === selection.value)?.id ?? null}
                onChange={(_, gpu) => selection.onChange(gpu?.name ?? '')}
                onGpuAdded={lookup.onGpuAdded}
                invalid={!!error}
                describedBy={error ? inputProps.id + '-error' : undefined}
              />
            ) : (
              <ModelPicker
                id={inputProps.id}
                models={lookup.models}
                value={selection.value ? Number(selection.value) : null}
                onChange={(modelId) => selection.onChange(modelId == null ? '' : String(modelId))}
                onModelAdded={lookup.onModelAdded}
                placeholder="Выберите модель"
                invalid={!!error}
                describedBy={error ? inputProps.id + '-error' : undefined}
              />
            )
          }
        />
      ) : formats ? (
        <Controller
          name={name}
          control={control}
          rules={fieldRules(field)}
          defaultValue=""
          render={({ field: selection }) => (
            <PrecisionSelect
              id={inputProps.id}
              label={field.label}
              value={selection.value}
              options={formats}
              error={error}
              onChange={selection.onChange}
              onBlur={selection.onBlur}
              triggerRef={selection.ref}
            />
          )}
        />
      ) : options ? (
        <select {...inputProps} className={controlClass}>
          <option value="">Выберите значение</option>
          {options.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      ) : field.type === 'textarea' ? (
        <textarea {...inputProps} rows={2} className={controlClass} />
      ) : (
        <Input
          {...inputProps}
          type={field.type ?? 'text'}
          step={field.step}
          maxLength={field.maxLength}
        />
      )}
      {error && <FieldError id={inputProps.id + '-error'}>{error.message}</FieldError>}
    </Field>
  );
}

type CatalogEntryDialogProps = {
  platforms: Pick<ServerPlatform, 'id' | 'name'>[];
  gpus?: (Pick<Gpu, 'name'> & { id?: number })[];
  models?: Pick<AiModel, 'id' | 'name'>[];
  initialConfigurationKind?: ConfigurationKind;
  onSave: (type: CatalogType, payload: CatalogPayload) => Promise<void>;
  onClose: () => void;
} & (
  | {
      type: CatalogType;
      item?: CatalogRow | null;
      preset?: never;
    }
  | { preset: CatalogPayload; type?: never; item?: never }
);

export default function CatalogEntryDialog({
  type = 'config',
  platforms,
  gpus = [],
  models = [],
  initialConfigurationKind = 'PRESET',
  item,
  preset,
  onSave,
  onClose,
}: CatalogEntryDialogProps) {
  // Детали из прайсов: по одной на вид, цена × количество складывается в цену сервера без GPU
  const [components, setComponents] = useState<Partial<Record<ComponentKind, PickedComponent>>>({});
  const [componentKind, setComponentKind] = useState<ComponentKind | null>(null);
  const { control, handleSubmit, register, setError, setValue, getValues, trigger, formState } =
    useForm<FormValues>({
      defaultValues: item
        ? {
            ...item,
            nvlink: item.nvlink == null ? '' : String(item.nvlink),
            // Две колонки модели (разрядности и методы) – в одно поле «Варианты весов»
            ...(item.type === 'model' && {
              modality: item.modality?.replace(/(^|\/)(\s*)text(?=\s*(?:\/|$))/gi, '$1$2Текст'),
              precisions: encodeVariants(
                parseWeightVariants(item.precisions, item.quantizationMethod)
              ),
            }),
          }
        : {
            sourceDate: new Date().toLocaleDateString('sv-SE'),
            configurationType: initialConfigurationKind,
            ...preset,
          },
      mode: 'onTouched',
      shouldUnregister: true,
    });
  const { errors, isSubmitting, dirtyFields } = formState;
  // Найденное в gpu-specs или на Hugging Face уже сохранено в каталог – сразу доступно в полях
  const [addedGpus, setAddedGpus] = useState<Gpu[]>([]);
  const [addedModels, setAddedModels] = useState<AiModel[]>([]);
  const lookup: CatalogLookupData = {
    // Каталог передаёт полные строки GPU и моделей, тип пропса уже ради пресетов без списков
    gpus: [...(gpus as Gpu[]), ...addedGpus],
    models: [...(models as AiModel[]), ...addedModels],
    onGpuAdded: (gpu) => setAddedGpus((prev) => [...prev, gpu]),
    onModelAdded: (model) => setAddedModels((prev) => [...prev, model]),
  };
  const modelId = useWatch({ control, name: 'modelId' });
  const addingConfiguration = type === 'config' && !item && !preset;
  // В каталоге добавляют только сборки с тестами: сервер заказчика с картами заводится
  // в «Сборках» (конфигурация появится сама), вариант из расчёта – кнопкой в результате
  const addingBuild = addingConfiguration;
  const editingBuild = item?.type === 'config' && item.configurationType === 'BUILD';
  const buildModelId = addingBuild && modelId ? Number(modelId) : null;
  const [testState, setTestState] = useState<{
    modelId: number;
    tests: BenchmarkTest[];
    error?: string;
  } | null>(null);
  const [testAttempt, setTestAttempt] = useState(0);

  useEffect(() => {
    if (buildModelId == null) return;
    const controller = new AbortController();
    const { signal } = controller;

    api.getModelTests(buildModelId, signal).then(
      (tests) => {
        if (signal.aborted) return;
        setTestState({
          modelId: buildModelId,
          tests: tests.filter(({ ttftP99Ms, tpotP99Ms }) => ttftP99Ms != null && tpotP99Ms != null),
        });
      },
      () => {
        if (signal.aborted) return;
        setTestState({
          modelId: buildModelId,
          tests: [],
          error: 'Не удалось загрузить тесты модели.',
        });
      }
    );

    return () => controller.abort();
  }, [buildModelId, testAttempt]);

  useEffect(() => {
    if (addingBuild) setValue('testId', '');
  }, [addingBuild, modelId, setValue]);

  const modelTests = testState?.modelId === buildModelId ? testState : null;
  const testOptions = Object.fromEntries(
    (modelTests?.tests ?? []).map(({ id, gpuName, weightsPrecision, kvPrecision }) => [
      String(id),
      ['Тест №' + id, gpuName, weightsPrecision, kvPrecision].filter(Boolean).join(' / '),
    ])
  );

  const fields: Record<string, CatalogFieldDefinition> = {
    name: text('Название', { required: true, maxLength: 255 }),
    ...Object.fromEntries(
      Object.entries(fieldsByType[type]).filter(
        ([, field]) => item || field.required || field.showOnCreate
      )
    ),
    ...(type === 'platform' && {
      gpuId: number('GPU в сервере', {
        showOnCreate: true,
        options: Object.fromEntries(
          gpus.filter(({ id }) => id != null).map(({ id, name }) => [String(id), name])
        ),
        hint: 'Если сервер уже с картами. Тогда он появится и в «Конфигурациях LLM»: в «Своём оборудовании» видно, что можно сделать на нём. Пусто – карты подберёт расчёт.',
      }),
      gpuCount: number('Карт в сервере', {
        showOnCreate: true,
        min: 1,
        max: 8,
        hint: 'Сколько карт уже стоит. Пусто – все слоты заняты.',
        validate: (value, values) =>
          !value ||
          !values.gpuSlots ||
          Number(value) <= Number(values.gpuSlots) ||
          'Карт больше, чем слотов GPU',
      }),
      serverCount: number('Таких серверов у заказчика', { showOnCreate: true, min: 1 }),
    }),
    ...(type === 'config' && {
      platformId: number('Сборка', {
        required: true,
        options: Object.fromEntries(platforms.map(({ id, name }) => [String(id), name])),
      }),
    }),
    ...(addingConfiguration && {
      gpuName: text('GPU', { required: true, picker: 'gpu' }),
    }),
    ...(addingBuild && {
      modelId: number('Модель', { required: true, picker: 'model' }),
      tp: number('TP', { required: true }),
    }),
    ...((addingBuild || editingBuild) && {
      weightsPrecision: text('Точность весов', {
        required: true,
        options: formatOptions(weightFormats, item?.weightsPrecision),
      }),
      quantizationMethod: text('Метод квантования', { maxLength: 50 }),
      kvPrecision: text('Точность KV-кэша', {
        required: true,
        options: formatOptions(cacheFormats, item?.kvPrecision),
      }),
    }),
    ...(addingBuild && {
      testId: number('Тест с TTFT p99 и TPOT p99', {
        required: true,
        options: testOptions,
        validate: (value) => Object.hasOwn(testOptions, String(value)) || 'Выберите тест модели',
      }),
    }),
  };

  const mark = requiredMark(fields);
  const componentLines = Object.values(components);
  const componentsTotal = componentLines.reduce(
    (sum, { offer, quantity }) => sum + (offer.price_rub ?? 0) * quantity,
    0
  );

  function pickComponent(picked: PickedComponent) {
    const { kind, offer, quantity } = picked;
    const { extra } = offer;
    const name = shortTitle(kind, offer.title);
    const set = (field: string, value: string | number | undefined | null) =>
      value != null &&
      value !== '' &&
      setValue(field, String(value), { shouldDirty: true, shouldValidate: true });
    if (kind === 'platform') {
      if (!String(getValues('name') ?? '').trim()) set('name', name);
      set('manufacturer', offer.brand || name.split(' ')[0]);
    } else if (kind === 'cpu') {
      set('cpuModel', name);
      set('cpuCount', quantity);
      set('cpuTdpW', extra.tdpW);
    } else if (kind === 'ram') {
      set('ramGb', extra.moduleGb != null ? extra.moduleGb * quantity : null);
    } else if (kind === 'disk') {
      set('storage', quantity + ' × ' + name);
      set(
        'storageTb',
        extra.capacityTb != null ? Math.round(extra.capacityTb * quantity * 100) / 100 : null
      );
    } else if (kind === 'nic') {
      set(
        'network',
        quantity +
          ' × ' +
          (extra.ports != null && extra.portSpeed
            ? extra.ports + ' × ' + extra.portSpeed + ' – '
            : '') +
          name
      );
    }
    if (!String(getValues('source') ?? '').trim()) set('source', offer.url);
    const next = { ...components, [kind]: picked };
    setComponents(next);
    const total = Object.values(next).reduce(
      (sum, line) => sum + (line.offer.price_rub ?? 0) * line.quantity,
      0
    );
    set('priceWithoutGpuRub', Math.round(total * 100) / 100);
    setComponentKind(null);
  }

  const save = async (values: FormValues) => {
    const { testId, ...payload }: CatalogPayload = Object.fromEntries(
      Object.entries(fields).map(([name, field]) => {
        const value = String(values[name] ?? '').trim();
        if (name === 'nvlink') return [name, value === 'true'];
        return [name, field.type === 'number' && value ? Number(value) : value || null];
      })
    );

    if (item?.type === 'model' && item.modality != null && !dirtyFields.modality) {
      payload.modality = item.modality;
    }

    if (fields.precisions?.variants) {
      // Варианты не трогали – оставляем колонки как были, чтобы сохранение ничего не меняло молча
      const untouched = item?.type === 'model' && !dirtyFields.precisions;
      Object.assign(
        payload,
        untouched
          ? { precisions: item.precisions, quantizationMethod: item.quantizationMethod ?? null }
          : serializeWeightVariants(decodeVariants(values.precisions))
      );
    }

    if (type === 'config') {
      payload.configurationType = item?.configurationType ?? (addingBuild ? 'BUILD' : 'PRESET');
      if (addingBuild && typeof testId === 'number') {
        payload.testIds = [testId];
      } else if (editingBuild) {
        payload.modelId = item.modelId ?? null;
        payload.tp = item.tp ?? null;
        payload.testIds = item.testIds ?? null;
      }
    }

    if (type === 'platform' && componentLines.length > 0) {
      // Из чего собрана цена – в комментарий, чтобы через месяц было видно, откуда цифра
      const note =
        '[Цена из прайсов, ' +
        new Date().toLocaleDateString('ru-RU') +
        ': ' +
        componentLines
          .map(
            ({ kind, offer, quantity }) =>
              shortTitle(kind, offer.title) +
              (quantity > 1 ? ' × ' + quantity : '') +
              ' – ' +
              rubles.format((offer.price_rub ?? 0) * quantity) +
              ' ₽'
          )
          .join('; ') +
        ']';
      const comment = String(payload.comment ?? '')
        .replace(/\[Цена из прайсов[^\]]*\]/, '')
        .trim();
      payload.comment = comment ? comment + '\n' + note : note;
    }

    try {
      await onSave(type, payload);
    } catch (cause) {
      const error = getApiError(cause);
      for (const [name, message] of Object.entries(error.fieldErrors ?? {})) {
        if (Object.hasOwn(fields, name)) setError(name, { type: 'server', message });
      }
      setError('root', { message: error.message });
    }
  };

  const platformSteps = type === 'platform' ? groupPlatformFields(fields) : null;
  const [platformStep, setPlatformStep] = useState(0);

  async function goToPlatformStep(next: number) {
    if (!platformSteps || next === platformStep) return;
    // Вперёд – только когда текущий шаг заполнен верно; назад – всегда
    if (next > platformStep) {
      for (let index = platformStep; index < next; index++) {
        if (!(await trigger(platformSteps[index].names))) {
          setPlatformStep(index);
          return;
        }
      }
    }
    setPlatformStep(next);
  }

  function onInvalid(invalid: Record<string, unknown>) {
    if (!platformSteps) return;
    const index = platformSteps.findIndex(({ names }) => names.some((name) => name in invalid));
    if (index >= 0) setPlatformStep(index);
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !isSubmitting && onClose()}>
      <DialogContent
        size={type === 'platform' ? 'lg' : 'md'}
        aria-describedby={undefined}
        showCloseButton={!isSubmitting}
      >
        <DialogHeader>
          <DialogTitle>
            {preset
              ? 'Сохранить как пресет'
              : type === 'platform'
                ? item
                  ? 'Сборка: ' + (item.name ?? '')
                  : 'Новая сборка'
                : item
                  ? 'Редактировать запись'
                  : 'Добавить запись'}
          </DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit(save, onInvalid)} className="space-y-4">
          {platformSteps ? (
            <div className="grid gap-5">
              <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label="Шаги">
                {platformSteps.map(({ title, note }, index) => (
                  <li key={title}>
                    <button
                      type="button"
                      onClick={() => goToPlatformStep(index)}
                      aria-current={index === platformStep ? 'step' : undefined}
                      className={
                        'flex w-full items-center gap-2.5 rounded-xl border px-3 py-2 text-left transition-colors ' +
                        (index === platformStep
                          ? 'border-primary bg-primary/5'
                          : 'border-border hover:bg-muted/60')
                      }
                    >
                      <span
                        className={
                          'grid size-6 shrink-0 place-items-center rounded-full text-xs font-semibold ' +
                          (index < platformStep
                            ? 'bg-primary/15 text-primary'
                            : index === platformStep
                              ? 'bg-primary text-primary-foreground'
                              : 'bg-muted text-muted-foreground')
                        }
                      >
                        {index < platformStep ? <Check className="size-3.5" /> : index + 1}
                      </span>
                      <span className="min-w-0">
                        <span className="block text-sm font-medium">{title}</span>
                        <span className="block truncate text-xs text-muted-foreground">{note}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ol>
              {platformSteps.map(({ title, groups }, index) => (
                // Шаги не размонтируем: форма с shouldUnregister потеряла бы введённое
                <fieldset
                  key={title}
                  disabled={isSubmitting}
                  hidden={index !== platformStep}
                  className="grid gap-5"
                >
                  {index === 2 && (
                    <p className="text-sm text-muted-foreground">
                      Карты уже стоят – укажите какие: сборка сразу появится в «Конфигурациях LLM»,
                      и на главной можно посмотреть, какие модели она потянет. Карт нет – оставьте
                      пустым, их подберёт расчёт.
                    </p>
                  )}
                  {groups.map((group) => (
                    <section key={group.title} className="grid gap-3">
                      <div className="flex items-center justify-between gap-3 border-b border-border pb-1.5">
                        <h3 className="text-sm font-semibold">{group.title}</h3>
                        {SECTION_COMPONENTS[group.title] && (
                          <div className="flex gap-1.5">
                            {SECTION_COMPONENTS[group.title].map((kind) => (
                              <Button
                                key={kind}
                                type="button"
                                variant="ghost"
                                size="sm"
                                className="h-7 gap-1.5 text-link"
                                onClick={() => setComponentKind(kind)}
                              >
                                <Icon
                                  icon="solar:tag-price-linear"
                                  className="size-4"
                                  aria-hidden
                                />
                                {componentButton[kind]} из прайса
                              </Button>
                            ))}
                          </div>
                        )}
                      </div>
                      <div className="grid gap-x-4 gap-y-3 sm:grid-cols-2 md:grid-cols-3">
                        {group.entries.map(([name, field]) => (
                          <CatalogField
                            key={name}
                            name={name}
                            field={field}
                            mark={mark}
                            storedValue={item?.[name as keyof CatalogRow]}
                            control={control}
                            register={register}
                            error={errors[name]}
                            lookup={lookup}
                            wide={field.type === 'textarea'}
                          />
                        ))}
                      </div>
                      {group.title === 'Питание и цена' && componentLines.length > 0 && (
                        <div className="rounded-xl bg-muted/50 px-4 py-3 text-sm">
                          <p className="mb-2 font-medium">Цена сервера без GPU из прайсов</p>
                          <ul className="grid gap-1">
                            {componentLines.map(({ kind, offer, quantity }) => (
                              <li key={kind} className="flex justify-between gap-4">
                                <span className="truncate text-muted-foreground">
                                  {shortTitle(kind, offer.title)}
                                  {quantity > 1 && ' × ' + quantity}
                                </span>
                                <span className="tabular-nums">
                                  {rubles.format((offer.price_rub ?? 0) * quantity)} ₽
                                </span>
                              </li>
                            ))}
                          </ul>
                          <p className="mt-2 flex justify-between border-t pt-2 font-semibold">
                            <span>Итого</span>
                            <span className="tabular-nums">{rubles.format(componentsTotal)} ₽</span>
                          </p>
                        </div>
                      )}
                    </section>
                  ))}
                </fieldset>
              ))}
            </div>
          ) : (
            <fieldset disabled={isSubmitting} className="grid gap-4 sm:grid-cols-2">
              {Object.entries(fields).map(([name, field]) => (
                <CatalogField
                  key={name}
                  name={name}
                  field={field}
                  mark={mark}
                  storedValue={item?.[name as keyof CatalogRow]}
                  control={control}
                  register={register}
                  error={errors[name]}
                  lookup={lookup}
                />
              ))}
            </fieldset>
          )}
          {addingBuild &&
            buildModelId != null &&
            (modelTests?.error ? (
              <div className="flex items-center gap-2">
                <p role="alert" className="text-sm text-destructive-text">
                  {modelTests.error}
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setTestState(null);
                    setTestAttempt((value) => value + 1);
                  }}
                >
                  Повторить
                </Button>
              </div>
            ) : !modelTests || modelTests.tests.length === 0 ? (
              <p role="status" className="text-sm text-muted-foreground">
                {modelTests
                  ? 'У модели нет тестов с TTFT p99 и TPOT p99.'
                  : 'Загружаем тесты модели…'}
              </p>
            ) : null)}
          {errors.root && <FieldError>{errors.root.message}</FieldError>}
          {platformSteps && platformStep < platformSteps.length - 1 ? (
            <div className="flex gap-2">
              {platformStep > 0 && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setPlatformStep(platformStep - 1)}
                >
                  Назад
                </Button>
              )}
              <Button
                type="button"
                className="flex-1"
                onClick={() => goToPlatformStep(platformStep + 1)}
              >
                Дальше
              </Button>
              {item && (
                <Button type="submit" variant="outline" disabled={isSubmitting}>
                  Сохранить
                </Button>
              )}
            </div>
          ) : (
            <div className="flex gap-2">
              {platformSteps && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setPlatformStep(platformStep - 1)}
                >
                  Назад
                </Button>
              )}
              <Button type="submit" className="flex-1" disabled={isSubmitting}>
                {item ? 'Сохранить изменения' : platformSteps ? 'Создать сборку' : 'Создать'}
              </Button>
            </div>
          )}
        </form>
        {componentKind && (
          <ComponentPriceDialog
            kind={componentKind}
            defaultQuantity={
              components[componentKind]?.quantity ?? componentDefaultQuantity[componentKind]
            }
            maxQuantity={componentKind === 'cpu' ? 2 : 64}
            onPick={pickComponent}
            onClose={() => setComponentKind(null)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
