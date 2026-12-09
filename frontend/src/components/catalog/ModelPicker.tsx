import { useMemo, useState, type ReactNode } from 'react';
import { Icon } from '@iconify/react';
import { api } from '@/api';
import type { AiModel } from '@/api-types';
import ModelLogo from '@/components/ModelLogo';
import { ComboboxList } from '@/components/ui/combobox-list';
import { Input } from '@/components/ui/input';
import { searchHuggingFaceModels } from '@/lib/catalogLookup';
import CatalogLookup from '@/components/catalog/CatalogLookup';

const LIST_LIMIT = 6;

const norm = (value: string) => value.toLowerCase().replace(/[\s_\-.]+/g, '');

export interface ModelPickerProps {
  id: string;
  models: AiModel[];
  value: number | null;
  onChange: (modelId: number | null) => void;
  /** Модели, найденные или отмеченные на стенде (HF ID или название) – первым разделом списка. */
  suggestions?: string[];
  onModelAdded?: (model: AiModel) => void;
  placeholder?: string;
  /** Последний пункт списка, например «Ввести вручную». close закрывает список. */
  footer?: (close: () => void) => ReactNode;
  invalid?: boolean;
  describedBy?: string;
}

/** Строка выпадающего списка: модель из каталога или подсказка стенда, которой в каталоге ещё нет. */
type Option = { kind: 'model'; model: AiModel; onStand: boolean } | { kind: 'hint'; hint: string };

/**
 * Любая модель: из каталога, а если её там нет – с Hugging Face (добавится в каталог).
 * Клик по полю не стирает выбор: текст выделяется, ввод заменяет его.
 * Стрелки ↑/↓ – по списку, Enter – выбрать (форму Enter из этого поля не отправляет).
 */
