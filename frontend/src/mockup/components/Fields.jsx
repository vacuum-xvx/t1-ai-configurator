// Поля ввода макета:
// - Чистая тонкая тёмная обводка в фокусе
// - Выпадающий список (Choice) через createPortal поверх всех окон
// - Всегда отображаемый футер пагинации в дропдауне (даже при <= pageSize элементах, чтобы интерфейс был единым и понятным)
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '@iconify/react';
import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Hint } from './Hint';
import { ModelLogo } from './ModelLogo';
import { GpuVendorLogo } from './VendorLogo';

function Label({ id, label, hint, required }) {
  if (!label) return null;
  return (
    <FieldLabel htmlFor={id} className="gap-1">
      <span>
        {label}
        {required && <span className="text-rose-600 ml-0.5">*</span>}
      </span>
      {hint && <Hint>{hint}</Hint>}
    </FieldLabel>
  );
}

function DefaultOptionIcon({ kind, value }) {
  if (!kind) return null;
  if (!value || value.startsWith('Люб') || value === 'Все') {
    return (
      <span className="size-5 rounded-md bg-slate-100 text-slate-500 border border-slate-200/80 inline-grid place-items-center shrink-0">
        <Icon icon="solar:layers-minimalistic-linear" className="text-xs" />
      </span>
    );
  }
  if (kind === 'gpu') {
    return <GpuVendorLogo vendorOrName={value} size={20} />;
  }
  if (kind === 'model') {
    return <ModelLogo name={value} size={20} />;
  }
  const iconName = kind === 'build' ? 'solar:database-linear' : 'solar:layers-minimalistic-linear';

  return (
    <span className="size-5 rounded-md bg-slate-100 text-slate-600 border border-slate-200/80 inline-grid place-items-center shrink-0">
      <Icon icon={iconName} className="text-xs" />
    </span>
  );
}

export function NumberField({
  id,
  label,
  hint,
  required,
  defaultValue,
  value,
  suffix,
  disabled,
  onChange,
  className = '',
}) {
  const [bad, setBad] = useState(false);
  const controlled = value !== undefined ? { value } : { defaultValue };

  return (
    <Field className={className} data-invalid={bad || undefined}>
      <Label id={id} label={label} hint={hint} required={required} />
      <div className="relative">
        <Input
          id={id}
          type="number"
          {...controlled}
          disabled={disabled}
          aria-invalid={bad || undefined}
          onChange={(e) => {
            const raw = e.target.value;
            const v = Number(raw);
            setBad(raw === '' || v <= 0);
            if (raw !== '' && v > 0) onChange?.(v);
          }}
          className={`h-10 rounded-lg tabular focus-visible:ring-0 focus-visible:border-foreground [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none ${
            suffix ? 'pr-14' : ''
          }`}
        />
        {suffix && (
          <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground pointer-events-none">
            {suffix}
          </span>
        )}
      </div>
      {bad && <FieldError>Введите число больше 0</FieldError>}
    </Field>
  );
}

