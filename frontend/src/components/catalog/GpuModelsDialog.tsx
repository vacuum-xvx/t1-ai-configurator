// «Какие модели потянет карта / сборка»: модели каталога, раскладка VRAM (веса + KV-кэш)
// и оценка скорости. Проверка гарантирует достаточность видеопамяти; TTFT/TPOT — расчётная оценка.
import { useEffect, useMemo, useState } from 'react';
import { Check, Search } from 'lucide-react';
import { api, getApiError } from '@/api';
import type { GpuModelFit, LoadProfile } from '@/api-types';
import LoadProfileSelect from '@/components/calculation/LoadProfileSelect';
import { loadProfiles } from '@/load-profiles';
import ModelLogo from '@/components/ModelLogo';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { InfoHint } from '@/components/ui/info-hint';
import { Input } from '@/components/ui/input';
import PaginationBar from '@/components/ui/pagination-bar';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

const CARD_COUNTS = [1, 2, 4, 8];
const MAX_TOKENS = 1_000_000;

/** Нагрузка для проверки: профили те же, что в форме расчёта (Chat, RAG, Batch) или свои числа. */
type Load = { request: number; response: number; sessions: number };

function profileLoad(profile: Exclude<LoadProfile, 'MANUAL'>): Load {
  const { request, response, sessions } = loadProfiles[profile].defaults;
  return { request: Number(request), response: Number(response), sessions: Number(sessions) };
}
const PAGE_SIZE = 10;

const intFormat = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 });
const gbFormat = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 });

export type GpuModelsTarget = {
  id: number;
  name: string;
  supportedPrecisions?: string | null;
  vramGb?: number | null;
};

export interface GpuModelsPanelProps {
  gpu: GpuModelsTarget;
  /** Если задано, открывает режим сборки (подбор моделей под конкретное число карт). */
  cardsPerServer?: number;
  platformName?: string;
  initialWeightsPrecision?: string;
  initialContext?: number;
  initialSessions?: number;
  /** Показывать собственный заголовок внутри панели (для встроенного режима на странице). */
  showHeader?: boolean;
  onSelectModel?: (modelId: number, weightsPrecision: string) => void;
  onClose?: () => void;
}

type BuildSortKey = 'largest' | 'fastest' | 'lightest';

/**
 * Точности весов – по тому, что умеет карта (модель в каждой строке своя: нет таких весов –
 * строка помечается «нет весов»). INT4 (AWQ, GPTQ) считается в 16 битах – есть у всех.
 */
function weightOptions(gpu: GpuModelsTarget) {
  const formats = (gpu.supportedPrecisions ?? '')
    .toUpperCase()
    .split(/[;,/\s]+/)
    .map((item) => item.trim())
    .filter(Boolean);
  const sixteen = formats.includes('BF16') || !formats.includes('FP16') ? 'BF16' : 'FP16';
  const native = ['FP8', 'INT8', 'FP4', 'NVFP4'].filter((format) => formats.includes(format));
  return [sixteen, ...native, 'INT4'];
}

function contextLabel(tokens: number) {
  if (tokens < 1024) return String(tokens);
  const k = tokens / 1024;
  return (Number.isInteger(k) ? k : Math.round(k * 10) / 10) + 'K';
}

