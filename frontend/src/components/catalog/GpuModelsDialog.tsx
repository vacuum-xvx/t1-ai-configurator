// «Какие модели потянет карта»: модели каталога и минимум карт (1, 2, 4, 8), на котором они
// помещаются в видеопамять. Проверка только по памяти – скорость не оценивается.
import { useEffect, useState } from 'react';
import { Check, Search } from 'lucide-react';
import { api, getApiError } from '@/api';
import type { CatalogRow, GpuModelFit } from '@/api-types';
import ModelLogo from '@/components/ModelLogo';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { InfoHint } from '@/components/ui/info-hint';
import { Input } from '@/components/ui/input';
import PaginationBar from '@/components/ui/pagination-bar';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';

const CARD_COUNTS = [1, 2, 4, 8];
const CONTEXTS = [4_096, 32_768, 131_072];
const SESSIONS = [1, 8, 32];
const OUTPUT_TOKENS = 512;
const PAGE_SIZE = 10;

const numberFormat = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 });

/** Точности весов, в которых карта считает: INT4 (AWQ, GPTQ) – в 16 битах, есть у всех. */
function weightOptions(gpu: CatalogRow) {
  const formats = (gpu.supportedPrecisions ?? '')
    .toUpperCase()
    .split(/[;,]/)
    .map((item) => item.trim());
  const sixteen = formats.includes('BF16') || !formats.includes('FP16') ? 'BF16' : 'FP16';
  return [sixteen, ...(formats.includes('FP8') ? ['FP8'] : []), 'INT4'];
}

function contextLabel(tokens: number) {
  return Math.round(tokens / 1024) + 'K';
}