export default function ModelPicker({
  id,
  models,
  value,
  onChange,
  suggestions = [],
  onModelAdded,
  placeholder = 'Qwen3-8B, Llama-3.3-70B…',
  footer,
  invalid,
  describedBy,
}: ModelPickerProps) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<string | null>(null);
  const [active, setActive] = useState(0);
  // Стрелками или мышью выбрали строку – Enter её берёт; в пустом поле Enter ничего не выбирает
  const [navigated, setNavigated] = useState(false);

  const selected = models.find((m) => m.id === value) ?? null;
  const query = draft ?? '';

  const { options, hiddenCount } = useMemo<{ options: Option[]; hiddenCount: number }>(() => {
    const q = norm(query);
    const fits = (text: string) => !q || norm(text).includes(q);

    // Сначала то, что есть на стенде
    const standOptions: Option[] = [];
    const standIds = new Set<number>();
    for (const hint of suggestions) {
      const found = models.find(
        (m) => norm(m.hfId ?? '') === norm(hint) || norm(m.name) === norm(hint)
      );
      if (found) {
        if (!standIds.has(found.id) && fits(`${found.name} ${found.hfId ?? ''}`)) {
          standIds.add(found.id);
          standOptions.push({ kind: 'model', model: found, onStand: true });
        }
      } else if (fits(hint)) {
        standOptions.push({ kind: 'hint', hint });
      }
    }

    const matchedRest = models.filter(
      (m) => !standIds.has(m.id) && fits(`${m.name} ${m.hfId ?? ''}`)
    );
    // Короткий список: нужное ищут поиском, а не листают
    const shownStand = standOptions.slice(0, LIST_LIMIT);
    const rest: Option[] = matchedRest
      .slice(0, Math.max(0, LIST_LIMIT - shownStand.length))
      .map((model) => ({ kind: 'model', model, onStand: false }));

    return {
      options: [...shownStand, ...rest],
      hiddenCount: standOptions.length + matchedRest.length - shownStand.length - rest.length,
    };
  }, [models, suggestions, query]);

  const hasStandSection = options.some(
    (o) => o.kind === 'hint' || (o.kind === 'model' && o.onStand)
  );
  const firstOtherIndex = options.findIndex((o) => o.kind === 'model' && !o.onStand);
  const activeIndex = Math.min(active, Math.max(0, options.length - 1));

  function close() {
    setNavigated(false);
    setDraft(null);
    setOpen(false);
    setActive(0);
  }

  function pick(model: AiModel) {
    onChange(model.id);
    close();
  }

  function choose(option: Option) {
    if (option.kind === 'model') {
      pick(option.model);
    } else {
      // На стенде есть, в каталоге нет – ищем на Hugging Face по этому имени
      setDraft(option.hint);
      setActive(0);
    }
  }

  const catalogMatches = options.filter((o) => o.kind === 'model').length;

  return (
    <ComboboxList
      open={open}
      onClose={close}
      anchor={
        <>
          <span className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2">
            {selected && draft == null ? (
              <ModelLogo name={selected.hfId ?? selected.name} size={18} />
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
            value={draft ?? (selected ? (selected.hfId ?? selected.name) : '')}
            placeholder={placeholder}
            onFocus={(e) => {
              e.target.select();
              setOpen(true);
            }}
            onClick={() => setOpen(true)}
            onBlur={close}
            onChange={(e) => {
              setDraft(e.target.value);
              setActive(0);
              setOpen(true);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                if (open) e.preventDefault();
                close();
                return;
              }
              if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault();
                setOpen(true);
                if (!options.length) return;
                const step = e.key === 'ArrowDown' ? 1 : -1;
                setActive(navigated ? (activeIndex + step + options.length) % options.length : 0);
                setNavigated(true);
                return;
              }
              if (e.key === 'Enter') {
                // Enter в поле выбора модели не отправляет форму
                e.preventDefault();
                if (open && (query.trim() || navigated) && options[activeIndex]) {
                  choose(options[activeIndex]);
                } else if (open) close();
                else setOpen(true);
              }
            }}
            className="pl-9"
          />
        </>
      }
    >
      {options.map((option, index) => {
        const header =
          index === 0 && hasStandSection
            ? 'На этом стенде'
            : index === firstOtherIndex && hasStandSection
              ? 'Каталог'
              : null;
        const isActive = (navigated || !!query.trim()) && index === activeIndex;
        const isSelected = option.kind === 'model' && option.model.id === value;
        return (
          <div key={option.kind === 'model' ? `m${option.model.id}` : `h${option.hint}`}>
            {header && (
              <div className="px-3 pt-2 pb-1 text-xs font-semibold text-muted-foreground">
                {header}
              </div>
            )}
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onMouseEnter={() => {
                setActive(index);
                setNavigated(true);
              }}
              onClick={() => choose(option)}
              className={`flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-left ${
                isActive ? 'bg-muted' : ''
              }`}
            >
              {option.kind === 'model' ? (
                <>
                  <ModelLogo name={option.model.hfId ?? option.model.name} size={20} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{option.model.name}</span>
                    {option.model.hfId && (
                      <span className="block truncate font-mono text-xs text-muted-foreground">
                        {option.model.hfId}
                      </span>
                    )}
                  </span>
                  {isSelected && (
                    <Icon
                      icon="solar:check-read-linear"
                      className="size-4 shrink-0 text-primary"
                      aria-hidden="true"
                    />
                  )}
                </>
              ) : (
                <>
                  <ModelLogo name={option.hint} size={20} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-mono text-sm">{option.hint}</span>
                    <span className="block text-xs text-muted-foreground">
                      Нет в каталоге – найти на Hugging Face
                    </span>
                  </span>
                </>
              )}
            </button>
          </div>
        );
      })}
      {hiddenCount > 0 && (
        <p className="px-3 py-1.5 text-xs text-muted-foreground">
          Ещё {hiddenCount} – уточните поиск
        </p>
      )}
      {query.trim() ? (
        <CatalogLookup
          key={query.trim()}
          query={query}
          hasCatalogMatches={catalogMatches > 0}
          sourceLabel="Hugging Face"
          addLabel="Выбрать"
          search={async (q) => {
            const items = await searchHuggingFaceModels(q);
            const known = new Set(models.map((m) => (m.hfId ?? '').toLowerCase()));
            return items.filter((item) => !known.has(item.input.hfId?.toLowerCase() ?? ''));
          }}
          onAdd={async (item) => {
            const created = await api.createModel(item.input);
            onModelAdded?.(created);
            pick(created);
          }}
        />
      ) : (
        options.length === 0 && (
          <p className="px-3 py-2 text-xs text-muted-foreground">
            Введите название – найдём на Hugging Face.
          </p>
        )
      )}
      {footer?.(close)}
    </ComboboxList>
  );
}