/** Причина в одну строку для ячейки: полный текст бэкенда длинный. */
function shortReason(row: GpuModelFit, weights: string) {
  const reason = row.reason ?? '';
  if (reason.includes('точность весов')) return `нет весов ${weights}`;
  const limit = reason.match(/максимальный контекст модели \((\d+)/);
  if (limit) return `контекст модели ${contextLabel(Number(limit[1]))}`;
  if (row.reasonCode === 'MEMORY_NOT_FIT' && row.missingMemoryGb != null) {
    return `не хватает ${gbFormat.format(row.missingMemoryGb)} ГБ`;
  }
  return reason || 'не удалось проверить';
}

type Row = GpuModelFit & { group: 0 | 1 | 2 };

/** Сначала то, что помещается (меньше карт – выше), потом не влезает, потом нет весов/контекста. */
function sortCatalogRows(items: GpuModelFit[]): Row[] {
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

function sortBuildRows(items: GpuModelFit[], sortBy: BuildSortKey): Row[] {
  const rows: Row[] = items.map((item) => ({
    ...item,
    group: (item.compatible ? 0 : item.reasonCode === 'MEMORY_NOT_FIT' ? 1 : 2) as Row['group'],
  }));
  return rows.sort((a, b) => {
    if (a.group !== b.group) return a.group - b.group;
    if (sortBy === 'fastest') {
      return (
        (a.tpotMs ?? Number.POSITIVE_INFINITY) - (b.tpotMs ?? Number.POSITIVE_INFINITY) ||
        (a.ttftMs ?? Number.POSITIVE_INFINITY) - (b.ttftMs ?? Number.POSITIVE_INFINITY) ||
        (b.weightsGb ?? b.requiredMemoryGb ?? 0) - (a.weightsGb ?? a.requiredMemoryGb ?? 0)
      );
    }
    if (sortBy === 'lightest') {
      return (
        (a.requiredMemoryGb ?? Number.POSITIVE_INFINITY) -
          (b.requiredMemoryGb ?? Number.POSITIVE_INFINITY) ||
        (a.selectedGpuCount ?? 99) - (b.selectedGpuCount ?? 99)
      );
    }
    // 'largest' — самые мощные из помещающихся первыми
    return (
      (b.weightsGb ?? b.requiredMemoryGb ?? 0) - (a.weightsGb ?? a.requiredMemoryGb ?? 0) ||
      (a.tpotMs ?? Number.POSITIVE_INFINITY) - (b.tpotMs ?? Number.POSITIVE_INFINITY)
    );
  });
}

function VramBar({ row, fallbackAvailableGb }: { row: Row; fallbackAvailableGb?: number | null }) {
  const required = row.requiredMemoryGb;
  const available = row.availableMemoryGb ?? fallbackAvailableGb;
  if (row.group === 2 || required == null) {
    return <span className="text-muted-foreground">–</span>;
  }
  const weights = row.weightsGb ?? 0;
  const kv = row.kvCacheGb ?? 0;
  const scale = Math.max(available ?? 0, required, 1);
  const weightsPct = Math.min(100, (weights / scale) * 100);
  const kvPct = Math.min(100 - weightsPct, (kv / scale) * 100);
  const other = Math.max(0, required - weights - kv);
  const otherPct = Math.min(100 - weightsPct - kvPct, (other / scale) * 100);
  const fits = row.compatible;

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <div className="min-w-36 space-y-1">
          <div className="flex items-baseline justify-between gap-2 text-xs tabular-nums">
            <span className={fits ? 'font-medium text-foreground' : 'font-medium text-rose-600'}>
              {gbFormat.format(required)} ГБ
            </span>
            {available != null && (
              <span className="text-muted-foreground">из {gbFormat.format(available)} ГБ</span>
            )}
          </div>
          <div
            className="flex h-2 w-full overflow-hidden rounded-full bg-muted"
            aria-label={`Память ${gbFormat.format(required)} из ${available != null ? gbFormat.format(available) : '?'} ГБ`}
          >
            <div
              style={{ width: `${weightsPct}%` }}
              className={fits ? 'bg-primary' : 'bg-rose-500'}
            />
            <div style={{ width: `${kvPct}%` }} className={fits ? 'bg-sky-400' : 'bg-rose-300'} />
            {otherPct > 0.5 && (
              <div
                style={{ width: `${otherPct}%` }}
                className={fits ? 'bg-slate-300 dark:bg-slate-600' : 'bg-rose-200'}
              />
            )}
          </div>
        </div>
      </TooltipTrigger>
      <TooltipContent side="top" className="text-xs">
        <div className="space-y-0.5 tabular-nums">
          {row.weightsGb != null && <div>Веса: {gbFormat.format(row.weightsGb)} ГБ</div>}
          {row.kvCacheGb != null && <div>KV-кэш: {gbFormat.format(row.kvCacheGb)} ГБ</div>}
          {other > 0.05 && <div>Запас/активации: {gbFormat.format(other)} ГБ</div>}
          {row.selectedGpuCount != null && row.compatible && (
            <div>Минимум карт (TP): {row.selectedGpuCount}</div>
          )}
        </div>
      </TooltipContent>
    </Tooltip>
  );
}

export function GpuModelsPanel({
  gpu,
  cardsPerServer,
  platformName,
  initialWeightsPrecision,
  initialContext,
  initialSessions,
  showHeader = false,
  onSelectModel,
  onClose,
}: GpuModelsPanelProps) {
  const buildMode = cardsPerServer != null && cardsPerServer > 0;
  const precisions = weightOptions(gpu);
  const initialWeight =
    initialWeightsPrecision && precisions.includes(initialWeightsPrecision.toUpperCase())
      ? initialWeightsPrecision.toUpperCase()
      : precisions[0];

  // Пришли из расчёта – берём его нагрузку как «Ручной», иначе типовой чат
  const fromCalculation = Boolean(initialContext && initialContext >= 64);
  const [weights, setWeights] = useState(initialWeight);
  const [profile, setProfile] = useState<LoadProfile>(fromCalculation ? 'MANUAL' : 'CHAT');
  const [load, setLoad] = useState<Load>(() => {
    if (!fromCalculation) return profileLoad('CHAT');
    const response = Math.min(512, Math.max(1, Math.floor(initialContext! / 4)));
    return {
      request: initialContext! - response,
      response,
      sessions: initialSessions && initialSessions >= 1 ? initialSessions : 1,
    };
  });
  const context = load.request + load.response;
  const sessions = load.sessions;
  const [onlyCompatible, setOnlyCompatible] = useState(buildMode);
  const [sortBy, setSortBy] = useState<BuildSortKey>('largest');
  const [state, setState] = useState<{
    key: string;
    items?: GpuModelFit[];
    error?: string;
  } | null>(null);

  // KV-кэш – в 16 битах, как держит движок без отдельного флага
  const kv = weights === 'FP16' ? 'FP16' : 'BF16';
  const requestCards = buildMode ? cardsPerServer : CARD_COUNTS[CARD_COUNTS.length - 1];
  const key = [gpu.id, requestCards, weights, load.request, load.response, sessions].join('/');

  useEffect(() => {
    const controller = new AbortController();
    const outputTokens = load.response;
    const inputTokens = load.request;
    api
      .getGpuModels(
        gpu.id,
        {
          cardsPerServer: requestCards,
          inputTokens,
          outputTokens,
          contextTokens: context,
          sessions,
          weightsPrecision: weights,
          kvPrecision: kv,
        },
        controller.signal
      )
      .then(
        (items) => setState({ key, items }),
        (error: unknown) => {
          if (!controller.signal.aborted)
            setState({ key, error: getApiError(error).message || 'Не удалось проверить модели' });
        }
      );
    return () => controller.abort();
  }, [gpu.id, requestCards, key, weights, kv, context, sessions, load]);

  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);

  const current = state?.key === key ? state : null;
  const currentItems = current?.items;
  const sortedRows = useMemo(() => {
    if (!currentItems) return [];
    return buildMode ? sortBuildRows(currentItems, sortBy) : sortCatalogRows(currentItems);
  }, [buildMode, currentItems, sortBy]);

  const needle = query.trim().toLowerCase();
  const filtered = useMemo(() => {
    return sortedRows.filter((row) => {
      if (buildMode && onlyCompatible && !row.compatible) return false;
      if (needle && !row.modelName.toLowerCase().includes(needle)) return false;
      return true;
    });
  }, [buildMode, needle, onlyCompatible, sortedRows]);

  const currentPage = Math.min(page, Math.max(1, Math.ceil(filtered.length / PAGE_SIZE)));
  const pageRows = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const fitting = sortedRows.filter(({ group }) => group === 0);
  const onOne = fitting.filter(({ selectedGpuCount }) => selectedGpuCount === 1).length;
  const totalVramGb = gpu.vramGb != null && buildMode ? gpu.vramGb * cardsPerServer : null;

  const summaryText = buildMode
    ? [
        platformName,
        totalVramGb != null ? `${intFormat.format(totalVramGb)} ГБ VRAM суммарно` : null,
        current?.items ? `Помещается: ${fitting.length} из ${sortedRows.length}` : null,
      ]
        .filter(Boolean)
        .join(' · ')
    : current?.items
      ? `На одной карте: ${onOne} · до 8 карт: ${fitting.length} из ${sortedRows.length}`
      : '';

  return (
    <div className="flex flex-col gap-4">
      {showHeader && (
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="flex flex-wrap items-center gap-2 text-lg font-semibold">
              {buildMode
                ? `Какие модели потянет ${cardsPerServer} × ${gpu.name}`
                : `Какие модели потянет ${gpu.name}`}
              <InfoHint label="Как считаем">
                Проверка гарантирует достаточность видеопамяти (веса + KV-кэш + запас). Оценка TTFT
                и TPOT расчётная — целевые SLA проверяются полным расчётом или тестом на стенде.
              </InfoHint>
            </h2>
            {summaryText && <p className="mt-1 text-sm text-muted-foreground">{summaryText}</p>}
          </div>
        </div>
      )}

      {/* Что проверяем: нагрузка и точность – подписанными группами, а не одной строкой */}
      <div className="grid gap-5 rounded-xl bg-muted/40 p-4 text-sm sm:grid-cols-[minmax(0,1fr)_auto]">
        <div className="grid gap-2">
          <span className="text-xs font-medium text-muted-foreground">Нагрузка</span>
          <LoadProfileSelect
            value={profile}
            onChange={(next) => {
              setProfile(next);
              if (next !== 'MANUAL') setLoad(profileLoad(next));
              setPage(1);
            }}
          />
          {profile === 'MANUAL' ? (
            <div className="flex flex-wrap items-center gap-3">
              {(
                [
                  ['request', 'Запрос'],
                  ['response', 'Ответ'],
                  ['sessions', 'Сессий'],
                ] as const
              ).map(([name, label]) => (
                <label key={name} className="flex items-center gap-1.5 text-muted-foreground">
                  {label}
                  <Input
                    type="number"
                    min={1}
                    max={MAX_TOKENS}
                    value={load[name]}
                    onChange={(event) => {
                      const value = Math.min(
                        MAX_TOKENS,
                        Math.max(1, Number(event.target.value) || 1)
                      );
                      setLoad((current) => ({ ...current, [name]: value }));
                      setPage(1);
                    }}
                    className="h-8 w-24"
                  />
                </label>
              ))}
            </div>
          ) : (
            <span className="text-muted-foreground">
              {intFormat.format(load.request)} + {intFormat.format(load.response)} ток. · {sessions}{' '}
              сессий
            </span>
          )}
        </div>
        <Choice
          label="Точность весов"
          value={weights}
          options={precisions.map((value) => [value, value])}
          onChange={(value) => {
            setWeights(value);
            setPage(1);
          }}
        />
      </div>

      {/* Как показать: поиск слева, отбор и порядок справа */}
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <div className="relative w-full sm:w-64">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            type="search"
            aria-label="Поиск модели"
            placeholder="Поиск модели…"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setPage(1);
            }}
            className="h-9 pl-8"
          />
        </div>
        {buildMode && (
          <div className="flex flex-wrap items-center gap-3 sm:ml-auto">
            <label className="flex cursor-pointer items-center gap-2">
              <Checkbox
                checked={onlyCompatible}
                onCheckedChange={(checked) => {
                  setOnlyCompatible(checked === true);
                  setPage(1);
                }}
              />
              Только подходящие
            </label>
            <Select
              value={sortBy}
              onValueChange={(value) => {
                setSortBy(value as BuildSortKey);
                setPage(1);
              }}
            >
              <SelectTrigger className="h-9 w-44" aria-label="Сортировка моделей">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="largest">Крупнее сначала</SelectItem>
                <SelectItem value="fastest">Быстрее (TPOT)</SelectItem>
                <SelectItem value="lightest">Меньше VRAM</SelectItem>
              </SelectContent>
            </Select>
          </div>
        )}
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
          {sortedRows.length
            ? onlyCompatible && !fitting.length
              ? 'В выбранной точности ни одна модель не помещается. Попробуйте FP8 / INT4 или снимите фильтр.'
              : 'Ничего не найдено'
            : 'В каталоге нет моделей'}
        </p>
      ) : buildMode ? (
        <>
          <div className="overflow-x-auto rounded-xl border border-border">
            <table className="w-full text-sm">
              <thead className="bg-muted/60 text-xs text-muted-foreground">
                <tr>
                  <th scope="col" className="px-3 py-2 text-left font-medium">
                    Модель
                  </th>
                  <th scope="col" className="px-3 py-2 text-left font-medium">
                    <span className="inline-flex items-center gap-1">
                      VRAM (веса + KV)
                      <InfoHint label="Цвета полосы">
                        Синий – сама модель (веса), голубой – память под диалоги (KV-кэш), серый –
                        свободный запас карты.
                      </InfoHint>
                    </span>
                  </th>
                  <th scope="col" className="px-3 py-2 text-right font-medium whitespace-nowrap">
                    <span className="inline-flex items-center gap-1">
                      TTFT / TPOT
                      <InfoHint label="Откуда скорость">
                        Быстрая оценка по формуле: скорость памяти и вычислений карты, без поправки
                        по тестам. «Выбрать» сразу запустит полный расчёт этой модели – в нём
                        прогноз уточняется замерами со стендов.
                      </InfoHint>
                    </span>
                  </th>
                  {onSelectModel && (
                    <th scope="col" className="w-28 px-3 py-2 text-right font-medium">
                      <span className="sr-only">Действие</span>
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {pageRows.map((row) => (
                  <tr
                    key={row.modelId}
                    className={
                      'border-t border-border transition-colors hover:bg-muted/30 ' +
                      (row.group ? 'text-muted-foreground' : '')
                    }
                  >
                    <th scope="row" className="px-3 py-2.5 text-left font-normal">
                      <div className="flex min-w-0 items-center gap-2">
                        <ModelLogo name={row.modelName} size={18} />
                        <div className="min-w-0">
                          <span
                            className="block truncate font-medium text-foreground"
                            title={row.modelName}
                          >
                            {row.modelName}
                          </span>
                          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs">
                            {row.compatible ? (
                              <Badge
                                variant="outline"
                                className="h-5 border-emerald-200 bg-emerald-50 px-1.5 text-[11px] font-medium text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                              >
                                Помещается
                                {row.selectedGpuCount != null
                                  ? ` · ${row.selectedGpuCount} GPU`
                                  : ''}
                              </Badge>
                            ) : (
                              <span className="text-muted-foreground">
                                {shortReason(row, weights)}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </th>
                    <td className="px-3 py-2.5">
                      <VramBar row={row} fallbackAvailableGb={totalVramGb} />
                    </td>
                    <td className="px-3 py-2.5 text-right whitespace-nowrap tabular-nums">
                      {row.ttftMs != null || row.tpotMs != null ? (
                        <span className="inline-flex flex-col items-end">
                          <span>
                            {row.ttftMs != null ? `${intFormat.format(row.ttftMs)} мс` : '–'}
                            {' / '}
                            {row.tpotMs != null ? `${gbFormat.format(row.tpotMs)} мс` : '–'}
                          </span>
                          <span className="text-[11px] text-muted-foreground">
                            {row.performanceStatus === 'оценка' || !row.performanceStatus
                              ? 'по формуле'
                              : row.performanceStatus}
                          </span>
                        </span>
                      ) : (
                        <span className="text-muted-foreground">–</span>
                      )}
                    </td>
                    {onSelectModel && (
                      <td className="px-3 py-2.5 text-right">
                        <Button
                          type="button"
                          size="sm"
                          variant={row.compatible ? 'outline' : 'ghost'}
                          onClick={() => {
                            onSelectModel(row.modelId, weights);
                            onClose?.();
                          }}
                        >
                          Выбрать
                        </Button>
                      </td>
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
                    <th key={count} scope="col" className="w-16 px-2 py-2 text-center font-medium">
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
                      'border-t border-border transition-colors hover:bg-muted/30 ' +
                      (row.group ? 'text-muted-foreground' : '')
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
                        ? intFormat.format(row.requiredMemoryGb)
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
    </div>
  );
}

export default function GpuModelsDialog({
  gpu,
  cardsPerServer,
  platformName,
  initialWeightsPrecision,
  initialContext,
  initialSessions,
  onSelectModel,
  onClose,
}: Omit<GpuModelsPanelProps, 'showHeader'> & { onClose: () => void }) {
  const buildMode = cardsPerServer != null && cardsPerServer > 0;
  const totalVramGb = gpu.vramGb != null && buildMode ? gpu.vramGb * cardsPerServer : null;

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        aria-describedby={undefined}
        // Иначе фокус встаёт на «?» в заголовке и подсказка открывается сама
        onOpenAutoFocus={(event) => event.preventDefault()}
        size="lg"
      >
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-2">
            {buildMode
              ? `Какие модели потянет ${cardsPerServer} × ${gpu.name}`
              : `Какие модели потянет ${gpu.name}`}
            <InfoHint label="Как считаем">
              Только по видеопамяти: веса, KV-кэш на выбранный контекст и число сессий, запас под
              служебное. Оценка TTFT и TPOT расчётная — достижение целевых SLA требует полного
              расчёта или проверки на стенде.
              {!buildMode &&
                ' Модель делится между картами (tensor parallel), поэтому карт 1, 2, 4 или 8.'}
            </InfoHint>
          </DialogTitle>
          {buildMode && (platformName || totalVramGb != null) && (
            <p className="text-sm text-muted-foreground">
              {[
                platformName,
                totalVramGb != null ? `${intFormat.format(totalVramGb)} ГБ VRAM суммарно` : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          )}
        </DialogHeader>

        <GpuModelsPanel
          gpu={gpu}
          cardsPerServer={cardsPerServer}
          platformName={platformName}
          initialWeightsPrecision={initialWeightsPrecision}
          initialContext={initialContext}
          initialSessions={initialSessions}
          onSelectModel={onSelectModel}
          onClose={onClose}
        />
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
    <div className="grid content-start gap-2 self-start">
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
      <ToggleGroup
        type="single"
        value={value}
        onValueChange={(next) => next && onChange(next)}
        aria-label={label}
        className="w-fit gap-1 bg-muted p-1"
      >
        {options.map(([optionValue, optionLabel]) => (
          <ToggleGroupItem
            key={optionValue}
            value={optionValue}
            className="h-8 rounded-md px-3 text-sm data-[state=on]:bg-background data-[state=on]:text-foreground data-[state=on]:shadow-xs"
          >
            {optionLabel}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </div>
  );
}
