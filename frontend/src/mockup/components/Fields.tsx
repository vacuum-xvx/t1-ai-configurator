// Поля формы макета на базе компонентов сайта (field, input, select) — без react-hook-form и API
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Icon } from '@iconify/react';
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

interface FieldLabelProps {
  id: string;
  label?: ReactNode;
  hint?: ReactNode;
}

type ChoiceItem = { value: string; disabled?: boolean; note?: string };
interface ChoiceValue {
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
}

function Label({ id, label, hint }: FieldLabelProps) {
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
}: FieldLabelProps & {
  defaultValue?: string | number;
  suffix?: ReactNode;
  disabled?: boolean;
  onChange?: (value: number) => void;
  className?: string;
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

// Список с полем поиска — для справочников, которые растут (модели, GPU, платформы).
// Стрелки — по вариантам, Enter — выбрать, Esc — закрыть (диалог при этом не закрывается)
function SearchSelect({
  id,
  items,
  value,
  defaultValue,
  onChange,
}: ChoiceValue & { id: string; items: ChoiceItem[] }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [own, setOwn] = useState(defaultValue);
  const [active, setActive] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const current = items.find((o) => o.value === (value ?? own));
  const shown = items.filter((o) => o.value.toLowerCase().includes(query.trim().toLowerCase()));

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (e.target instanceof Node && !box.current?.contains(e.target)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  const pick = (o?: ChoiceItem) => {
    if (!o || o.disabled) return;
    setOwn(o.value);
    onChange?.(o.value);
    setOpen(false);
    setQuery('');
  };
  const move = (step: number) => {
    for (let i = 1; i <= shown.length; i++) {
      const next = (active + step * i + shown.length) % shown.length;
      if (!shown[next].disabled) return setActive(next);
    }
  };
  const keys = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') move(1);
    else if (e.key === 'ArrowUp') move(-1);
    else if (e.key === 'Enter') pick(shown[active]);
    else if (e.key === 'Escape') setOpen(false);
    else return;
    e.preventDefault();
    e.stopPropagation();
  };

  return (
    <div ref={box} className="relative">
      <button
        id={id}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => {
          setOpen(!open);
          setActive(current ? Math.max(0, shown.indexOf(current)) : 0);
        }}
        className="flex h-10 w-full items-center justify-between gap-2 rounded-lg border border-input bg-transparent px-3 text-sm text-left outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <span className="truncate">
          {current?.value}
          {current?.note && (
            <span className="text-xs text-muted-foreground ml-2">{current.note}</span>
          )}
        </span>
        <Icon icon="solar:alt-arrow-down-linear" className="text-muted-foreground shrink-0" />
      </button>
      {open && (
        <div className="absolute z-50 mt-1 w-full min-w-56 rounded-lg border border-border bg-popover p-1 shadow-md">
          <div className="relative mb-1">
            <Icon
              icon="solar:magnifer-linear"
              className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              autoFocus
              aria-label="Поиск"
              placeholder="Поиск…"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setActive(0);
              }}
              onKeyDown={keys}
              className="h-9 pl-8"
            />
          </div>
          <ul role="listbox" className="max-h-64 overflow-auto">
            {shown.length === 0 && (
              <li className="px-2 py-2 text-sm text-muted-foreground">Ничего не найдено</li>
            )}
            {shown.map((o, i) => (
              <li
                key={o.value}
                role="option"
                aria-selected={o.value === current?.value}
                aria-disabled={o.disabled}
                onMouseEnter={() => !o.disabled && setActive(i)}
                onClick={() => pick(o)}
                className={`flex items-center justify-between gap-2 rounded-md px-2 py-1.5 text-sm ${o.disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'} ${i === active && !o.disabled ? 'bg-accent text-accent-foreground' : ''}`}
              >
                <span>
                  {o.value}
                  {o.note && <span className="text-xs text-muted-foreground ml-2">{o.note}</span>}
                </span>
                {o.value === current?.value && <Icon icon="solar:check-read-linear" />}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

// Выбор из списка. Вариант — строка или { value, disabled, note } (неактивный, с причиной).
// value — управляемый режим, иначе defaultValue; search — список с полем поиска
export function Choice({
  id,
  label,
  hint,
  options,
  defaultValue,
  value,
  onChange,
  search = false,
  className = '',
}: FieldLabelProps &
  ChoiceValue & {
    options: (string | ChoiceItem)[];
    search?: boolean;
    className?: string;
  }) {
  const items = options.map((o) => (typeof o === 'string' ? { value: o } : o));
  const state = value !== undefined ? { value } : { defaultValue };
  return (
    <Field className={className}>
      <Label id={id} label={label} hint={hint} />
      {search ? (
        <SearchSelect id={id} items={items} {...state} onChange={onChange} />
      ) : (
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
      )}
    </Field>
  );
}

// Переключатель из 2–3 вариантов, в стиле TabsList сайта
export function Segmented<T extends string>({
  label,
  hint,
  options,
  value,
  onChange,
  className = '',
}: {
  label?: ReactNode;
  hint?: ReactNode;
  options: readonly (readonly [T, ReactNode])[];
  value: T;
  onChange: (value: T) => void;
  className?: string;
}) {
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
