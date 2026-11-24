import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';

function text(label, options = {}) {
  return { label, ...options };
}

function number(label, options = {}) {
  return { label, type: 'number', ...options };
}

const source = text('Источник', { required: true });
const sourceDate = text('Дата сверки', { type: 'date', required: true });

const fieldsByType = {
  model: {
    developer: text('Разработчик', { required: true, maxLength: 255 }),
    paramsMrd: number('Параметры (млрд)', { required: true, step: 'any' }),
    activeParamsMrd: number('N_акт (млрд)', {
      step: 'any',
      validate: (value, { paramsMrd }) =>
        Number(value) <= Number(paramsMrd) ||
        'Активных параметров не может быть больше общего числа',
    }),
    maxContextTokens: number('Контекст (токенов)', { required: true }),
    modality: text('Модальность', { required: true, maxLength: 100 }),
    precisions: text('Точность', { required: true, maxLength: 100 }),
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
    memoryBandwidthGbS: number('Пропускная способность (ГБ/с)', { step: 'any' }),
    tflopsFp16: number('F FP16 (TFLOPS)', { step: 'any' }),
    tflopsFp8: number('F FP8 (TFLOPS)', { step: 'any' }),
    tflopsFp4: number('F FP4 (TFLOPS)', { step: 'any' }),
    powerW: number('Мощность (Вт)'),
    formFactor: text('Форм-фактор', { required: true, maxLength: 50 }),
    supportedPrecisions: text('Точности', { required: true, maxLength: 100 }),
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

function fieldRules(field) {
  return {
    required: field.required && 'Обязательное поле',
    maxLength: field.maxLength && {
      value: field.maxLength,
      message: 'Не более ' + field.maxLength + ' символов',
    },
    validate: (value, values) => {
      if (value === '' || value == null) return true;

      if (field.type === 'number') {
        const numeric = Number(value);
        if (!Number.isFinite(numeric) || numeric <= 0) return 'Введите число больше 0';
        if (!field.step && !Number.isInteger(numeric)) return 'Введите целое число';
        if (field.max && numeric > field.max) return 'Введите число от 1 до ' + field.max;
      }

      if (field.required && !String(value).trim()) return 'Обязательное поле';
      return field.validate?.(value, values) ?? true;
    },
  };
}

function CatalogField({ name, field, register, error }) {
  const inputProps = {
    ...register(name, fieldRules(field)),
    id: 'catalog-' + name,
    'aria-invalid': error ? true : undefined,
    'aria-describedby': error ? 'catalog-' + name + '-error' : undefined,
  };
  const controlClass = 'w-full rounded-lg border border-input bg-transparent px-2.5 py-1.5';

  return (
    <Field data-invalid={!!error} className={field.type === 'textarea' ? 'sm:col-span-2' : ''}>
      <FieldLabel htmlFor={inputProps.id}>{field.label}</FieldLabel>
      {field.options ? (
        <select {...inputProps} className={controlClass}>
          <option value="">Выберите значение</option>
          {Object.entries(field.options).map(([value, label]) => (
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

export default function CatalogEntryDialog({ types, initialType, item, onSave, onClose }) {
  const [type, setType] = useState(item?.type ?? initialType);
  const fields = {
    name: text('Название', { required: true, maxLength: 255 }),
    ...fieldsByType[type],
  };
  const { handleSubmit, register, setError, formState } = useForm({
    defaultValues: item
      ? { ...item, nvlink: item.nvlink == null ? '' : String(item.nvlink) }
      : { sourceDate: new Date().toLocaleDateString('sv-SE') },
    mode: 'onTouched',
    shouldUnregister: true,
  });
  const { errors, isSubmitting } = formState;

  const save = async (values) => {
    const payload = Object.fromEntries(
      Object.entries(fields).map(([name, field]) => {
        const value = String(values[name] ?? '').trim();
        if (name === 'nvlink') return [name, value === 'true'];
        if (name === 'memoryBandwidthGbS') {
          return ['memoryBandwidthTbS', value ? Number(value) / 1_000 : null];
        }
        return [name, field.type === 'number' && value ? Number(value) : value || null];
      })
    );

    try {
      await onSave(type, payload);
    } catch (error) {
      for (const [name, message] of Object.entries(error.fieldErrors ?? {})) {
        const fieldName = name === 'memoryBandwidthTbS' ? 'memoryBandwidthGbS' : name;
        if (Object.hasOwn(fields, fieldName)) setError(fieldName, { type: 'server', message });
      }
      setError('root', { message: error.message });
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !isSubmitting && onClose()}>
      <DialogContent
        className="max-h-[90vh] overflow-y-auto sm:max-w-2xl"
        aria-describedby={undefined}
        showCloseButton={!isSubmitting}
      >
        <DialogHeader>
          <DialogTitle>{item ? 'Редактировать запись' : 'Добавить запись'}</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit(save)} className="space-y-4">
          <fieldset disabled={isSubmitting} className="grid gap-4 sm:grid-cols-2">
            {!item && (
              <Field className="sm:col-span-2">
                <FieldLabel htmlFor="catalog-entry-type">Тип записи</FieldLabel>
                <select
                  id="catalog-entry-type"
                  value={type}
                  onChange={(event) => setType(event.target.value)}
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
