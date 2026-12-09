import { useMemo, useState } from 'react';
import { Icon } from '@iconify/react';
import { api } from '@/api';
import type { Gpu, GpuInput } from '@/api-types';
import GpuVendorLogo from '@/components/GpuVendorLogo';
import { ComboboxList } from '@/components/ui/combobox-list';
import { Input } from '@/components/ui/input';
import { searchGpuSpecs } from '@/lib/catalogLookup';
import CatalogLookup from '@/components/catalog/CatalogLookup';
import { toast } from 'sonner';
import GpuQuickAddDialog from './GpuQuickAddDialog';

const norm = (value: string) => value.toLowerCase().replace(/[\s_-]+/g, '');

/** Сколько карт показывать в списке: остальные – через поиск, как у моделей. */
const LIST_LIMIT = 6;

/** Без скорости памяти и мощности сервис не посчитает скорость и энергопотребление. */
function incompleteForCalculation(input: GpuInput): boolean {
  return (
    !(input.memoryBandwidthTbS && input.memoryBandwidthTbS > 0) ||
    !(input.powerW && input.powerW > 0)
  );
}

export interface GpuPickerProps {
  id: string;
  gpus: Gpu[];
  value: number | null;
  /** Второй аргумент – сама карта (удобно, если форма хранит название). */
  onChange: (gpuId: number | null, gpu: Gpu | null) => void;
  /** GPU добавлен в каталог из gpu-specs – родитель обновляет свой список. */
  onGpuAdded?: (gpu: Gpu) => void;
  /** Пункт «без выбора» первым в списке, например «Любые из каталога»: выбирает null. */
  emptyLabel?: string;
  invalid?: boolean;
  describedBy?: string;
}

