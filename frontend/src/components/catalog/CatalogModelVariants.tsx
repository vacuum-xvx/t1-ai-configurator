// Карточка модели в каталоге: сколько она весит в каждой точности и на чём её уже мерили.
// Раньше тут были выпадающие списки «точность весов / KV-кэша» без цифр – пользы ноль.
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { api } from '@/api';
import type { AiModel, BenchmarkTest } from '@/api-types';
import { isMeasuredTestSource, normalizeTestPrecision } from '@/components/tests/testFields';
import { parseWeightVariants, precisionChoices } from '@/lib/weightVariants';
import { Button } from '@/components/ui/button';

const BYTES: Record<string, number> = {
  FP32: 4,
  BF16: 2,
  FP16: 2,
  FP8: 1,
  INT8: 1,
  INT4: 0.5,
  FP4: 0.5,
};

const number = (value: number, digits = 0) =>
  value.toLocaleString('ru-RU', { maximumFractionDigits: digits });

interface MeasuredGroup {
  key: string;
  gpu: string;
  precision: string;
  real: number;
  simulated: number;
  bestTtft: number | null;
  bestTpot: number | null;
}

/** Замеры по «карта × число карт × точность»: где модель уже проверяли и с какой скоростью. */
function groupTests(tests: BenchmarkTest[]): MeasuredGroup[] {
  const groups = new Map<string, MeasuredGroup>();
  for (const test of tests) {
    const gpu =
      (test.gpuCount && test.gpuCount > 1 ? test.gpuCount + ' × ' : '') + (test.gpuName ?? 'GPU');
    const weights = normalizeTestPrecision(test.weightsPrecision) ?? '?';
    const kv = normalizeTestPrecision(test.kvPrecision);
    const precision = kv && kv !== weights ? weights + ', KV ' + kv : weights;
    const key = gpu + '|' + precision;
    const group = groups.get(key) ?? {
      key,
      gpu,
      precision,
      real: 0,
      simulated: 0,
      bestTtft: null,
      bestTpot: null,
    };
    if (isMeasuredTestSource(test.sourceType)) {
      group.real += 1;
      // Лучшие цифры – только по реальным замерам
      if (test.ttftP99Ms != null)
        group.bestTtft = Math.min(group.bestTtft ?? Infinity, test.ttftP99Ms);
      if (test.tpotP99Ms != null)
        group.bestTpot = Math.min(group.bestTpot ?? Infinity, test.tpotP99Ms);
    } else {
      group.simulated += 1;
    }
    groups.set(key, group);
  }
  return [...groups.values()].sort((a, b) => b.real - a.real || a.gpu.localeCompare(b.gpu));
}

export default function CatalogModelVariants({
  model,
}: {
  model: Pick<
    AiModel,
    | 'id'
    | 'precisions'
    | 'quantizationMethod'
    | 'paramsMrd'
    | 'layersCount'
    | 'kvHeads'
    | 'headSize'
    | 'maxContextTokens'
  >;
}) {
  const [tests, setTests] = useState<{ modelId: number; items: BenchmarkTest[] } | 'error' | null>(
    null
  );
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    api.getModelTests(model.id, controller.signal).then(
      (items) => setTests({ modelId: model.id, items }),
      () => !controller.signal.aborted && setTests('error')
    );
    return () => controller.abort();
  }, [model.id, attempt]);

  // Варианты весов из каталога; FP8 из 16-битных движок делает сам при запуске
  const variants = parseWeightVariants(model.precisions, model.quantizationMethod);
  const choices = precisionChoices(variants);
  const params = model.paramsMrd ?? null;
  const kvPerThousandMb =
    model.layersCount && model.kvHeads && model.headSize
      ? (2 * model.layersCount * model.kvHeads * model.headSize * 2 * 1000) / 1e6
      : null;
  const loaded = tests && tests !== 'error' && tests.modelId === model.id ? tests.items : null;
  const measured = loaded ? groupTests(loaded) : [];

  return (
    <div className="grid gap-5 border-t border-border pt-3">
      <section className="grid gap-2">
        <h3 className="text-sm font-semibold">Сколько весит</h3>
        {choices.length === 0 || params == null ? (
          <p className="text-sm text-muted-foreground">
            Нет данных: укажите в каталоге число параметров и варианты весов.
          </p>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-foreground text-left text-xs font-semibold text-link">
                <th className="py-1.5 pr-2">Точность весов</th>
                <th className="py-1.5 pr-2 text-right">Веса, ГБ</th>
                <th className="py-1.5">Откуда</th>
              </tr>
            </thead>
            <tbody>
              {choices.map(({ value, label }) => {
                const bytes = BYTES[value];
                const declared = variants.some(({ precision }) => precision === value);
                return (
                  <tr key={value} className="border-b border-border">
                    <td className="py-1.5 pr-2 font-medium">{label}</td>
                    <td className="py-1.5 pr-2 text-right tabular-nums">
                      {bytes ? number(params * bytes, params * bytes < 10 ? 1 : 0) : '–'}
                    </td>
                    <td className="py-1.5 text-muted-foreground">
                      {declared ? 'веса в каталоге' : 'движок сделает при запуске'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        <p className="text-xs text-muted-foreground">
          {[
            kvPerThousandMb != null &&
              'KV-кэш: ' +
                number(kvPerThousandMb, kvPerThousandMb < 10 ? 1 : 0) +
                ' МБ на 1 000 токенов в 16 битах, вдвое меньше в FP8',
            model.maxContextTokens && 'контекст до ' + number(model.maxContextTokens) + ' токенов',
          ]
            .filter(Boolean)
            .join(' · ') || 'Архитектура не указана – KV-кэш не посчитать.'}
        </p>
      </section>

      <section className="grid gap-2">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold">Где уже мерили</h3>
          <Link
            to={'/tests?' + new URLSearchParams({ modelId: String(model.id) })}
            className="text-sm font-medium text-link hover:underline"
          >
            Все тесты модели
          </Link>
        </div>
        {tests === 'error' ? (
          <div className="flex items-center gap-2 text-sm">
            <span className="text-destructive-text">Не удалось загрузить тесты.</span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setTests(null);
                setAttempt((value) => value + 1);
              }}
            >
              Повторить
            </Button>
          </div>
        ) : !loaded ? (
          <p role="status" className="text-sm text-muted-foreground">
            Загружаем тесты…
          </p>
        ) : measured.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Тестов пока нет. Запустите тест на стенде – скорость в расчёте станет точнее.
          </p>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-foreground text-left text-xs font-semibold text-link">
                <th className="py-1.5 pr-2">Карты</th>
                <th className="py-1.5 pr-2">Точность</th>
                <th className="py-1.5 pr-2 text-right">Замеров</th>
                <th className="py-1.5 text-right">Лучшие TTFT / TPOT p99</th>
              </tr>
            </thead>
            <tbody>
              {measured.map((group) => (
                <tr key={group.key} className="border-b border-border align-top">
                  <td className="py-1.5 pr-2 font-medium">{group.gpu}</td>
                  <td className="py-1.5 pr-2">{group.precision}</td>
                  <td className="py-1.5 pr-2 text-right tabular-nums">
                    {group.real}
                    {group.simulated > 0 && (
                      <span className="block text-xs text-muted-foreground">
                        + {group.simulated} симул.
                      </span>
                    )}
                  </td>
                  <td className="py-1.5 text-right whitespace-nowrap tabular-nums">
                    {group.bestTtft != null && group.bestTpot != null
                      ? number(group.bestTtft) + ' / ' + number(group.bestTpot, 1) + ' мс'
                      : '–'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
