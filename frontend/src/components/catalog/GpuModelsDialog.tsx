import { useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import { api, getApiError } from '@/api';
import type { CatalogRow, GpuModelFit, LoadProfile } from '@/api-types';
import LoadProfileSelect from '@/components/calculation/LoadProfileSelect';
import ModelLogo from '@/components/ModelLogo';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Field, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import PaginationBar from '@/components/ui/pagination-bar';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { loadProfiles } from '@/load-profiles';

const CARD_COUNTS = ['1', '2', '4', '8'];
const MAX_INTEGER = 2_147_483_647;
const PAGE_SIZE = 10;
const numberFormat = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 });

function gpuFormats(gpu: CatalogRow) {
  const formats = gpu.supportedPrecisions?.toUpperCase().split(/[;,/\s]+/) ?? [];
  const nativeFormats = ['BF16', 'FP16', 'FP8', 'INT8', 'FP4', 'NVFP4'].filter((format) =>
    formats.includes(format)
  );
  if (!nativeFormats.length) nativeFormats.push('BF16');

  const supports16Bit = nativeFormats.includes('BF16') || nativeFormats.includes('FP16');
  return {
    kv: nativeFormats,
    weights: supports16Bit ? [...nativeFormats, 'INT4'] : nativeFormats,
  };
}

function sortRows(items: GpuModelFit[]) {
  return [...items].sort(
    (a, b) =>
      Number(b.compatible) - Number(a.compatible) ||
      (a.selectedGpuCount ?? MAX_INTEGER) - (b.selectedGpuCount ?? MAX_INTEGER) ||
      (a.requiredMemoryGb ?? MAX_INTEGER) - (b.requiredMemoryGb ?? MAX_INTEGER) ||
      a.modelName.localeCompare(b.modelName)
  );
}

