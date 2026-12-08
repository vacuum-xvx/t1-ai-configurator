import { useEffect, useState } from 'react';
import {
  Controller,
  useForm,
  type Control,
  type FieldError as FormError,
  type UseFormRegister,
} from 'react-hook-form';
import { api, getApiError } from '@/api';
import type { AiModel, BenchmarkTest, BenchmarkTestPayload, Gpu } from '@/api-types';
import GpuPicker from '@/components/catalog/GpuPicker';
import ModelPicker from '@/components/catalog/ModelPicker';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import {
  testDateInput,
  testFieldGroups,
  testFields,
  testSources,
  type TestFieldDefinition,
} from './testFields';

const controlClass = 'w-full min-w-0 rounded-lg border border-input bg-background px-2.5 py-2';
const sources = Object.entries(testSources).map(([id, { label }]) => ({ id, name: label }));
const precisions = ['FP16', 'BF16', 'FP8'].map((name) => ({ id: name, name }));

type TestForm = Record<string, string>;
type TestOption = { id: string | number; name: string };
type TestCatalogs = Record<NonNullable<TestFieldDefinition['options']>, TestOption[]>;

function parseNumber(value: string) {
  const normalized = value.trim().replace(',', '.');
  if (!/^(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(normalized)) return NaN;
  return Number(normalized);
}

function validate(field: TestFieldDefinition, value: string) {
  const text = value.trim();
  if (!text) return field.required ? 'Обязательное поле' : true;
  if (field.kind === 'integer' || field.kind === 'decimal') {
    const number = parseNumber(text);
    if (!Number.isFinite(number) || (field.allowZero ? number < 0 : number <= 0)) {
      return field.allowZero ? 'Введите число от 0' : 'Введите число больше 0';
    }
    if (
      field.kind === 'integer' &&
      (!Number.isInteger(number) || number > (field.options ? Number.MAX_SAFE_INTEGER : 2147483647))
    ) {
      return 'Введите целое число в допустимом диапазоне';
    }
  }
  if (field.kind === 'dateTime') {
    const timestamp = Date.parse(text);
    if (!Number.isFinite(timestamp) || timestamp > Date.now()) {
      return 'Укажите дату и время замера, которые уже наступили';
    }
  }
  if (field.kind === 'json') {
    try {
      JSON.parse(text);
    } catch {
      return 'Введите корректный JSON';
    }
  }
  return true;
}

function toPayload(fields: TestForm, test?: BenchmarkTest | null): BenchmarkTestPayload {
  return Object.fromEntries(
    Object.entries(testFields).map(([name, field]) => {
      const value = fields[name].trim();
      if (!value) return [name, null];
      if (field.kind === 'integer' || field.kind === 'decimal') return [name, parseNumber(value)];
      if (field.kind === 'json') return [name, JSON.parse(value) as unknown];
      if (field.kind === 'dateTime') {
        const timestamp = new Date(value);
        return [
          name,
          test?.measuredAt && timestamp.getTime() === Date.parse(test.measuredAt)
            ? test.measuredAt
            : timestamp.toISOString(),
        ];
      }
      return [name, value];
    })
  );
}

/** Модель или GPU: поиск по каталогу, а если нет – на Hugging Face или в gpu-specs с добавлением. */
function TestCatalogPicker({
  name,
  field,
  control,
  catalogs,
  onAdded,
  error,
}: {
  name: string;
  field: TestFieldDefinition;
  control: Control<TestForm>;
  catalogs: TestCatalogs;
  onAdded: (kind: 'models' | 'gpus', item: AiModel | Gpu) => void;
  error?: FormError;
}) {
  const id = 'test-' + name;
  const describedBy = error ? 'test-error-' + name : undefined;
  return (
    <Field data-invalid={!!error}>
      <FieldLabel htmlFor={id}>
        {field.label}
        {field.required && (
          <span aria-hidden="true" className="text-destructive">
            *
          </span>
        )}
      </FieldLabel>
      <Controller
        name={name}
        control={control}
        rules={{ validate: (value) => validate(field, value) }}
        render={({ field: selection }) => {
          const value = selection.value ? Number(selection.value) : null;
          const onChange = (itemId: number | null) =>
            selection.onChange(itemId == null ? '' : String(itemId));
          return field.options === 'gpus' ? (
            <GpuPicker
              id={id}
              gpus={catalogs.gpus as Gpu[]}
              value={value}
              onChange={onChange}
              onGpuAdded={(gpu) => onAdded('gpus', gpu)}
              invalid={!!error}
              describedBy={describedBy}
            />
          ) : (
            <ModelPicker
              id={id}
              models={catalogs.models as AiModel[]}
              value={value}
              onChange={onChange}
              onModelAdded={(model) => onAdded('models', model)}
              placeholder="Выберите модель"
              invalid={!!error}
              describedBy={describedBy}
            />
          );
        }}
      />
      {error && <FieldError id={describedBy}>{error.message}</FieldError>}
    </Field>
  );
}

function TestField({
  name,
  field,
  options,
  register,
  error,
}: {
  name: string;
  field: TestFieldDefinition;
  options?: TestOption[];
  register: UseFormRegister<TestForm>;
  error?: FormError;
}) {
  const props = {
    ...register(name, {
      validate: (value) => validate(field, value),
      maxLength: field.maxLength
        ? {
            value: field.maxLength,
            message: 'Не более ' + field.maxLength + ' символов',
          }
        : undefined,
    }),
    id: 'test-' + name,
    'aria-required': field.required || undefined,
    'aria-invalid': !!error,
    'aria-describedby': error ? 'test-error-' + name : undefined,
  };
  const multiline = field.kind === 'textarea' || field.kind === 'json';
  const inputMode =
    field.kind === 'integer' ? 'numeric' : field.kind === 'decimal' ? 'decimal' : undefined;

  return (
    <Field data-invalid={!!error} className={multiline ? 'sm:col-span-2' : undefined}>
      <FieldLabel htmlFor={props.id}>
        {field.label}
        {field.required && (
          <span aria-hidden="true" className="text-destructive">
            *
          </span>
        )}
      </FieldLabel>
      {options ? (
        <select {...props} className={controlClass}>
          <option value="">{field.required ? 'Выберите значение' : 'Не указана'}</option>
          {options.map(({ id, name }) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
      ) : multiline ? (
        <textarea {...props} className={controlClass} rows={3} maxLength={field.maxLength} />
      ) : (
        <Input
          {...props}
          type={field.kind === 'dateTime' ? 'datetime-local' : 'text'}
          step={field.kind === 'dateTime' ? 'any' : undefined}
          inputMode={inputMode}
          maxLength={field.maxLength}
        />
      )}
      {error && <FieldError id={'test-error-' + name}>{error.message}</FieldError>}
    </Field>
  );
}

export default function TestEntryDialog({
  test,
  onClose,
  onSaved,
}: {
  test?: BenchmarkTest | null;
  onClose: () => void;
  onSaved: (test: BenchmarkTest, wasEditing: boolean) => void;
}) {
  const [catalogs, setCatalogs] = useState<TestCatalogs | null>(null);
  const [catalogError, setCatalogError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [defaultValues] = useState(() => ({
    ...Object.fromEntries(
      Object.keys(testFields).map((name) => [
        name,
        String(test?.[name as keyof BenchmarkTest] ?? ''),
      ])
    ),
    measuredAt: testDateInput(test?.measuredAt ?? Date.now()),
    rawJson: test?.rawJson == null ? '' : JSON.stringify(test.rawJson, null, 2),
    numWarmups: String(test?.numWarmups ?? 0),
  }));
  const {
    control,
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<TestForm>({ defaultValues });

  useEffect(() => {
    let active = true;
    Promise.all([api.getModels(), api.getGpus(), api.getPlatforms()])
      .then(([models, gpus, platforms]) => {
        if (active) setCatalogs({ models, gpus, platforms, sources, precisions });
      })
      .catch((error) => {
        if (active) setCatalogError(error.message);
      });
    return () => {
      active = false;
    };
  }, [attempt]);

  const save = async (values: TestForm) => {
    try {
      const payload = toPayload(values, test);
      const saved = test
        ? await api.updateItem('tests', test.id, payload)
        : await api.createItem('tests', payload);
      onSaved(saved, !!test);
    } catch (cause) {
      const error = getApiError(cause);
      for (const [name, message] of Object.entries(error.fieldErrors ?? {})) {
        if (Object.hasOwn(testFields, name)) setError(name, { type: 'server', message });
      }
      setError('root', { message: error.message });
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !isSubmitting && onClose()}>
      <DialogContent
        className="max-h-[90vh] overflow-y-auto sm:max-w-3xl"
        aria-describedby={undefined}
        showCloseButton={!isSubmitting}
      >
        <DialogHeader>
          <DialogTitle>{test ? 'Редактировать тест №' + test.id : 'Добавить тест'}</DialogTitle>
        </DialogHeader>
        {catalogError ? (
          <div className="space-y-3">
            <p role="alert" className="text-destructive">
              {catalogError}
            </p>
            <Button
              variant="outline"
              onClick={() => {
                setCatalogError('');
                setAttempt(attempt + 1);
              }}
            >
              Повторить
            </Button>
          </div>
        ) : !catalogs ? (
          <p role="status" className="text-muted-foreground">
            Загружаем справочники…
          </p>
        ) : (
          <form noValidate onSubmit={handleSubmit(save)} className="space-y-5">
            {testFieldGroups.map(([title, fields]) => (
              <fieldset
                key={title}
                disabled={isSubmitting}
                className="grid gap-4 rounded-lg border border-border p-4 sm:grid-cols-2"
              >
                <legend className="px-1 font-semibold">{title}</legend>
                {Object.entries(fields).map(([name, field]) =>
                  field.options === 'models' || field.options === 'gpus' ? (
                    <TestCatalogPicker
                      key={name}
                      name={name}
                      field={field}
                      control={control}
                      catalogs={catalogs}
                      onAdded={(kind, added) =>
                        setCatalogs((prev) => prev && { ...prev, [kind]: [...prev[kind], added] })
                      }
                      error={errors[name]}
                    />
                  ) : (
                    <TestField
                      key={name}
                      name={name}
                      field={field}
                      register={register}
                      options={field.options ? catalogs[field.options] : undefined}
                      error={errors[name]}
                    />
                  )
                )}
              </fieldset>
            ))}
            {errors.root && <FieldError>{errors.root.message}</FieldError>}
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? 'Сохраняем…' : test ? 'Сохранить изменения' : 'Создать тест'}
            </Button>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
