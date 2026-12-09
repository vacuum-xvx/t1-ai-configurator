import { useState, type Ref } from 'react';
import { Icon } from '@iconify/react';
import { api } from '@/api';
import type { AiModel } from '@/api-types';
import CatalogLookup from '@/components/catalog/CatalogLookup';
import ModelLogo from '@/components/ModelLogo';
import { Input } from '@/components/ui/input';
import PaginationBar from '@/components/ui/pagination-bar';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { searchHuggingFaceModels } from '@/lib/catalogLookup';
import { cn } from '@/lib/utils';

const pageSize = 6;
const modelNumber = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 });

function normalizeModelName(value: string) {
  return value.toLowerCase().replace(/[\s_.-]+/g, '');
}

function ModelOption({
  model,
  selected,
  onSelect,
}: {
  model: AiModel;
  selected: boolean;
  onSelect: () => void;
}) {
  const details = [
    model.paramsMrd != null && modelNumber.format(model.paramsMrd) + ' млрд параметров',
    model.activeParamsMrd != null &&
      model.activeParamsMrd !== model.paramsMrd &&
      'активных: ' + modelNumber.format(model.activeParamsMrd) + ' млрд',
    model.layersCount != null && 'слоёв: ' + modelNumber.format(model.layersCount),
    model.kvHeads != null && 'KV-голов: ' + modelNumber.format(model.kvHeads),
    model.maxContextTokens != null &&
      'контекст: ' + modelNumber.format(model.maxContextTokens) + ' ток.',
  ].filter(Boolean);

  return (
    <div
      className={cn(
        'relative min-w-0 rounded-xl border bg-background transition-colors',
        selected ? 'border-foreground' : 'border-border hover:border-foreground/40'
      )}
    >
      <button
        type="button"
        aria-pressed={selected}
        onClick={onSelect}
        className={cn(
          'flex min-h-16 w-full items-center gap-3 rounded-xl py-3 pl-4 text-left focus-visible:outline-2 focus-visible:outline-ring',
          details.length ? 'pr-9' : 'pr-4'
        )}
      >
        <ModelLogo name={model.hfId ?? model.name} size={34} />
        <span className="min-w-0 flex-1 truncate text-sm font-semibold">{model.name}</span>
        {model.paramsMrd != null && (
          <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
            {modelNumber.format(model.paramsMrd)}B
          </span>
        )}
      </button>
      {details.length > 0 && (
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              aria-label={'Параметры модели ' + model.name}
              className="absolute right-3 top-1/2 grid size-5 -translate-y-1/2 place-items-center rounded-sm text-muted-foreground hover:text-foreground"
            >
              <Icon icon="solar:question-circle-linear" className="size-4" aria-hidden="true" />
            </button>
          </TooltipTrigger>
          <TooltipContent>{details.join(' · ')}</TooltipContent>
        </Tooltip>
      )}
    </div>
  );
}

export default function SelectionModelGrid({
  models,
  selectedId,
  manual,
  loading,
  invalid,
  describedBy,
  inputRef,
  onBlur,
  onSelect,
  onManual,
  onModelAdded,
}: {
  models: AiModel[];
  selectedId: number | null;
  manual: boolean;
  loading: boolean;
  invalid: boolean;
  describedBy?: string;
  inputRef: Ref<HTMLInputElement>;
  onBlur: () => void;
  onSelect: (id: number) => void;
  onManual: () => void;
  onModelAdded: (model: AiModel) => void;
}) {
  const [query, setQuery] = useState('');
  const [page, setPage] = useState<number | null>(null);
  const normalized = normalizeModelName(query);
  const matching = models.filter((model) =>
    normalizeModelName(model.name + ' ' + (model.hfId ?? '')).includes(normalized)
  );
  const selectedIndex = matching.findIndex(({ id }) => id === selectedId);
  const selectedPage = Math.max(1, Math.floor(selectedIndex / pageSize) + 1);
  const currentPage = Math.min(
    page ?? selectedPage,
    Math.max(1, Math.ceil(matching.length / pageSize))
  );
  const first = (currentPage - 1) * pageSize;

  return (
    <div className="flex flex-col gap-4">
      <div className="relative">
        <Icon
          icon="solar:magnifer-linear"
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          ref={inputRef}
          id="model"
          type="search"
          aria-invalid={invalid}
          aria-describedby={describedBy}
          autoComplete="off"
          placeholder="Поиск модели (Llama, DeepSeek, Qwen, Mistral, Gemma…)"
          value={query}
          onBlur={onBlur}
          onKeyDown={(event) => {
            if (event.key === 'Enter') event.preventDefault();
          }}
          onChange={(event) => {
            setQuery(event.target.value);
            setPage(1);
          }}
          className="rounded-xl pl-10 focus-visible:border-foreground focus-visible:ring-0"
        />
      </div>
      {loading ? (
        <p role="status" className="text-muted-foreground">
          Загружаем модели…
        </p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2" role="group" aria-label="Модели из каталога">
          {matching.slice(first, first + pageSize).map((model) => (
            <ModelOption
              key={model.id}
              model={model}
              selected={model.id === selectedId}
              onSelect={() => onSelect(model.id)}
            />
          ))}
        </div>
      )}
      <PaginationBar
        page={currentPage}
        pageSize={pageSize}
        total={matching.length}
        onPageChange={setPage}
      />
      {!loading && query.trim() && (
        <CatalogLookup
          key={query.trim()}
          query={query}
          hasCatalogMatches={matching.length > 0}
          sourceLabel="Hugging Face"
          addLabel="Выбрать"
          search={async (value) => {
            const items = await searchHuggingFaceModels(value);
            const known = new Set(models.map((model) => model.hfId?.toLowerCase()));
            return items.filter((item) => !known.has(item.input.hfId?.toLowerCase()));
          }}
          onAdd={async (item) => {
            const created = await api.createModel(item.input);
            onModelAdded(created);
            onSelect(created.id);
            setQuery('');
            setPage(null);
          }}
        />
      )}
      <button
        type="button"
        aria-pressed={manual}
        onClick={onManual}
        className={cn(
          'inline-flex min-h-10 w-fit items-center gap-2 rounded-xl border border-border px-3 text-left text-sm font-medium hover:border-foreground/40',
          manual && 'border-foreground'
        )}
      >
        <Icon icon="solar:pen-linear" className="size-4 shrink-0" aria-hidden="true" />
        Ввести параметры вручную
      </button>
    </div>
  );
}
