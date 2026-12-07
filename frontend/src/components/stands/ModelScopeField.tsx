import { useMemo, useState } from 'react';
import { Icon } from '@iconify/react';
import { api } from '@/api';
import type { AiModel } from '@/api-types';
import ModelLogo from '@/components/ModelLogo';
import { InfoHint } from '@/components/ui/info-hint';
import { Input } from '@/components/ui/input';
import { searchHuggingFaceModels } from '@/lib/catalogLookup';
import CatalogLookup from '@/components/catalog/CatalogLookup';
import {
  familyMatches,
  MODEL_FAMILY_PRESETS,
  normFamily as norm,
  type ModelScope,
} from './modelScope';

const SCOPES: { id: ModelScope; label: string; hint: string }[] = [
  {
    id: 'all',
    label: 'Любые',
    hint: 'Стенд берёт заявку с любой моделью – движок скачает её с Hugging Face при первом тесте.',
  },
  {
    id: 'families',
    label: 'Семейства',
    hint: 'Например, только Qwen3 и Llama 3: подойдут все размеры и версии этих семейств, в том числе новые.',
  },
  {
    id: 'models',
    label: 'Отдельные модели',
    hint: 'Только перечисленные модели. Удобно, когда веса уже лежат на стенде.',
  },
];

export interface ModelScopeFieldProps {
  idPrefix: string;
  models: AiModel[];
  scope: ModelScope;
  onScopeChange: (scope: ModelScope) => void;
  families: string[];
  onFamiliesChange: (families: string[]) => void;
  selectedModelIds: number[];
  onSelectedModelIdsChange: (ids: number[]) => void;
  onModelAdded?: (model: AiModel) => void;
}

