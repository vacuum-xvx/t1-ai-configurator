import { useState } from 'react';
import { Icon } from '@iconify/react';
import { Check, ChevronDown } from 'lucide-react';
import { DropdownMenu } from 'radix-ui';
import {
  Controller,
  useForm,
  type Control,
  type FieldError as FormError,
  type RegisterOptions,
  type UseFormRegister,
} from 'react-hook-form';
import { getApiError } from '@/api';
import type { CatalogPayload, CatalogRow, CatalogType, ServerPlatform } from '@/api-types';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

type FormValues = Record<string, string | number | boolean | number[] | null>;

interface CatalogFieldDefinition {
  label: string;
  hint?: string;
  type?: 'number' | 'date' | 'textarea';
  required?: boolean;
  step?: string;
  min?: number;
  max?: number;
  maxLength?: number;
  options?: Record<string, string>;
  formats?: string[];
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

const cacheFormats = ['FP16', 'BF16', 'FP8', 'INT8', 'FP4'];
const weightFormats = [...cacheFormats, 'NVFP4', 'INT4'];
const gpuFormats = ['FP32', ...cacheFormats, 'NVFP4', 'INT4'];

function formatOptions(formats: string[], saved?: string | null) {
  const available = saved ? [...new Set([...formats, saved])] : formats;
  return Object.fromEntries(available.map((format) => [format, format]));
}

const fieldsByType: Record<CatalogType, Record<string, CatalogFieldDefinition>> = {
  model: {
    developer: text('Разработчик', { required: true, maxLength: 255 }),
    paramsMrd: number('Параметры (млрд)', { required: true, step: 'any' }),
    activeParamsMrd: number('Активные параметры (MoE), млрд', {
      hint: 'Число параметров, используемых для обработки одного токена. Полное число параметров указано в поле «Параметры (млрд)».',
      step: 'any',
      validate: (value, { paramsMrd }) =>
        Number(value) <= Number(paramsMrd) ||
        'Активных параметров не может быть больше общего числа',
    }),
    maxContextTokens: number('Контекст (токенов)', { required: true }),
    modality: text('Модальность', { required: true, maxLength: 100 }),
    precisions: text('Точность весов', { required: true, maxLength: 100, formats: weightFormats }),
    quantizationMethod: text('Метод квантования', {
      options: { NONE: 'Без квантования', AWQ: 'AWQ', GPTQ: 'GPTQ' },
    }),
    kvPrecision: text('Точность KV-кэша', { options: formatOptions(cacheFormats) }),
    layersCount: number('Слои'),
    attentionHeads: number('Головы'),
    kvHeads: number('KV-головы'),
    headSize: number('Размер головы'),
    hfId: text('ID на Hugging Face', { maxLength: 255 }),
    source,
    sourceDate,
  },
  gpu: {
    vramGb: number('Память (ГБ)', { required: true }),
    memoryBandwidthTbS: number('Пропускная способность (ТБ/с)', { step: 'any' }),
    tflopsFp16: number('F FP16 (TFLOPS)', { step: 'any' }),
    tflopsFp8: number('F FP8 (TFLOPS)', { step: 'any' }),
    tflopsFp4: number('F FP4 (TFLOPS)', { step: 'any' }),
    powerW: number('Мощность (Вт)'),
    formFactor: text('Форм-фактор', { required: true, maxLength: 50 }),
    supportedPrecisions: text('Поддерживаемые форматы', {
      required: true,
      maxLength: 100,
      formats: gpuFormats,
    }),
    source,
    sourceDate,
    priceRub: number('Цена (₽)', { step: '0.01' }),
    priceSource: text('Источник цены', { required: true }),
    priceDate: text('Дата сверки цены', { type: 'date', required: true }),
  },
  config: {
    gpuName: text('GPU'),
    cardsPerServer: number('Карт', { required: true }),
    servers: number('Серверов', { required: true }),
    loadType: text('Тип нагрузки'),
    rackLimitKw: number('Лимит стойки (кВт)', { step: 'any' }),
    source,
    sourceDate,
  },
  platform: {
    manufacturer: text('Производитель', { required: true, maxLength: 255 }),
    gpuSlots: number('Слоты GPU', { required: true, max: 8 }),
    gpuFormFactor: text('Форм-фактор GPU', {
      required: true,
      options: { SXM: 'SXM', PCIe: 'PCIe', OAM: 'OAM' },
    }),
    nvlink: text('NVLink', { required: true, options: { true: 'Да', false: 'Нет' } }),
    cpuCount: number('Количество CPU', { required: true, max: 2 }),
    cpuTdpW: number('TDP одного CPU (Вт)', { required: true }),
    otherPowerW: number('Прочее энергопотребление (Вт)', { required: true }),
    priceWithoutGpuRub: number('Цена без GPU (₽)', { required: true, step: '0.01' }),
    source: text('Источник (ссылка)', { required: true }),
    sourceDate,
    comment: text('Комментарий', { type: 'textarea' }),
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
        className="flex h-9 w-full items-center justify-between gap-2 rounded-lg border border-input px-2.5 text-left text-sm focus-visible:outline-ring"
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

function CatalogField({
  name,
  field,
  storedValue,
  control,
  register,
  error,
}: {
  name: string;
  field: CatalogFieldDefinition;
  storedValue?: FormValues[string];
  control: Control<FormValues>;
  register: UseFormRegister<FormValues>;
  error?: FormError;
}) {
  const inputProps = {
    ...(!field.formats && register(name, fieldRules(field))),
    id: 'catalog-' + name,
    'aria-invalid': error ? true : undefined,
    'aria-describedby': error ? 'catalog-' + name + '-error' : undefined,
  };
  const controlClass = 'w-full rounded-lg border border-input bg-transparent px-2.5 py-1.5';
  const label = <FieldLabel htmlFor={inputProps.id}>{field.label}</FieldLabel>;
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
    <Field data-invalid={!!error} className={field.type === 'textarea' ? 'sm:col-span-2' : ''}>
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
      {formats ? (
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
  onSave: (type: CatalogType, payload: CatalogPayload) => Promise<void>;
  onClose: () => void;
} & (
  | {
      types: Record<CatalogType, { singular: string }>;
      initialType: CatalogType;
      item?: CatalogRow | null;
      preset?: never;
    }
  | { preset: CatalogPayload; types?: never; initialType?: never; item?: never }
);

export default function CatalogEntryDialog({
  types,
  initialType,
  platforms,
  item,
  preset,
  onSave,
  onClose,
}: CatalogEntryDialogProps) {
  const [type, setType] = useState<CatalogType>(item?.type ?? initialType ?? 'config');
  const fields = {
    name: text('Название', { required: true, maxLength: 255 }),
    ...fieldsByType[type],
    ...(type === 'config' && {
      platformId: number('Серверная платформа', {
        required: true,
        options: Object.fromEntries(platforms.map(({ id, name }) => [String(id), name])),
      }),
    }),
    ...(type === 'config' &&
      !preset && {
        weightsPrecision: text('Точность весов', {
          options: formatOptions(weightFormats, item?.weightsPrecision),
        }),
        kvPrecision: text('Точность KV-кэша', {
          options: formatOptions(cacheFormats, item?.kvPrecision),
        }),
      }),
    ...(preset && {
      gpuName: text('GPU', { required: true, maxLength: 255 }),
      cardsPerServer: number('Карт на сервере', { required: true }),
      loadType: text('Тип нагрузки', { required: true, maxLength: 100 }),
      rackLimitKw: number('Лимит стойки (кВт)', { required: true, step: 'any', min: 8, max: 20 }),
    }),
  };
  const { control, handleSubmit, register, setError, formState } = useForm<FormValues>({
    defaultValues: item
      ? { ...item, nvlink: 'nvlink' in item && item.nvlink != null ? String(item.nvlink) : '' }
      : { sourceDate: new Date().toLocaleDateString('sv-SE'), ...preset },
    mode: 'onTouched',
    shouldUnregister: true,
  });
  const { errors, isSubmitting } = formState;

  const save = async (values: FormValues) => {
    const payload: CatalogPayload = Object.fromEntries(
      Object.entries(fields).map(([name, field]) => {
        const value = String(values[name] ?? '').trim();
        if (name === 'nvlink') return [name, value === 'true'];
        return [name, field.type === 'number' && value ? Number(value) : value || null];
      })
    );

    if (preset) {
      payload.configurationType = 'PRESET';
    } else if (item?.type === 'config') {
      payload.configurationType = item.configurationType ?? null;
      payload.modelId = item.modelId ?? null;
      payload.tp = item.tp ?? null;
      payload.testIds = item.testIds ?? null;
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

  return (
    <Dialog open onOpenChange={(open) => !open && !isSubmitting && onClose()}>
      <DialogContent
        className="max-h-[95vh] overflow-y-auto sm:max-w-2xl"
        aria-describedby={undefined}
        showCloseButton={!isSubmitting}
      >
        <DialogHeader>
          <DialogTitle>
            {preset ? 'Сохранить как пресет' : item ? 'Редактировать запись' : 'Добавить запись'}
          </DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit(save)} className="space-y-4">
          <fieldset disabled={isSubmitting} className="grid gap-4 sm:grid-cols-2">
            {!item && types && (
              <Field className="sm:col-span-2">
                <FieldLabel htmlFor="catalog-entry-type">Тип записи</FieldLabel>
                <select
                  id="catalog-entry-type"
                  value={type}
                  onChange={(event) => setType(event.target.value as CatalogType)}
                  className="w-full rounded-lg border border-input bg-transparent px-2.5 py-1.5"
                >
                  {Object.entries(types).map(([value, { singular }]) => (
                    <option key={value} value={value}>
                      {singular}
                    </option>
                  ))}
                </select>
              </Field>
            )}

            {Object.entries(fields).map(([name, field]) => (
              <CatalogField
                key={name}
                name={name}
                field={field}
                storedValue={item?.[name as keyof CatalogRow]}
                control={control}
                register={register}
                error={errors[name]}
              />
            ))}
          </fieldset>
          {errors.root && <FieldError>{errors.root.message}</FieldError>}
          <Button type="submit" className="w-full" disabled={isSubmitting}>
            {item ? 'Сохранить изменения' : 'Создать'}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
