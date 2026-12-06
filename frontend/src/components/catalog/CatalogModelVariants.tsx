import { useEffect, useId, useState } from 'react';
import { api } from '@/api';
import { Button } from '@/components/ui/button';
import { Field, FieldLabel } from '@/components/ui/field';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

interface VariantRecord {
  modelId?: number | null;
  weightsPrecision?: string | null;
  kvPrecision?: string | null;
  quantizationMethod?: string | null;
}

type VariantGroups = Map<string, Map<string, Set<string>>>;

function groupVariants(modelId: number, records: VariantRecord[]): VariantGroups {
  const groups: VariantGroups = new Map();

  for (const record of records) {
    if (record.modelId !== modelId) continue;

    const weights = record.weightsPrecision?.trim().toUpperCase();
    const cache = record.kvPrecision?.trim().toUpperCase();
    if (!weights || !cache) continue;

    const cacheOptions = groups.get(weights) ?? new Map<string, Set<string>>();
    const methods = cacheOptions.get(cache) ?? new Set<string>();
    const method = record.quantizationMethod?.trim().toUpperCase();
    if (method) methods.add(method);
    cacheOptions.set(cache, methods);
    groups.set(weights, cacheOptions);
  }

  return groups;
}

export default function CatalogModelVariants({ modelId }: { modelId: number }) {
  const weightsId = useId();
  const cacheId = useId();
  const [state, setState] = useState<{ groups: VariantGroups; failed: number } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [weights, setWeights] = useState('');
  const [cache, setCache] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;

    Promise.allSettled([api.getBuilds(signal), api.getModelTests(modelId, signal)]).then(
      (results) => {
        if (signal.aborted) return;

        const records: VariantRecord[] = [];
        let failed = 0;
        for (const result of results) {
          if (result.status === 'fulfilled') records.push(...result.value);
          else failed += 1;
        }
        setState({ groups: groupVariants(modelId, records), failed });
      }
    );

    return () => controller.abort();
  }, [modelId, attempt]);

  const weightsOptions = [...(state?.groups.keys() ?? [])];
  const selectedWeights = weightsOptions.includes(weights) ? weights : weightsOptions[0];
  const cacheOptions = selectedWeights ? state?.groups.get(selectedWeights) : undefined;
  const selectedCache = cacheOptions?.has(cache) ? cache : cacheOptions?.keys().next().value;
  const methods = selectedCache == null ? [] : [...(cacheOptions?.get(selectedCache) ?? [])];

  return (
    <section className="space-y-3 border-t border-border pt-3">
      <h3 className="text-sm font-semibold">Варианты квантования</h3>

      {!state && (
        <p role="status" className="text-muted-foreground">
          Загружаем варианты…
        </p>
      )}

      {state && state.failed > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <p role="alert" className="text-destructive-text">
            {state.failed === 2
              ? 'Не удалось загрузить варианты.'
              : 'Часть вариантов не загрузилась.'}
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setState(null);
              setAttempt((value) => value + 1);
            }}
          >
            Повторить
          </Button>
        </div>
      )}

      {state && state.failed === 0 && !selectedWeights && (
        <p className="text-muted-foreground">
          Для модели нет сохранённых комбинаций весов и KV-кэша.
        </p>
      )}

      {selectedWeights && cacheOptions && (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field>
              <FieldLabel htmlFor={weightsId}>Точность весов</FieldLabel>
              <Select
                value={selectedWeights}
                onValueChange={(value) => {
                  setWeights(value);
                  if (!state?.groups.get(value)?.has(cache)) setCache('');
                }}
              >
                <SelectTrigger id={weightsId}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {weightsOptions.map((option) => (
                    <SelectItem key={option} value={option}>
                      {option}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Field>
              <FieldLabel htmlFor={cacheId}>Точность KV-кэша</FieldLabel>
              <Select value={selectedCache} onValueChange={setCache}>
                <SelectTrigger id={cacheId}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {[...cacheOptions.keys()].map((option) => (
                    <SelectItem key={option} value={option}>
                      {option}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </div>
          {methods.length > 0 && (
            <p className="text-muted-foreground">
              <span className="font-medium">Методы квантования в сборках</span>{' '}
              {methods.map((method) => (method === 'NONE' ? 'без квантования' : method)).join(', ')}
            </p>
          )}
        </>
      )}
    </section>
  );
}