export default function ModelScopeField({
  idPrefix,
  models,
  scope,
  onScopeChange,
  families,
  onFamiliesChange,
  selectedModelIds,
  onSelectedModelIdsChange,
  onModelAdded,
}: ModelScopeFieldProps) {
  const [familyDraft, setFamilyDraft] = useState('');
  const [modelQuery, setModelQuery] = useState('');

  const familyKeys = useMemo(() => new Set(families.map(norm)), [families]);
  const familyOptions = useMemo(() => {
    const extra = families.filter((f) => !MODEL_FAMILY_PRESETS.some((p) => norm(p) === norm(f)));
    return [...MODEL_FAMILY_PRESETS, ...extra];
  }, [families]);

  const selectedModels = useMemo(
    () =>
      selectedModelIds.map((id) => models.find((m) => m.id === id)).filter(Boolean) as AiModel[],
    [models, selectedModelIds]
  );

  const matches = useMemo(() => {
    const q = norm(modelQuery);
    if (!q) return [];
    return models
      .filter((m) => !selectedModelIds.includes(m.id))
      .filter((m) => norm(`${m.name} ${m.hfId ?? ''}`).includes(q))
      .slice(0, 5);
  }, [models, modelQuery, selectedModelIds]);

  function toggleFamily(family: string) {
    onFamiliesChange(
      familyKeys.has(norm(family))
        ? families.filter((f) => norm(f) !== norm(family))
        : [...families, family]
    );
  }

  function addCustomFamily() {
    const value = familyDraft.trim();
    if (!value) return;
    if (!familyKeys.has(norm(value))) onFamiliesChange([...families, value]);
    setFamilyDraft('');
  }

  function addModel(model: AiModel) {
    if (!selectedModelIds.includes(model.id))
      onSelectedModelIdsChange([...selectedModelIds, model.id]);
    setModelQuery('');
  }

  const activeHint = SCOPES.find((s) => s.id === scope)?.hint;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="flex items-center gap-1.5 text-sm font-medium text-foreground">
          Какие модели берёт стенд
          {activeHint && <InfoHint>{activeHint}</InfoHint>}
        </span>
        <div
          role="radiogroup"
          aria-label="Какие модели берёт стенд"
          className="inline-flex rounded-lg border border-border bg-muted/50 p-1"
        >
          {SCOPES.map((item) => (
            <button
              key={item.id}
              type="button"
              role="radio"
              aria-checked={scope === item.id}
              onClick={() => onScopeChange(item.id)}
              className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
                scope === item.id
                  ? 'bg-background text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {scope === 'families' && (
        <div className="space-y-3 rounded-xl border border-border p-4">
          <div className="flex flex-wrap gap-2">
            {familyOptions.map((family) => {
              const on = familyKeys.has(norm(family));
              const count = models.filter((m) => familyMatches(family, m)).length;
              return (
                <button
                  key={family}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggleFamily(family)}
                  className={`inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium transition-colors ${
                    on
                      ? 'border-primary bg-primary/5 text-foreground'
                      : 'border-border text-muted-foreground hover:border-foreground/30 hover:text-foreground'
                  }`}
                >
                  <ModelLogo name={family} size={20} />
                  {family}
                  {count > 0 && (
                    <span className="text-xs text-muted-foreground tabular-nums">{count}</span>
                  )}
                  {on && (
                    <Icon
                      icon="solar:check-circle-bold"
                      className="size-4 text-primary"
                      aria-hidden="true"
                    />
                  )}
                </button>
              );
            })}
          </div>
          <div className="flex max-w-sm gap-2">
            <Input
              id={`${idPrefix}-family`}
              aria-label="Своё семейство"
              placeholder="Своё семейство, например Falcon"
              value={familyDraft}
              onChange={(e) => setFamilyDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  addCustomFamily();
                }
              }}
            />
            <button
              type="button"
              onClick={addCustomFamily}
              className="shrink-0 rounded-lg border border-border px-3 text-sm font-medium hover:bg-muted/50"
            >
              Добавить
            </button>
          </div>
        </div>
      )}

      {scope === 'models' && (
        <div className="space-y-3 rounded-xl border border-border p-4">
          <div className="flex flex-wrap gap-2">
            {selectedModels.length === 0 && (
              <span className="py-1.5 text-sm text-muted-foreground">
                Пока ни одной – найдите ниже
              </span>
            )}
            {selectedModels.map((model) => (
              <button
                key={model.id}
                type="button"
                title="Убрать"
                onClick={() =>
                  onSelectedModelIdsChange(selectedModelIds.filter((id) => id !== model.id))
                }
                className="inline-flex items-center gap-2 rounded-lg border border-primary/40 bg-primary/5 px-2.5 py-1.5 text-sm font-medium"
              >
                <ModelLogo name={model.hfId ?? model.name} size={18} />
                {model.name}
                <Icon
                  icon="solar:close-circle-linear"
                  className="size-4 text-muted-foreground"
                  aria-hidden="true"
                />
              </button>
            ))}
          </div>
          <div className="relative">
            <Icon
              icon="solar:magnifier-linear"
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              id={`${idPrefix}-model-search`}
              aria-label="Найти модель"
              placeholder="Найти модель: Qwen3-8B, Llama-3.3-70B, deepseek-ai/DeepSeek-V3…"
              value={modelQuery}
              onChange={(e) => setModelQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && matches[0]) {
                  e.preventDefault();
                  addModel(matches[0]);
                }
              }}
              className="pl-9"
            />
          </div>
          {modelQuery.trim() && (
            <div className="rounded-lg border border-border bg-background p-1">
              {matches.map((model) => (
                <button
                  key={model.id}
                  type="button"
                  onClick={() => addModel(model)}
                  className="flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-left hover:bg-muted/50"
                >
                  <ModelLogo name={model.hfId ?? model.name} size={20} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{model.name}</span>
                    {model.hfId && (
                      <span className="block truncate font-mono text-xs text-muted-foreground">
                        {model.hfId}
                      </span>
                    )}
                  </span>
                  <span className="text-xs font-medium text-link">Добавить</span>
                </button>
              ))}
              <CatalogLookup
                key={modelQuery.trim()}
                query={modelQuery}
                hasCatalogMatches={matches.length > 0}
                sourceLabel="Hugging Face"
                addLabel="Добавить"
                search={async (query) => {
                  const items = await searchHuggingFaceModels(query);
                  const known = new Set(models.map((m) => (m.hfId ?? '').toLowerCase()));
                  return items.filter((item) => !known.has(item.input.hfId?.toLowerCase() ?? ''));
                }}
                onAdd={async (item) => {
                  const created = await api.createModel(item.input);
                  onModelAdded?.(created);
                  addModel(created);
                }}
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
