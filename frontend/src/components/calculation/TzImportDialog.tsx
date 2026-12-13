// «Перенести из ТЗ»: поля в тех же словах и единицах, что в техзадании заказчика
// (пользователи, токены в секунду, TTFT в секундах, контекст и промпт). Пересчитываем
// их в поля мастера, чтобы инженер не переводил «20 ток/с» в «50 мс TPOT» в уме.
import { useState } from 'react';
import { FileText } from 'lucide-react';
import type { AiModel } from '@/api-types';
import type { CalculationForm } from '@/calculation-form';
import { initialTz, PRECISIONS, tzToForm, type TzValues } from './tzForm';
import ModelPicker from '@/components/catalog/ModelPicker';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';

export default function TzImportDialog({
  models,
  onModelAdded,
  onApply,
}: {
  models: AiModel[];
  onModelAdded?: (model: AiModel) => void;
  onApply: (form: Partial<CalculationForm>) => void;
}) {
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState(initialTz);
  const [errors, setErrors] = useState<Partial<Record<keyof TzValues, string>>>({});
  const set = <K extends keyof TzValues>(name: K, value: TzValues[K]) =>
    setValues((prev) => ({ ...prev, [name]: value }));

  const preview = tzToForm(values).form;

  function number(
    name: 'users' | 'tokensPerSecond' | 'ttftSeconds' | 'context' | 'prompt',
    label: string,
    unit: string
  ) {
    return (
      <Field data-invalid={!!errors[name]}>
        <FieldLabel htmlFor={'tz-' + name}>{label}</FieldLabel>
        <div className="relative">
          <Input
            id={'tz-' + name}
            inputMode="decimal"
            className="pr-16"
            value={values[name]}
            aria-invalid={!!errors[name]}
            onChange={(event) => set(name, event.target.value)}
          />
          <span className="absolute top-1/2 right-3 -translate-y-1/2 text-xs text-muted-foreground">
            {unit}
          </span>
        </div>
        {errors[name] && <FieldError>{errors[name]}</FieldError>}
      </Field>
    );
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) setErrors({});
      }}
    >
      <DialogTrigger asChild>
        <Button type="button" variant="outline" size="sm" data-tour="tz">
          <FileText aria-hidden /> Перенести из ТЗ
        </Button>
      </DialogTrigger>
      <DialogContent
        className="max-h-[95vh] overflow-y-auto sm:max-w-3xl"
        onOpenAutoFocus={(event) => event.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>Перенести из ТЗ заказчика</DialogTitle>
          <DialogDescription>
            Поля – как в типовом ТЗ. Переведём их в параметры расчёта: токены в секунду – в TPOT,
            пользователей и длину ответа – в RPS.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-5">
          <section className="grid gap-3">
            <h3 className="border-b pb-1 text-sm font-semibold">Модель и точность</h3>
            <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_160px]">
              <Field>
                <FieldLabel htmlFor="tz-model">Модель</FieldLabel>
                <ModelPicker
                  id="tz-model"
                  models={models}
                  value={values.model}
                  onChange={(id) => set('model', id)}
                  onModelAdded={onModelAdded}
                  placeholder="Как в ТЗ, например GLM"
                />
              </Field>
              <Field data-invalid={!!errors.precision}>
                <FieldLabel htmlFor="tz-precision">Точность весов</FieldLabel>
                <select
                  id="tz-precision"
                  value={values.precision}
                  onChange={(event) => set('precision', event.target.value)}
                  className="h-9 rounded-md border bg-background px-3 text-sm"
                >
                  {PRECISIONS.map((value) => (
                    <option key={value} value={value}>
                      {value || 'Не указана'}
                    </option>
                  ))}
                </select>
                {errors.precision && <FieldError>{errors.precision}</FieldError>}
              </Field>
            </div>
            <label className="flex items-center gap-2 text-sm">
              <Checkbox
                checked={values.noLowBit}
                onCheckedChange={(checked) => set('noLowBit', checked === true)}
              />
              Квантизация ниже 8 бит не допускается
            </label>
          </section>
          <section className="grid gap-3">
            <h3 className="border-b pb-1 text-sm font-semibold">Нагрузка</h3>
            <div className="grid gap-3 sm:grid-cols-3">
              {number('users', 'Одновременных пользователей', 'чел.')}
              {number('tokensPerSecond', 'Скорость на пользователя', 'ток/с')}
              {number('ttftSeconds', 'Время до первого токена', 'с')}
              {number('context', 'Контекст диалога', 'ток.')}
              {number('prompt', 'Типичный промпт (верхняя граница)', 'ток.')}
              <label className="flex items-center gap-2 self-end pb-2 text-sm">
                <Checkbox
                  checked={values.reasoning}
                  onCheckedChange={(checked) => set('reasoning', checked === true)}
                />
                Нужен режим рассуждения
              </label>
            </div>
          </section>
          {preview && (
            <p className="rounded-lg bg-muted/60 px-3 py-2 text-sm text-muted-foreground">
              В расчёт уйдёт: {preview.sessions} сессий, {preview.rps} запр/с, TTFT{' '}
              {preview.ttft_ms} мс, TPOT {preview.tpot_ms} мс, запрос {preview.request} и ответ{' '}
              {preview.response} токенов
              {values.reasoning ? ' (ответ с рассуждением длиннее)' : ''}.
            </p>
          )}
          <Button
            type="button"
            onClick={() => {
              const result = tzToForm(values);
              setErrors(result.errors);
              if (!result.form) return;
              onApply(result.form);
              setOpen(false);
            }}
          >
            Заполнить расчёт
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