function ComboboxInput({
  id,
  items,
  value,
  defaultValue,
  placeholder = 'Поиск или выбор…',
  onChange,
  renderPrefix,
  iconKind,
  pageSize = 4,
  EmptyState,
}) {
  const [open, setOpen] = useState(false);
  const [own, setOwn] = useState(defaultValue ?? items[0]?.value ?? '');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [active, setActive] = useState(0);
  const [coords, setCoords] = useState(null);

  const boxRef = useRef(null);
  const menuRef = useRef(null);
  const inputRef = useRef(null);

  const selectedValue = value !== undefined ? value : own;
  const current = items.find((o) => o.value === selectedValue);

  const filtered = query.trim()
    ? items.filter(
        (o) =>
          o.value.toLowerCase().includes(query.trim().toLowerCase()) ||
          (o.note && o.note.toLowerCase().includes(query.trim().toLowerCase()))
      )
    : items;

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const shown = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);
  const showPager = items.length > 3;

  const updatePosition = () => {
    if (!boxRef.current) return;
    const rect = boxRef.current.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const estHeight = Math.min(pageSize, Math.max(1, shown.length)) * 40 + (showPager ? 42 : 12);
    const placeAbove = spaceBelow < estHeight + 16 && rect.top > estHeight + 16;
    setCoords({
      left: Math.max(8, Math.min(rect.left, window.innerWidth - Math.max(rect.width, 240) - 8)),
      width: Math.max(rect.width, 240),
      top: placeAbove ? undefined : rect.bottom + 6,
      bottom: placeAbove ? window.innerHeight - rect.top + 6 : undefined,
    });
  };

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
    const handleScrollOrResize = () => updatePosition();
    window.addEventListener('scroll', handleScrollOrResize, true);
    window.addEventListener('resize', handleScrollOrResize);
    return () => {
      window.removeEventListener('scroll', handleScrollOrResize, true);
      window.removeEventListener('resize', handleScrollOrResize);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, shown.length, totalPages]);

  useEffect(() => {
    if (!open) return;
    const onOutside = (e) => {
      if (!boxRef.current?.contains(e.target) && !menuRef.current?.contains(e.target)) {
        setOpen(false);
        setQuery('');
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [open]);

  const openDropdown = () => {
    const idx = items.findIndex((o) => o.value === selectedValue);
    const targetPage = idx >= 0 ? Math.floor(idx / pageSize) + 1 : 1;
    setPage(targetPage);
    setActive(idx >= 0 ? idx % pageSize : 0);
    setQuery('');
    setOpen(true);
  };

  const pick = (item) => {
    if (!item || item.disabled) return;
    setOwn(item.value);
    onChange?.(item.value);
    setOpen(false);
    setQuery('');
    inputRef.current?.blur();
  };

  const selectValue = (v) => pick({ value: v });

  const renderIcon = (val) => {
    if (renderPrefix) return renderPrefix(val);
    if (iconKind) return <DefaultOptionIcon kind={iconKind} value={val} />;
    return null;
  };

  const onKeyDown = (e) => {
    if (e.key === 'ArrowDown') {
      if (!open) openDropdown();
      else setActive((prev) => (shown.length ? (prev + 1) % shown.length : 0));
    } else if (e.key === 'ArrowUp') {
      if (open) setActive((prev) => (shown.length ? (prev - 1 + shown.length) % shown.length : 0));
    } else if (e.key === 'ArrowRight' && open && totalPages > 1) {
      setPage((p) => Math.min(totalPages, p + 1));
      setActive(0);
    } else if (e.key === 'ArrowLeft' && open && totalPages > 1) {
      setPage((p) => Math.max(1, p - 1));
      setActive(0);
    } else if (e.key === 'Enter' && open) {
      pick(shown[active] || shown[0]);
    } else if (e.key === 'Escape') {
      setOpen(false);
      setQuery('');
      inputRef.current?.blur();
    } else {
      return;
    }
    e.preventDefault();
    e.stopPropagation();
  };

  const dropdownPortal =
    open &&
    coords &&
    createPortal(
      <div
        ref={menuRef}
        style={{
          position: 'fixed',
          left: `${coords.left}px`,
          width: `${coords.width}px`,
          top: coords.top !== undefined ? `${coords.top}px` : undefined,
          bottom: coords.bottom !== undefined ? `${coords.bottom}px` : undefined,
          zIndex: 9999,
        }}
        onPointerDown={(e) => e.stopPropagation()}
        className="mockup-fade-up rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg pointer-events-auto"
      >
        <ul role="listbox" className="flex flex-col gap-0.5">
          {shown.length === 0 &&
            (EmptyState ? (
              <li>
                {/* Свой блок для пустого результата, например поиск по внешнему API */}
                <EmptyState key={query.trim()} query={query.trim()} select={selectValue} />
              </li>
            ) : (
              <li className="px-3 py-4 text-center text-xs text-muted-foreground">
                Ничего не найдено
              </li>
            ))}
          {shown.map((o, i) => {
            const isSelected = o.value === selectedValue;
            return (
              <li
                key={o.value}
                role="option"
                aria-selected={isSelected}
                aria-disabled={o.disabled}
                onMouseEnter={() => !o.disabled && setActive(i)}
                onMouseDown={(e) => {
                  e.preventDefault();
                  pick(o);
                }}
                className={`flex items-center justify-between gap-2.5 rounded-lg px-2.5 py-2 text-sm transition-colors ${
                  o.disabled ? 'opacity-45 cursor-not-allowed' : 'cursor-pointer'
                } ${
                  isSelected
                    ? 'bg-sky-50/90 text-slate-900'
                    : i === active && !o.disabled
                      ? 'bg-slate-100/80 text-foreground'
                      : 'text-foreground'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  {renderIcon(o.value)}
                  <span className={`truncate ${isSelected ? 'font-semibold' : 'font-medium'}`}>
                    {o.value}
                  </span>
                </span>
                <span className="flex items-center gap-2 shrink-0">
                  {o.note && (
                    <span className="text-xs text-muted-foreground tabular">{o.note}</span>
                  )}
                  {isSelected && (
                    <Icon icon="solar:check-read-linear" className="text-sky-600 text-sm" />
                  )}
                </span>
              </li>
            );
          })}
        </ul>

        {showPager && filtered.length > 0 && (
          <div
            onMouseDown={(e) => e.preventDefault()}
            className="mt-1 pt-1.5 px-2 border-t border-border flex items-center justify-between text-[11px] text-muted-foreground tabular"
          >
            <span>
              {(safePage - 1) * pageSize + 1}–{Math.min(safePage * pageSize, filtered.length)} из{' '}
              {filtered.length}
            </span>
            <div className="inline-flex items-center gap-1">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => {
                  setPage((p) => Math.max(1, p - 1));
                  setActive(0);
                }}
                className="size-6 rounded-md border border-border bg-background hover:border-foreground disabled:opacity-35 grid place-items-center text-foreground transition-colors"
              >
                <Icon icon="solar:alt-arrow-left-linear" className="text-xs" />
              </button>
              <span className="px-1.5 font-semibold text-foreground">
                {safePage}/{totalPages}
              </span>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => {
                  setPage((p) => Math.min(totalPages, p + 1));
                  setActive(0);
                }}
                className="size-6 rounded-md border border-border bg-background hover:border-foreground disabled:opacity-35 grid place-items-center text-foreground transition-colors"
              >
                <Icon icon="solar:alt-arrow-right-linear" className="text-xs" />
              </button>
            </div>
          </div>
        )}
      </div>,
      document.body
    );

  return (
    <div ref={boxRef} className="relative">
      <div
        onClick={() => {
          if (!open) {
            openDropdown();
            inputRef.current?.focus();
          }
        }}
        className={`flex h-10 w-full items-center gap-2 rounded-lg border bg-background px-3 text-sm transition-colors cursor-pointer ${
          open ? 'border-foreground' : 'border-input hover:border-foreground/40'
        }`}
      >
        {open ? (
          <Icon icon="solar:magnifier-linear" className="text-muted-foreground text-sm shrink-0" />
        ) : (
          current && renderIcon(current.value)
        )}
        <input
          ref={inputRef}
          id={id}
          type="text"
          role="combobox"
          readOnly={!open}
          aria-expanded={open}
          aria-autocomplete="list"
          value={open ? query : (current?.value ?? selectedValue ?? '')}
          placeholder={open ? current?.value || placeholder : placeholder}
          onFocus={(e) => {
            if (!open) e.target.setSelectionRange?.(0, 0);
          }}
          onChange={(e) => {
            if (!open) openDropdown();
            setQuery(e.target.value);
            setPage(1);
            setActive(0);
          }}
          onKeyDown={(e) => {
            if (!open && (e.key === 'Enter' || e.key === ' ')) {
              e.preventDefault();
              openDropdown();
              return;
            }
            onKeyDown(e);
          }}
          className={`w-full min-w-0 bg-transparent outline-none text-foreground placeholder:text-muted-foreground truncate cursor-pointer ${
            !open ? 'select-none selection:bg-transparent' : ''
          }`}
        />
        {!open && current?.note && (
          <span className="text-xs text-muted-foreground whitespace-nowrap shrink-0 tabular">
            {current.note}
          </span>
        )}
        <button
          type="button"
          tabIndex={-1}
          aria-label="Раскрыть список"
          onClick={(e) => {
            e.stopPropagation();
            if (open) {
              setOpen(false);
              setQuery('');
            } else {
              openDropdown();
              inputRef.current?.focus();
            }
          }}
          className="text-muted-foreground hover:text-foreground shrink-0 grid place-items-center"
        >
          <Icon
            icon="solar:alt-arrow-down-linear"
            className={`text-sm transition-transform ${open ? 'rotate-180' : ''}`}
          />
        </button>
      </div>

      {dropdownPortal}
    </div>
  );
}

export function Choice({
  id,
  label,
  hint,
  required,
  options,
  defaultValue,
  value,
  onChange,
  placeholder,
  renderPrefix,
  iconKind,
  pageSize = 4,
  EmptyState,
  className = '',
}) {
  const normalized = options.map((o) => (typeof o === 'string' ? { value: o } : o));
  // Доступные варианты всегда идут первыми, недоступные (disabled) — в самом конце списка
  const items = [
    ...normalized.filter((o) => !o.disabled),
    ...normalized.filter((o) => Boolean(o.disabled)),
  ];
  return (
    <Field className={className}>
      <Label id={id} label={label} hint={hint} required={required} />
      <ComboboxInput
        id={id}
        items={items}
        value={value}
        defaultValue={defaultValue}
        placeholder={placeholder}
        renderPrefix={renderPrefix}
        iconKind={iconKind}
        pageSize={pageSize}
        onChange={onChange}
        EmptyState={EmptyState}
      />
    </Field>
  );
}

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
            className={`rounded-md h-8 px-2.5 text-sm font-medium whitespace-nowrap transition-colors ${
              value === id
                ? 'bg-background text-foreground shadow-xs font-semibold'
                : 'text-foreground/60 hover:text-foreground'
            }`}
          >
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}
