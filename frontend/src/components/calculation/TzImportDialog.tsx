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

  const chips: [string, string][] = preview
    ? [
        ['Сессий', String(preview.sessions)],
        ['Запросов в секунду', String(preview.rps).replace('.', ',')],
        ['TTFT', preview.ttft_ms + ' мс'],
        ['TPOT', preview.tpot_ms + ' мс'],
        ['Запрос / ответ', preview.request + ' / ' + preview.response + ' ток.'],
      ]
    : [];

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) setErrors({});
      }}
    >
      <DialogTrigger asChild>
        <Button type="button" variant="outline" data-tour="tz">
          <FileText aria-hidden /> Заполнить по ТЗ
        </Button>
      </DialogTrigger>
      <DialogContent size="md" onOpenAutoFocus={(event) => event.preventDefault()}>
        <DialogHeader>
          <DialogTitle>Требования из ТЗ</DialogTitle>
          <DialogDescription>
            Перепишите цифры из ТЗ как есть – в параметры расчёта переведём сами.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-6">
          <section className="grid gap-4 rounded-2xl bg-muted/40 p-5">
            <Field>
              <FieldLabel htmlFor="tz-model">Модель</FieldLabel>
              <ModelPicker
                id="tz-model"
                models={models}
                value={values.model}
                onChange={(id) => set('model', id)}
                onModelAdded={onModelAdded}
                placeholder="Например, GLM"
              />
            </Field>
            <div className="grid gap-2">
              <span className="text-sm font-medium">Точность весов</span>
              <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Точность весов">
                {PRECISIONS.map((value) => (
                  <button
                    key={value || 'any'}
                    type="button"
                    role="radio"
                    aria-checked={values.precision === value}
                    onClick={() => set('precision', value)}
                    className="h-8 rounded-lg border bg-background px-3 text-sm transition-colors outline-none hover:border-primary/50 focus-visible:ring-2 focus-visible:ring-ring aria-checked:border-primary aria-checked:bg-primary aria-checked:text-primary-foreground"
                  >
                    {value || 'Любая'}
                  </button>
                ))}
              </div>
              {errors.precision && <FieldError>{errors.precision}</FieldError>}
              <label className="mt-1 flex items-center gap-2 text-sm">
                <Checkbox
                  checked={values.noLowBit}
                  onCheckedChange={(checked) => set('noLowBit', checked === true)}
                />
                Ниже 8 бит нельзя
              </label>
            </div>
          </section>
          <section className="grid gap-4 sm:grid-cols-3">
            {number('users', 'Пользователей', 'чел.')}
            {number('tokensPerSecond', 'Скорость на каждого', 'ток/с')}
            {number('ttftSeconds', 'Первый токен за', 'с')}
            {number('context', 'Контекст', 'ток.')}
            {number('prompt', 'Промпт до', 'ток.')}
            <label className="flex items-center gap-2 self-end pb-2.5 text-sm">
              <Checkbox
                checked={values.reasoning}
                onCheckedChange={(checked) => set('reasoning', checked === true)}
              />
              Рассуждение
            </label>
          </section>
          {chips.length > 0 && (
            <div className="grid gap-2">
              <span className="text-sm font-medium text-muted-foreground">В расчёт уйдёт</span>
              <div className="flex flex-wrap gap-2">
                {chips.map(([label, value]) => (
                  <span key={label} className="rounded-lg bg-primary/10 px-3 py-1.5 text-sm">
                    <span className="text-muted-foreground">{label}</span>{' '}
                    <span className="font-semibold tabular-nums">{value}</span>
                  </span>
                ))}
              </div>
            </div>
          )}
          <div className="flex justify-end gap-2 border-t pt-5">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Отмена
            </Button>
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
        </div>
      </DialogContent>
    </Dialog>
  );
}