/** Причина в одну строку для ячейки: полный текст бэкенда длинный. */
function shortReason(row: GpuModelFit, weights: string) {
  const reason = row.reason ?? '';
  if (reason.includes('точность весов')) return `нет весов ${weights}`;
  const limit = reason.match(/максимальный контекст модели \((\d+)/);
  if (limit) return `контекст модели ${contextLabel(Number(limit[1]))}`;
  return reason || 'не удалось проверить';
}

type Row = GpuModelFit & { group: 0 | 1 | 2 };

/** Сначала то, что помещается (меньше карт – выше), потом не влезает и в 8, потом нет весов. */
function sortRows(items: GpuModelFit[]): Row[] {
  return items
    .map((item) => ({
      ...item,
      group: (item.compatible ? 0 : item.reasonCode === 'MEMORY_NOT_FIT' ? 1 : 2) as Row['group'],
    }))
    .sort(
      (a, b) =>
        a.group - b.group ||
        (a.selectedGpuCount ?? 99) - (b.selectedGpuCount ?? 99) ||
        (a.requiredMemoryGb ?? 0) - (b.requiredMemoryGb ?? 0)
    );
}

export default function GpuModelsDialog({
  gpu,
  onClose,
}: {
  gpu: CatalogRow;
  onClose: () => void;
}) {
  const precisions = weightOptions(gpu);
  const [weights, setWeights] = useState(precisions[0]);
  const [context, setContext] = useState(CONTEXTS[0]);
  const [sessions, setSessions] = useState(SESSIONS[0]);
  const [state, setState] = useState<{
    key: string;
    rows?: Row[];
    error?: string;
  } | null>(null);

  // KV-кэш – в 16 битах, как держит движок без отдельного флага
  const kv = weights === 'FP16' ? 'FP16' : 'BF16';
  const key = [gpu.id, weights, context, sessions].join('/');

  useEffect(() => {
    const controller = new AbortController();
    api
      .getGpuModels(
        gpu.id,
        {
          cardsPerServer: CARD_COUNTS[CARD_COUNTS.length - 1],
          inputTokens: context - OUTPUT_TOKENS,
          outputTokens: OUTPUT_TOKENS,
          contextTokens: context,
          sessions,
          weightsPrecision: weights,
          kvPrecision: kv,
        },
        controller.signal
      )
      .then(
        (items) => setState({ key, rows: sortRows(items) }),
        (error: unknown) => {
          if (!controller.signal.aborted)
            setState({ key, error: getApiError(error).message || 'Не удалось проверить модели' });
        }
      );
    return () => controller.abort();
  }, [gpu.id, key, weights, kv, context, sessions]);

  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);

  const current = state?.key === key ? state : null;
  const rows = current?.rows ?? [];
  // Порядок тот же, что у всего списка: поиск только сужает его
  const needle = query.trim().toLowerCase();
  const filtered = needle
    ? rows.filter(({ modelName }) => modelName.toLowerCase().includes(needle))
    : rows;
  const currentPage = Math.min(page, Math.max(1, Math.ceil(filtered.length / PAGE_SIZE)));
  const pageRows = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const fitting = rows.filter(({ group }) => group === 0);
  const onOne = fitting.filter(({ selectedGpuCount }) => selectedGpuCount === 1).length;

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        aria-describedby={undefined}
        // Иначе фокус встаёт на «?» в заголовке и подсказка открывается сама
        onOpenAutoFocus={(event) => event.preventDefault()}
        className="max-h-[92vh] gap-5 overflow-y-auto [--dialog-pad:2rem] sm:max-w-4xl"
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            Какие модели потянет {gpu.name}
            <InfoHint label="Как считаем">
              Только по видеопамяти: веса, KV-кэш на выбранный контекст и число сессий, запас под
              служебное. Скорость здесь не проверяется – её покажет расчёт или тест на стенде.
              Модель делится между картами (tensor parallel), поэтому карт 1, 2, 4 или 8.
            </InfoHint>
          </DialogTitle>
          {current?.rows && (
            <p className="text-sm text-muted-foreground">
              На одной карте: {onOne} · до 8 карт: {fitting.length} из {rows.length}
            </p>
          )}
        </DialogHeader>

        <div className="flex flex-wrap items-center gap-x-6 gap-y-3 text-sm">
          <Choice
            label="Веса"
            value={weights}
            options={precisions.map((value) => [value, value])}
            onChange={(value) => {
              setWeights(value);
              setPage(1);
            }}
          />
          <Choice
            label="Контекст"
            value={String(context)}
            options={CONTEXTS.map((value) => [String(value), contextLabel(value)])}
            onChange={(value) => {
              setContext(Number(value));
              setPage(1);
            }}
          />
          <Choice
            label="Сессий"
            value={String(sessions)}
            options={SESSIONS.map((value) => [String(value), String(value)])}
            onChange={(value) => {
              setSessions(Number(value));
              setPage(1);
            }}
          />
          <div className="relative w-full sm:ml-auto sm:w-60">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              type="search"
              aria-label="Поиск модели"
              placeholder="Модель"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setPage(1);
              }}
              className="h-8 pl-8"
            />
          </div>
        </div>

        {current?.error ? (
          <p role="alert" className="text-sm text-destructive">
            {current.error}
          </p>
        ) : !current ? (
          <p role="status" className="py-8 text-center text-sm text-muted-foreground">
            Проверяем модели…
          </p>
        ) : !filtered.length ? (
          <p className="py-8 text-center text-sm text-muted-foreground">
            {rows.length ? 'Ничего не найдено' : 'В каталоге нет моделей'}
          </p>
        ) : (
          <>
            <div className="overflow-x-auto rounded-xl border border-border">
              <table className="w-full text-sm">
                <thead className="bg-muted/60 text-xs text-muted-foreground">
                  <tr>
                    <th scope="col" className="px-3 py-2 text-left font-medium">
                      Модель
                    </th>
                    <th scope="col" className="w-28 px-3 py-2 text-right font-medium">
                      Памяти, ГБ
                    </th>
                    {CARD_COUNTS.map((count) => (
                      <th
                        key={count}
                        scope="col"
                        className="w-16 px-2 py-2 text-center font-medium"
                      >
                        {count} GPU
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {pageRows.map((row) => (
                    <tr
                      key={row.modelId}
                      className={
                        'border-t border-border ' + (row.group ? 'text-muted-foreground' : '')
                      }
                    >
                      <th scope="row" className="px-3 py-2 text-left font-normal">
                        <span className="flex min-w-0 items-center gap-2">
                          <ModelLogo name={row.modelName} size={16} />
                          <span className="min-w-0 truncate" title={row.modelName}>
                            {row.modelName}
                          </span>
                        </span>
                      </th>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {row.group < 2 && row.requiredMemoryGb != null
                          ? numberFormat.format(row.requiredMemoryGb)
                          : '–'}
                      </td>
                      {row.group === 2 ? (
                        <td colSpan={CARD_COUNTS.length} className="px-2 py-2 text-center text-xs">
                          {shortReason(row, weights)}
                        </td>
                      ) : (
                        CARD_COUNTS.map((count) => {
                          const fits = row.group === 0 && count >= (row.selectedGpuCount ?? 99);
                          return (
                            <td key={count} className="px-2 py-2 text-center">
                              {fits ? (
                                <Check
                                  className="mx-auto size-4 text-emerald-600"
                                  aria-label={`помещается на ${count} GPU`}
                                />
                              ) : (
                                <span aria-label={`не помещается на ${count} GPU`}>·</span>
                              )}
                            </td>
                          );
                        })
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {filtered.length > PAGE_SIZE && (
              <PaginationBar
                page={currentPage}
                pageSize={PAGE_SIZE}
                total={filtered.length}
                onPageChange={setPage}
              />
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function Choice({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: [string, string][];
  onChange: (value: string) => void;
}) {
  return (
    <div className="flex items-center gap-2">
      <span className="text-muted-foreground">{label}</span>
      <ToggleGroup
        type="single"
        value={value}
        onValueChange={(next) => next && onChange(next)}
        aria-label={label}
        className="gap-1 bg-muted p-1"
      >
        {options.map(([optionValue, optionLabel]) => (
          <ToggleGroupItem
            key={optionValue}
            value={optionValue}
            className="h-7 rounded-md px-2.5 text-xs data-[state=on]:bg-background data-[state=on]:text-foreground data-[state=on]:shadow-xs"
          >
            {optionLabel}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </div>
  );
}
