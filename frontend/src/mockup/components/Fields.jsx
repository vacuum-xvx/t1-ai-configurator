// Поля формы макета на базе компонентов сайта (field, input, select) — без react-hook-form и API
import { Field, FieldLabel } from '@/components/ui/field';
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
  return (
    <FieldLabel htmlFor={id} className="gap-1">
      {label}
      {hint && <Hint>{hint}</Hint>}
    </FieldLabel>
  );
}

export function NumberField({ id, label, hint, defaultValue, suffix, disabled, className = '' }) {
  return (
    <Field className={className}>
      <Label id={id} label={label} hint={hint} />
      <div className="relative">
        <Input
          id={id}
          type="number"
          defaultValue={defaultValue}
          disabled={disabled}
          className="tabular pr-12"
        />
        {suffix && (
          <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground pointer-events-none">
            {suffix}
          </span>
        )}
      </div>
    </Field>
  );
}

export function Choice({ id, label, hint, options, defaultValue, className = '' }) {
  return (
    <Field className={className}>
      <Label id={id} label={label} hint={hint} />
      <Select defaultValue={defaultValue}>
        <SelectTrigger id={id} className="w-full h-10">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((o) => (
            <SelectItem key={o} value={o}>
              {o}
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