/** Поле выбора GPU: поиск по каталогу, а если нужной карты нет – поиск в gpu-specs и добавление. */
export default function GpuPicker({
  id,
  gpus,
  value,
  onChange,
  onGpuAdded,
  emptyLabel,
  invalid,
  describedBy,
}: GpuPickerProps) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<string | null>(null);
  const [active, setActive] = useState(0);
  // Стрелками выбрали строку – Enter её берёт; без этого Enter в пустом поле ничего не выбирает
  const [navigated, setNavigated] = useState(false);

  const selected = gpus.find((gpu) => gpu.id === value) ?? null;
  const committed = selected
    ? `${selected.name}${selected.vramGb ? ` · ${selected.vramGb} ГБ` : ''}`
    : '';
  const query = draft ?? '';

  const matches = useMemo(() => {
    const q = norm(query);
    if (!q) return gpus;
    return gpus.filter((gpu) => norm(gpu.name).includes(q));
  }, [gpus, query]);

  // Без запроса выбранная карта – первой, чтобы она не пряталась за лимитом
  const shown = useMemo(() => {
    const ordered =
      selected && !query.trim()
        ? [selected, ...matches.filter((gpu) => gpu.id !== selected.id)]
        : matches;
    return ordered.slice(0, LIST_LIMIT);
  }, [matches, selected, query]);
  const hidden = matches.length - shown.length;
  const activeIndex = Math.min(active, Math.max(0, shown.length - 1));

  // Что уже известно о карте для ручного добавления; null – окно закрыто
  const [manualInitial, setManualInitial] = useState<Partial<GpuInput> | null>(null);

  function pick(gpu: Gpu | null) {
    onChange(gpu?.id ?? null, gpu);
    setDraft(null);
    setOpen(false);
    setActive(0);
    setNavigated(false);
  }

  return (
    <>
      <ComboboxList
        open={open}
        onClose={() => {
          setDraft(null);
          setOpen(false);
        }}
        anchor={
          <>
            <span className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2">
              {selected && draft == null ? (
                <GpuVendorLogo name={selected.name} size={18} />
              ) : (
                <Icon
                  icon="solar:magnifier-linear"
                  className="size-4 text-muted-foreground"
                  aria-hidden="true"
                />
              )}
            </span>
            <Input
              id={id}
              role="combobox"
              aria-expanded={open}
              aria-autocomplete="list"
              aria-invalid={invalid || undefined}
              aria-describedby={describedBy}
              autoComplete="off"
              value={draft ?? committed}
              placeholder={
                draft == null && emptyLabel
                  ? emptyLabel
                  : gpus.length
                    ? 'H100, A100, RTX 4090…'
                    : 'Введите название карты'
              }
              onClick={() => {
                setDraft((prev) => prev ?? '');
                setOpen(true);
              }}
              onBlur={() => {
                setDraft(null);
                setOpen(false);
              }}
              onChange={(event) => {
                setDraft(event.target.value);
                setActive(0);
                setOpen(true);
              }}
              onKeyDown={(event) => {
                if (event.key === 'Escape') {
                  setDraft(null);
                  setOpen(false);
                }
                if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                  event.preventDefault();
                  setOpen(true);
                  if (!shown.length) return;
                  const step = event.key === 'ArrowDown' ? 1 : -1;
                  setActive(navigated ? (activeIndex + step + shown.length) % shown.length : 0);
                  setNavigated(true);
                }
                if (event.key === 'Enter') {
                  // Enter в поле выбора не отправляет форму
                  event.preventDefault();
                  if (!open) setOpen(true);
                  else if ((query.trim() || navigated) && shown[activeIndex])
                    pick(shown[activeIndex]);
                  else {
                    setDraft(null);
                    setOpen(false);
                  }
                }
              }}
              className="pl-9"
            />
          </>
        }
      >
        {emptyLabel && !query.trim() && (
          <button
            type="button"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => pick(null)}
            className={`flex w-full items-center rounded-md px-3 py-2 text-left text-sm hover:bg-muted/50 ${
              value == null ? 'bg-primary/5 font-semibold' : ''
            }`}
          >
            {emptyLabel}
          </button>
        )}
        {shown.map((gpu, index) => {
          const details = [gpu.vramGb != null ? `${gpu.vramGb} ГБ` : null, gpu.formFactor]
            .filter(Boolean)
            .join(' · ');
          return (
            <button
              key={gpu.id}
              type="button"
              onMouseDown={(event) => event.preventDefault()}
              onMouseEnter={() => {
                setActive(index);
                setNavigated(true);
              }}
              onClick={() => pick(gpu)}
              className={`flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-left ${
                (navigated || query.trim()) && index === activeIndex ? 'bg-muted' : ''
              }`}
            >
              <GpuVendorLogo name={gpu.name} size={20} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{gpu.name}</span>
                {details && (
                  <span className="block truncate text-xs text-muted-foreground">{details}</span>
                )}
              </span>
              {gpu.id === value && (
                <Icon
                  icon="solar:check-read-linear"
                  className="size-4 shrink-0 text-primary"
                  aria-hidden="true"
                />
              )}
            </button>
          );
        })}
        {hidden > 0 && (
          <p className="px-3 py-1.5 text-xs text-muted-foreground">Ещё {hidden} – уточните поиск</p>
        )}
        {query.trim() ? (
          <CatalogLookup
            key={query.trim()}
            query={query}
            hasCatalogMatches={matches.length > 0}
            sourceLabel="gpu-specs"
            search={async (q) => {
              const items = await searchGpuSpecs(q);
              const known = new Set(gpus.map((gpu) => norm(gpu.name)));
              return items.filter((item) => !known.has(norm(item.input.name)));
            }}
            needsCompletion={(item) => incompleteForCalculation(item.input)}
            onAdd={async (item) => {
              // В источнике нет того, без чего не посчитать, – откроем форму, заполненную найденным
              if (incompleteForCalculation(item.input)) {
                setDraft(null);
                setOpen(false);
                setManualInitial(item.input);
                return false;
              }
              const created = await api.createGpu(item.input);
              onGpuAdded?.(created);
              pick(created);
            }}
          />
        ) : (
          matches.length === 0 && (
            <p className="px-3 py-2 text-xs text-muted-foreground">
              Каталог пуст – введите название карты.
            </p>
          )
        )}
        {/* Карты нет нигде – вводим сами, без этого стенд не сохранить */}
        <button
          type="button"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            setManualInitial({ name: query.trim() });
            setDraft(null);
            setOpen(false);
          }}
          className="mt-1 flex w-full items-center gap-2 rounded-md border-t border-border px-3 py-2 text-left text-sm font-medium text-link hover:bg-muted/50"
        >
          <Icon icon="solar:add-circle-linear" className="size-4 shrink-0" aria-hidden="true" />
          {query.trim() ? (
            <span>
              Добавить «<b>{query.trim()}</b>» вручную
            </span>
          ) : (
            'Добавить карту вручную'
          )}
        </button>
      </ComboboxList>
      <GpuQuickAddDialog
        open={manualInitial != null}
        initial={manualInitial ?? {}}
        onClose={() => setManualInitial(null)}
        onAdded={(created) => {
          setManualInitial(null);
          onGpuAdded?.(created);
          pick(created);
          toast.success(`Добавлено в каталог: ${created.name}`);
        }}
      />
    </>
  );
}