export default function GpuModelsDialog({
  gpu,
  onClose,
}: {
  gpu: CatalogRow;
  onClose: () => void;
}) {
  const formats = gpuFormats(gpu);
  const [draft, setDraft] = useState({
    cardsPerServer: '8',
    inputTokens: '3584',
    outputTokens: '512',
    sessions: '1',
    weightsPrecision: formats.weights[0],
    kvPrecision: formats.kv[0],
  });
  const [applied, setApplied] = useState(draft);
  const [profile, setProfile] = useState<LoadProfile>('MANUAL');
  const [state, setState] = useState<{ rows: GpuModelFit[] } | { error: string } | null>(null);
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);

  useEffect(() => {
    const controller = new AbortController();
    const inputTokens = Number(applied.inputTokens);
    const outputTokens = Number(applied.outputTokens);
    api
      .getGpuModels(
        gpu.id,
        {
          cardsPerServer: Number(applied.cardsPerServer),
          inputTokens,
          outputTokens,
          contextTokens: inputTokens + outputTokens,
          sessions: Number(applied.sessions),
          weightsPrecision: applied.weightsPrecision,
          kvPrecision: applied.kvPrecision,
        },
        controller.signal
      )
      .then(
        (items) => {
          if (!controller.signal.aborted) setState({ rows: sortRows(items) });
        },
        (error: unknown) => {
          if (!controller.signal.aborted) {
            setState({ error: getApiError(error).message || 'Не удалось проверить модели' });
          }
        }
      );
    return () => controller.abort();
  }, [gpu.id, applied]);

  const dirty = draft !== applied;
  const contextTooLong = Number(draft.inputTokens) + Number(draft.outputTokens) > MAX_INTEGER;
  const rows = state && 'rows' in state ? state.rows : [];
  const needle = query.trim().toLowerCase();
  const filtered = rows.filter(({ modelName }) => modelName.toLowerCase().includes(needle));
  const currentPage = Math.min(page, Math.max(1, Math.ceil(filtered.length / PAGE_SIZE)));
  const pageRows = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const fitting = rows.filter(({ compatible }) => compatible).length;

  function setOption(field: keyof typeof draft, value: string) {
    setDraft((previous) => ({ ...previous, [field]: value }));
  }

  function applyProfile(next: LoadProfile) {
    setProfile(next);
    const defaults = loadProfiles[next].defaults;
    if (defaults) {
      setDraft((previous) => ({
        ...previous,
        inputTokens: defaults.request,
        outputTokens: defaults.response,
        sessions: defaults.sessions,
      }));
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[92vh] gap-5 overflow-y-auto sm:max-w-4xl sm:[--dialog-pad:2rem]">
        <DialogHeader>
          <DialogTitle className="pr-6">Модели для {gpu.name}</DialogTitle>
          <DialogDescription>
            Вместимость показывает, хватает ли видеопамяти на веса и KV-кэш при заданной нагрузке.
            Скорость отклика и генерации оценивают в расчёте производительности или измеряют на
            стенде.
          </DialogDescription>
        </DialogHeader>

        <form
          className="grid gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (contextTooLong) return;
            setState(null);
            setApplied(draft === applied ? { ...draft } : draft);
            setPage(1);
          }}
        >
          <LoadProfileSelect value={profile} onChange={applyProfile} />
          <div className="grid grid-cols-2 items-end gap-3 sm:grid-cols-3">
            {(
              [
                ['inputTokens', 'Токенов в запросе'],
                ['outputTokens', 'Токенов в ответе'],
                ['sessions', profile === 'BATCH' ? 'Заданий на копию' : 'Сессий на копию'],
              ] as const
            ).map(([name, label]) => (
              <Field key={name}>
                <FieldLabel htmlFor={'gpu-models-' + name}>{label}</FieldLabel>
                <Input
                  id={'gpu-models-' + name}
                  type="number"
                  min={1}
                  max={MAX_INTEGER}
                  step={1}
                  required
                  value={draft[name]}
                  onChange={(event) => setOption(name, event.target.value)}
                />
              </Field>
            ))}
            <GpuModelOption
              id="gpu-models-cards"
              label="Доступно GPU"
              options={CARD_COUNTS}
              value={draft.cardsPerServer}
              onChange={(value) => setOption('cardsPerServer', value)}
            />
            <GpuModelOption
              id="gpu-models-weights"
              label="Формат весов"
              options={formats.weights}
              value={draft.weightsPrecision}
              onChange={(value) => setOption('weightsPrecision', value)}
            />
            <GpuModelOption
              id="gpu-models-kv"
              label="Формат KV-кэша"
              options={formats.kv}
              value={draft.kvPrecision}
              onChange={(value) => setOption('kvPrecision', value)}
            />
          </div>
          {contextTooLong && (
            <p role="alert" className="text-sm text-destructive-text">
              Сумма токенов запроса и ответа должна быть не больше{' '}
              {numberFormat.format(MAX_INTEGER)}.
            </p>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button type="submit" disabled={contextTooLong}>
              Проверить модели
            </Button>
            <div className="relative w-full sm:w-60">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                type="search"
                aria-label="Поиск моделей"
                placeholder="Название модели"
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setPage(1);
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') event.preventDefault();
                }}
                className="pl-8"
              />
            </div>
          </div>
        </form>

        {dirty ? (
          <p role="status" className="text-sm text-muted-foreground">
            Нажмите «Проверить модели», чтобы применить новые параметры.
          </p>
        ) : !state ? (
          <p role="status" className="text-sm text-muted-foreground">
            Проверяем модели…
          </p>
        ) : 'error' in state ? (
          <p role="alert" className="text-sm text-destructive-text">
            {state.error}
          </p>
        ) : (
          <>
            <p role="status" className="text-sm text-muted-foreground">
              Помещаются по памяти на {applied.cardsPerServer} GPU или меньше: {fitting} из{' '}
              {rows.length}
            </p>
            {!filtered.length ? (
              <p className="py-4 text-center text-sm text-muted-foreground">
                {rows.length ? 'Ничего не найдено' : 'В каталоге нет моделей'}
              </p>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-border">
                <table className="w-full min-w-[540px] text-sm">
                  <thead className="bg-muted/60 text-xs text-muted-foreground">
                    <tr>
                      <th scope="col" className="px-3 py-2 text-left font-medium">
                        Модель
                      </th>
                      <th scope="col" className="px-3 py-2 text-center font-medium">
                        Минимум GPU
                      </th>
                      <th scope="col" className="px-3 py-2 text-right font-medium">
                        Нужно / доступно, ГБ
                      </th>
                      <th scope="col" className="px-3 py-2 text-left font-medium">
                        Вердикт
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {pageRows.map((row) => (
                      <tr key={row.modelId} className="border-t border-border">
                        <th scope="row" className="px-3 py-2 text-left font-medium">
                          <span className="flex items-center gap-2 [overflow-wrap:anywhere]">
                            <ModelLogo name={row.modelName} size={16} />
                            {row.modelName}
                          </span>
                        </th>
                        <td className="px-3 py-2 text-center tabular-nums">
                          {row.compatible && row.selectedGpuCount != null
                            ? row.selectedGpuCount
                            : '—'}
                        </td>
                        <td className="px-3 py-2 text-right whitespace-nowrap tabular-nums">
                          {row.requiredMemoryGb == null || row.availableMemoryGb == null
                            ? 'Нет данных'
                            : numberFormat.format(row.requiredMemoryGb) +
                              ' / ' +
                              numberFormat.format(row.availableMemoryGb)}
                        </td>
                        <td className="px-3 py-2">
                          {row.compatible ? (
                            <Badge variant="success">Помещается по памяти</Badge>
                          ) : (
                            <>
                              <span className="font-medium first-letter:uppercase">
                                {row.verdict || 'Не удалось проверить'}
                              </span>
                              {row.reason && (
                                <p className="mt-0.5 text-xs text-muted-foreground">{row.reason}</p>
                              )}
                            </>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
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

function GpuModelOption({
  id,
  label,
  options,
  value,
  onChange,
}: {
  id: string;
  label: string;
  options: string[];
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger id={id} className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option} value={option}>
              {option}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Field>
  );
}
