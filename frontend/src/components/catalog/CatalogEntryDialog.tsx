import { useEffect, useRef, useState } from 'react';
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
import { Card } from '@/components/ui/card';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { WizardStepIndicator } from '@/components/ui/wizard-step-indicator';
import { cn } from '@/lib/utils';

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

function validatePrice(value: FormValues[string]) {
  const price = Number(value);
  return price === Number(price.toFixed(2)) || 'Укажите цену с точностью до копеек';
}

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
      validate: validatePrice,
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
      hint: 'Если это сервер заказчика – чей. Карты к нему подберёт расчёт.',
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
    otherPowerW: number('Прочее потребление, Вт', { required: true }),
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
      validate: validatePrice,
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

type CatalogStep = 1 | 2 | 3 | 4;
type CatalogFieldGroup = { step: CatalogStep; title?: string; names: string[] };

const CATALOG_WIZARDS: Record<
  CatalogType,
  {
    title: string;
    navigationLabel: string;
    steps: { id: CatalogStep; title: string }[];
    groups: CatalogFieldGroup[];
  }
> = {
  model: {
    title: 'Добавить модель',
    navigationLabel: 'Этапы добавления модели',
    steps: [
      { id: 1, title: 'Основное' },
      { id: 2, title: 'Архитектура' },
      { id: 3, title: 'Веса и источник' },
    ],
    groups: [
      { step: 1, names: ['name', 'developer', 'modality', 'hfId'] },
      {
        step: 2,
        title: 'Параметры и контекст',
        names: ['paramsMrd', 'activeParamsMrd', 'maxContextTokens'],
      },
      {
        step: 2,
        title: 'Слои и головы',
        names: ['layersCount', 'headSize', 'attentionHeads', 'kvHeads'],
      },
      { step: 3, names: ['precisions', 'source', 'sourceDate'] },
    ],
  },
  // Сборка – сервер целиком; карты отдельным шагом: их может не быть, тогда подберёт расчёт
  platform: {
    title: 'Новая сборка',
    navigationLabel: 'Этапы добавления сборки',
    steps: [
      { id: 1, title: 'Сервер' },
      { id: 2, title: 'Начинка' },
      { id: 3, title: 'GPU' },
      { id: 4, title: 'Цена' },
    ],
    groups: [
      { step: 1, title: 'Основное', names: ['name', 'manufacturer', 'customer'] },
      { step: 1, title: 'Шасси', names: ['gpuSlots', 'gpuFormFactor', 'heightU'] },
      { step: 2, title: 'Процессоры', names: ['cpuModel', 'cpuCount', 'cpuTdpW'] },
      { step: 2, title: 'Память и диски', names: ['ramGb', 'storage', 'storageTb'] },
      { step: 2, title: 'Сеть и связь карт', names: ['network', 'nvlink', 'interconnect'] },
      { step: 3, title: 'Карты в сборке', names: ['gpuId', 'gpuCount', 'serverCount'] },
      { step: 4, title: 'Питание и цена', names: ['otherPowerW', 'priceWithoutGpuRub'] },
      { step: 4, title: 'Источник', names: ['source', 'sourceDate', 'comment'] },
    ],
  },
  gpu: {
    title: 'Добавить GPU',
    navigationLabel: 'Этапы добавления GPU',
    steps: [
      { id: 1, title: 'Характеристики' },
      { id: 2, title: 'Производительность' },
      { id: 3, title: 'Цена и источники' },
    ],
    groups: [
      { step: 1, names: ['name', 'formFactor', 'vramGb', 'memoryBandwidthTbS', 'powerW'] },
      {
        step: 2,
        names: ['supportedPrecisions', 'tflopsFp16', 'tflopsFp8', 'topsInt8', 'tflopsFp4'],
      },
      { step: 3, title: 'Источник характеристик', names: ['source', 'sourceDate'] },
      { step: 3, title: 'Цена', names: ['priceSource', 'priceDate', 'priceRub'] },
    ],
  },
  config: {
    title: 'Новая конфигурация LLM',
    navigationLabel: 'Этапы добавления конфигурации LLM',
    steps: [
      { id: 1, title: 'Оборудование' },
      { id: 2, title: 'Модель и нагрузка' },
      { id: 3, title: 'Источник и тест' },
    ],
    groups: [
      {
        step: 1,
        names: ['name', 'platformId', 'gpuName', 'cardsPerServer', 'servers', 'rackLimitKw'],
      },
      {
        step: 2,
        names: [
          'modelId',
          'loadType',
          'tp',
          'weightsPrecision',
          'kvPrecision',
          'quantizationMethod',
        ],
      },
      { step: 3, names: ['source', 'sourceDate'] },
      { step: 3, names: ['testId'] },
    ],
  },
};

