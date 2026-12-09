import { useEffect, useId, useState } from 'react';
import { Link } from 'react-router';
import { api } from '@/api';
import type { AiModel, BenchmarkTest, GpuConfiguration } from '@/api-types';
import { isMeasuredTestSource, normalizeTestPrecision } from '@/components/tests/testFields';
import { parseWeightVariants } from '@/lib/weightVariants';
import { weightFormats } from './catalogFormats';
import { Badge } from '@/components/ui/badge';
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
}

interface ModelVariant {
  methods: Set<string>;
  tests: Map<number, BenchmarkTest>;
}

type VariantGroups = Map<string, Map<string, ModelVariant>>;

function groupVariants(
  modelId: number,
  builds: GpuConfiguration[],
  tests: BenchmarkTest[]
): VariantGroups {
  const groups: VariantGroups = new Map();

  function variantFor(record: VariantRecord) {
    if (record.modelId !== modelId) return;

    const weights = normalizeTestPrecision(record.weightsPrecision);
    const cache = normalizeTestPrecision(record.kvPrecision);
    if (!weights || !cache) return;

    const cacheOptions = groups.get(weights) ?? new Map<string, ModelVariant>();
    const variant = cacheOptions.get(cache) ?? {
      methods: new Set<string>(),
      tests: new Map<number, BenchmarkTest>(),
    };
    cacheOptions.set(cache, variant);
    groups.set(weights, cacheOptions);
    return variant;
  }

  for (const build of builds) {
    const variant = variantFor(build);
    const method = build.quantizationMethod?.trim().toUpperCase();
    if (method && (method === 'NONE' || normalizeTestPrecision(method)))
      variant?.methods.add(method);
  }
  for (const test of tests) {
    variantFor(test)?.tests.set(test.id, test);
  }

  return groups;
}

function VariantMeasurements({
  modelId,
  weightsPrecision,
  kvPrecision,
  tests,
  available,
}: {
  modelId: number;
  weightsPrecision: string;
  kvPrecision: string;
  tests: Map<number, BenchmarkTest>;
  available: boolean;
}) {
  const measurements = [...tests.values()];
  const real = measurements.filter(({ sourceType }) => isMeasuredTestSource(sourceType)).length;
  const simulated = measurements.filter(({ sourceType }) => sourceType === 'SIMULATOR').length;
  const params = new URLSearchParams({ modelId: String(modelId), weightsPrecision, kvPrecision });

  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div aria-live="polite" className="flex flex-wrap gap-x-3 gap-y-1">
        {available ? (
          <>
            <span>
              Реальных замеров: <strong>{real}</strong>
            </span>
            <span className="text-muted-foreground">
              Симулятор: <strong>{simulated}</strong>
            </span>
          </>
        ) : (
          <span className="text-muted-foreground">Данные о замерах недоступны</span>
        )}
      </div>
      <Link
        to={'/tests?' + params}
        className="rounded-sm font-medium text-link hover:underline focus-visible:underline"
      >
        Тесты варианта
      </Link>
    </div>
  );
}

export default function CatalogModelVariants({
  model,
}: {
  model: Pick<AiModel, 'id' | 'precisions' | 'quantizationMethod'>;
}) {
  const { id: modelId, precisions, quantizationMethod } = model;
  const weightsId = useId();
  const cacheId = useId();
  const [state, setState] = useState<{
    groups: VariantGroups;
    failed: number;
    testsAvailable: boolean;
  } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [weights, setWeights] = useState('');
  const [cache, setCache] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;

    Promise.allSettled([api.getBuilds(signal), api.getModelTests(modelId, signal)]).then(
      ([builds, tests]) => {
        if (signal.aborted) return;

        setState({
          groups: groupVariants(
            modelId,
            builds.status === 'fulfilled' ? builds.value : [],
            tests.status === 'fulfilled' ? tests.value : []
          ),
          failed: Number(builds.status === 'rejected') + Number(tests.status === 'rejected'),
          testsAvailable: tests.status === 'fulfilled',
        });
      }
    );

    return () => controller.abort();
  }, [modelId, attempt]);

  const declaredWeights = parseWeightVariants(precisions, quantizationMethod).filter(
    ({ precision }) => weightFormats.includes(precision)
  );
  const weightsOptions = [
    ...new Set([
      ...(state?.groups.keys() ?? []),
      ...declaredWeights.map(({ precision }) => precision),
    ]),
  ];
  const selectedWeights = weightsOptions.includes(weights) ? weights : weightsOptions[0];
  const cacheOptions = selectedWeights ? state?.groups.get(selectedWeights) : undefined;
  const selectedCache = cacheOptions?.has(cache) ? cache : cacheOptions?.keys().next().value;
  const variant = selectedCache ? cacheOptions?.get(selectedCache) : undefined;
  const methods = variant?.methods.size
    ? [...variant.methods]
    : declaredWeights.flatMap(({ precision, method }) =>
        precision === selectedWeights && method ? [method] : []
      );

  return (
    <section className="space-y-3 border-t border-border pt-3">
      <h3 className="text-sm font-semibold">Варианты модели</h3>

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
          Для модели нет данных о точности весов или сочетаниях с KV-кэшем.
        </p>
      )}

      {selectedWeights && (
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
              <Select
                value={selectedCache ?? ''}
                onValueChange={setCache}
                disabled={!selectedCache}
              >
                <SelectTrigger id={cacheId}>
                  <SelectValue placeholder="нет данных" />
                </SelectTrigger>
                <SelectContent>
                  {[...(cacheOptions?.keys() ?? [])].map((option) => (
                    <SelectItem key={option} value={option}>
                      {option}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          </div>
          {state?.failed === 0 && !selectedCache && (
            <p className="text-muted-foreground">
              Для этой точности весов в каталоге нет сборок или тестов с указанной точностью
              KV-кэша.
            </p>
          )}
          <dl className="space-y-1">
            <dt className="text-sm font-medium">Метод квантования</dt>
            <dd className="flex flex-wrap gap-1">
              {methods.length ? (
                methods.map((method) => (
                  <Badge key={method} variant="outline">
                    {method === 'NONE' ? 'Без квантования' : method}
                  </Badge>
                ))
              ) : (
                <span className="text-sm text-muted-foreground">нет данных</span>
              )}
            </dd>
          </dl>
          {variant && selectedCache && (
            <VariantMeasurements
              modelId={modelId}
              weightsPrecision={selectedWeights}
              kvPrecision={selectedCache}
              tests={variant.tests}
              available={state?.testsAvailable ?? false}
            />
          )}
        </>
      )}
    </section>
  );
}
