import { useMemo, useState } from 'react';
import { Icon } from '@iconify/react';
import { api } from '@/api';
import type { Gpu } from '@/api-types';
import { Input } from '@/components/ui/input';
import { searchGpuSpecs } from '@/lib/catalogLookup';
import CatalogLookup from '@/components/catalog/CatalogLookup';

const norm = (value: string) => value.toLowerCase().replace(/[\s_-]+/g, '');

export interface GpuPickerProps {
  id: string;
  gpus: Gpu[];
  value: number | null;
  onChange: (gpuId: number | null) => void;
  /** GPU добавлен в каталог из gpu-specs – родитель обновляет свой список. */
  onGpuAdded?: (gpu: Gpu) => void;
}

/** Поле выбора GPU: поиск по каталогу, а если нужной карты нет – поиск в gpu-specs и добавление. */
export default function GpuPicker({ id, gpus, value, onChange, onGpuAdded }: GpuPickerProps) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<string | null>(null);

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

  function pick(gpu: Gpu) {
    onChange(gpu.id);
    setDraft(null);
    setOpen(false);
  }

  return (
    <div className="relative">
      <Icon
        icon="solar:magnifier-linear"
        className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
        aria-hidden="true"
      />
      <Input
        id={id}
        role="combobox"
        aria-expanded={open}
        aria-autocomplete="list"
        autoComplete="off"
        value={draft ?? committed}
        placeholder={gpus.length ? 'H100, A100, RTX 4090…' : 'Начните вводить – найдём в gpu-specs'}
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
          setOpen(true);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            setDraft(null);
            setOpen(false);
          }
          if (event.key === 'Enter' && matches.length > 0 && query.trim()) {
            event.preventDefault();
            pick(matches[0]);
          }
        }}
        className="pl-8"
      />
      {open && (
        <div className="absolute z-30 mt-1 max-h-72 w-full overflow-y-auto rounded-lg border border-border bg-popover p-1 shadow-md">
          {matches.map((gpu) => (
            <button
              key={gpu.id}
              type="button"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => pick(gpu)}
              className={`flex w-full items-center justify-between gap-2 rounded-md px-3 py-2 text-left text-sm hover:bg-muted/50 ${
                gpu.id === value ? 'bg-primary/5 font-semibold' : ''
              }`}
            >
              <span className="truncate">{gpu.name}</span>
              {gpu.vramGb != null && (
                <span className="shrink-0 text-xs text-muted-foreground">{gpu.vramGb} ГБ</span>
              )}
            </button>
          ))}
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
              onAdd={async (item) => {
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
        </div>
      )}
    </div>
  );
}
