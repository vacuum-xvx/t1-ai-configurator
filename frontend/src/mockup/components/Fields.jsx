// Поля формы макета на базе компонентов сайта (field, input, select) — без react-hook-form и API
import { useState } from 'react';
import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Hint } from './Hint';

function Label({ id, label, hint }) {
  if (!label) return null;
  return (
    <FieldLabel htmlFor={id} className="gap-1">
      {label}
      {hint && <Hint>{hint}</Hint>}
    </FieldLabel>
  );
}

// Числовое поле: без стрелок браузера (они налезали на единицу), ошибка «больше 0» под полем (Ф2.2)
export function NumberField({
  id,
  label,
  hint,
  defaultValue,
  suffix,
  disabled,
  onChange,
  className = '',
}) {
  const [bad, setBad] = useState(false);
  return (
    <Field className={className} data-invalid={bad || undefined}>
      <Label id={id} label={label} hint={hint} />
      <div className="relative">
        <Input
          id={id}
          type="number"
          defaultValue={defaultValue}
          disabled={disabled}
          aria-invalid={bad || undefined}
          onChange={(e) => {
            const v = Number(e.target.value);
            setBad(e.target.value === '' || v <= 0);
            onChange?.(v);
          }}
          className={`tabular [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none ${suffix ? 'pr-16' : ''}`}
        />
        {suffix && (
          <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground pointer-events-none">
            {suffix}
          </span>
        )}
      </div>
      {bad && <FieldError>Нужно число больше 0</FieldError>}
    </Field>
  );
}

// Выбор из списка. Вариант — строка или { value, disabled, note } (неактивный, с причиной).
// value — управляемый режим, иначе defaultValue
export function Choice({
  id,
  label,
  hint,
  options,
  defaultValue,
  value,
  onChange,
  className = '',
}) {
  const items = options.map((o) => (typeof o === 'string' ? { value: o } : o));
  const state = value !== undefined ? { value } : { defaultValue };
  return (
    <Field className={className}>
      <Label id={id} label={label} hint={hint} />
      <Select {...state} onValueChange={onChange}>
        <SelectTrigger id={id} className="w-full h-10">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {items.map((o) => (
            <SelectItem key={o.value} value={o.value} disabled={o.disabled}>
              {o.value}
              {o.note && <span className="text-xs text-muted-foreground ml-2">{o.note}</span>}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  );
}

// Переключатель из 2–3 вариантов, в стиле TabsList сайта
export function Segmented({ label, hint, options, value, onChange, className = '' }) {
  return (
    <div className={`flex flex-col gap-2 ${className}`}>
      {label && (
        <span className="text-sm font-medium inline-flex items-center gap-1">
          {label}
          {hint && <Hint>{hint}</Hint>}
        </span>
      )}
      <div
        className="grid grid-flow-col auto-cols-fr gap-1 bg-muted rounded-lg p-[3px]"
        role="radiogroup"
      >
        {options.map(([id, text]) => (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={value === id}
            onClick={() => onChange(id)}
            className={`rounded-md h-8 px-3 text-sm font-medium transition-colors ${value === id ? 'bg-background shadow-sm' : 'text-foreground/60 hover:text-foreground'}`}
          >
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}