function groupCatalogFields(
  fields: Record<string, CatalogFieldDefinition>,
  definitions: CatalogFieldGroup[]
) {
  const used = new Set<string>();
  const groups = definitions.map(({ step, title, names }) => ({
    step,
    title,
    entries: names
      .filter((name) => fields[name] && !used.has(name) && used.add(name))
      .map((name) => [name, fields[name]] as [string, CatalogFieldDefinition]),
  }));
  // Поле, которого нет в разделах (новое), не теряем – в последний раздел
  const rest = Object.entries(fields).filter(([name]) => !used.has(name));
  groups[groups.length - 1].entries.push(...rest);
  return groups.filter(({ entries }) => entries.length > 0);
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
  alignControls,
}: {
  name: string;
  field: CatalogFieldDefinition;
  mark: RequiredMark;
  storedValue?: FormValues[string];
  control: Control<FormValues>;
  register: UseFormRegister<FormValues>;
  error?: FormError;
  lookup?: CatalogLookupData;
  alignControls?: boolean;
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

  const fieldContent = (
    <>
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
    </>
  );

  return (
    <Field
      data-invalid={!!error}
      className={cn(
        alignControls && 'sm:row-span-2 sm:grid sm:grid-rows-subgrid sm:items-start sm:gap-y-2',
        field.type === 'textarea' && alignControls && 'sm:col-span-full',
        ((field.type === 'textarea' && !alignControls) || field.variants || field.gpuFormats) &&
          'sm:col-span-2'
      )}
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
      {alignControls ? (
        <div className="grid content-start gap-2">{fieldContent}</div>
      ) : (
        fieldContent
      )}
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
  /** Свои заголовок и подпись кнопки – например, для варианта сборки на основе существующей. */
  title?: string;
  submitLabel?: string;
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
  title,
  submitLabel,
}: CatalogEntryDialogProps) {
  const wizard = !item && !preset ? CATALOG_WIZARDS[type] : null;
  const panelIdPrefix = type + '-step';
  const [step, setStep] = useState<CatalogStep>(1);
  const lastStep = (wizard?.steps.length ?? 1) as CatalogStep;
  // Детали из прайсов: по одной на вид, цена × количество складывается в цену сервера без GPU
  const [components, setComponents] = useState<Partial<Record<ComponentKind, PickedComponent>>>({});
  const [componentKind, setComponentKind] = useState<ComponentKind | null>(null);
  const previousStep = useRef(step);
  const activePanel = useRef<HTMLElement>(null);

  useEffect(() => {
    if (step !== previousStep.current) activePanel.current?.focus();
    previousStep.current = step;
  }, [step]);

  const {
    control,
    getFieldState,
    getValues,
    handleSubmit,
    register,
    resetField,
    setError,
    setFocus,
    setValue,
    trigger,
    formState,
  } = useForm<FormValues>({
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
    shouldFocusError: !wizard,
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
  // В каталоге добавляют только сборки с тестами: сервер заказчика с картами заводится
  // в «Платформах» (сборка появится сама), вариант из расчёта – кнопкой в результате
  const addingBuild = type === 'config' && !!wizard;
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
    if (addingBuild) resetField('testId', { defaultValue: '' });
  }, [addingBuild, modelId, resetField]);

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
        ([, field]) => item || field.required || field.showOnCreate || field.hidden
      )
    ),
    ...(type === 'platform' && {
      gpuId: number('GPU в сервере', {
        showOnCreate: true,
        options: Object.fromEntries(
          gpus.filter(({ id }) => id != null).map(({ id, name }) => [String(id), name])
        ),
        hint: 'Если в сервере уже стоят карты. Тогда сборка появится и в «Конфигурациях LLM», а в «Что потянет сборка» видно, какие модели пойдут на ней. Пусто – карты подберёт расчёт.',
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
    ...(addingBuild && {
      gpuName: text('GPU', { required: true, picker: 'gpu' }),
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
  const groupDefinitions =
    wizard?.groups ?? (type === 'platform' ? CATALOG_WIZARDS.platform.groups : null);
  const groups = groupDefinitions ? groupCatalogFields(fields, groupDefinitions) : [];

  function revealWizardError(fieldNames: string[]) {
    const group = groups.find(({ entries }) => entries.some(([name]) => fieldNames.includes(name)));
    if (!group) return;
    if (group.step !== step) {
      setStep(group.step);
    } else {
      const first = group.entries.find(([name]) => fieldNames.includes(name));
      if (first) setFocus(first[0]);
    }
  }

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
    // Новая сборка собирается из деталей с нуля – цену считаем сами. У существующей (вариант
    // сервера заказчика) деталь – лишь часть цены: не затираем её, сумму подставят кнопкой
    if (!item) set('priceWithoutGpuRub', Math.round(total * 100) / 100);
    setComponentKind(null);
  }

  async function goToStep(next: CatalogStep) {
    if (isSubmitting) return;
    if (next > step) {
      const names = groups
        .filter(({ step }) => step < next)
        .flatMap(({ entries }) => entries.map(([name]) => name));
      if (!(await trigger(names))) {
        revealWizardError(names.filter((name) => getFieldState(name).invalid));
        return;
      }
    }
    setStep(next);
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
      if (wizard) {
        revealWizardError(Object.keys(error.fieldErrors ?? {}));
      }
    }
  };

  const submit = handleSubmit(save, (invalid) => {
    if (wizard) revealWizardError(Object.keys(invalid));
  });

  function renderGroups(groups: ReturnType<typeof groupCatalogFields>) {
    return groups.map(({ title, entries }) => (
      <section key={entries[0][0]} className="grid gap-3">
        {title && (
          <div className="flex items-center justify-between gap-3 border-b border-border pb-1.5">
            <h3 className="text-sm font-semibold">{title}</h3>
            {type === 'platform' && SECTION_COMPONENTS[title] && (
              <div className="flex gap-1.5">
                {SECTION_COMPONENTS[title].map((kind) => (
                  <Button
                    key={kind}
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 gap-1.5 text-link"
                    onClick={() => setComponentKind(kind)}
                  >
                    <Icon icon="solar:tag-price-linear" className="size-4" aria-hidden />
                    {componentButton[kind]} из прайса
                  </Button>
                ))}
              </div>
            )}
          </div>
        )}
        <div
          className={cn(
            'grid grid-cols-1 gap-x-4 gap-y-3',
            type === 'platform'
              ? 'sm:grid-cols-2 md:grid-cols-3'
              : entries.length > 1 && 'sm:grid-cols-2'
          )}
        >
          {entries.map(([name, field]) => (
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
              alignControls
            />
          ))}
        </div>
        {title === 'Питание и цена' && componentLines.length > 0 && (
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
            {item && (
              <p className="mt-2 flex flex-wrap items-center justify-between gap-2 text-muted-foreground">
                Цена сервера выше не изменена: здесь только выбранные детали.
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    setValue(
                      'priceWithoutGpuRub',
                      String(Math.round(componentsTotal * 100) / 100),
                      { shouldDirty: true, shouldValidate: true }
                    )
                  }
                >
                  Подставить в цену
                </Button>
              </p>
            )}
          </div>
        )}
      </section>
    ));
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
            {title ??
              wizard?.title ??
              (preset ? 'Сохранить как пресет' : item ? 'Редактировать запись' : 'Добавить запись')}
          </DialogTitle>
        </DialogHeader>
        <form
          noValidate={!!wizard}
          onSubmit={(event) => {
            if (wizard && step < lastStep) {
              event.preventDefault();
              void goToStep((step + 1) as CatalogStep);
            } else {
              void submit(event);
            }
          }}
          className="space-y-4"
        >
          {wizard ? (
            <>
              <WizardStepIndicator
                label={wizard.navigationLabel}
                panelIdPrefix={panelIdPrefix}
                steps={wizard.steps}
                step={step}
                onStep={(next) => void goToStep(next)}
                busy={isSubmitting}
              />
              <Card className="overflow-visible rounded-2xl border border-border bg-background p-4 shadow-none ring-0 sm:p-7 [&_input]:h-10 [&_select]:h-10">
                {wizard.steps.map(({ id, title }) => (
                  <section
                    key={id}
                    id={`${panelIdPrefix}-${id}`}
                    aria-label={title}
                    hidden={id !== step}
                    ref={id === step ? activePanel : undefined}
                    tabIndex={-1}
                    className="outline-none"
                  >
                    <fieldset disabled={isSubmitting} className="grid gap-5">
                      {renderGroups(groups.filter(({ step }) => step === id))}
                      {id === lastStep &&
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
                    </fieldset>
                  </section>
                ))}
              </Card>
            </>
          ) : type === 'platform' ? (
            <fieldset disabled={isSubmitting} className="grid gap-5">
              {renderGroups(groups)}
            </fieldset>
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
          {errors.root && <FieldError>{errors.root.message}</FieldError>}
          {wizard ? (
            <div className="flex items-center justify-end gap-3">
              {step > 1 && (
                <Button
                  type="button"
                  variant="ghost"
                  className="mr-auto h-11 rounded-xl px-4"
                  disabled={isSubmitting}
                  onClick={() => void goToStep((step - 1) as CatalogStep)}
                >
                  <Icon icon="solar:alt-arrow-left-linear" aria-hidden="true" />
                  Назад
                </Button>
              )}
              <Button
                type="submit"
                className={
                  step < lastStep
                    ? 'h-11 rounded-xl bg-foreground px-7 font-semibold text-background hover:bg-foreground/90'
                    : 'h-11 rounded-xl px-8 font-bold'
                }
                disabled={isSubmitting}
              >
                {isSubmitting
                  ? 'Создаём…'
                  : step < lastStep
                    ? 'Далее'
                    : type === 'platform'
                      ? 'Создать сборку'
                      : 'Создать'}
              </Button>
            </div>
          ) : (
            <Button type="submit" className="w-full" disabled={isSubmitting}>
              {submitLabel ?? (item ? 'Сохранить изменения' : 'Создать')}
            </Button>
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
