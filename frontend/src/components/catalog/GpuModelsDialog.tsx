// «Какие модели потянет карта / сборка»: модели каталога, раскладка VRAM (веса + KV-кэш)
// и оценка скорости. Оцениваем расход видеопамяти; TTFT/TPOT – расчётная оценка.
import { useEffect, useMemo, useState } from 'react';
import { Check, Search } from 'lucide-react';
import { api, getApiError } from '@/api';
import type { GpuModelFit, LoadProfile, Stand } from '@/api-types';
import LoadProfileSelect from '@/components/calculation/LoadProfileSelect';
import type { CalculationForm } from '@/calculation-form';
import { loadProfiles, type LoadProfileDefaults } from '@/load-profiles';
import ModelLogo from '@/components/ModelLogo';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { InfoHint } from '@/components/ui/info-hint';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import StandRunJobDialog from '@/components/stands/StandRunJobDialog';
import { useIsDemo } from '@/lib/role';
import {
  offloadBlockReason,
  offloadEstimate,
  standRamFits,
  standRamLabel,
  useOffloadStands,
} from '@/lib/offload';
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
  ramGb?: number | null;
  initialWeightsPrecision?: string;
  initialRequest?: number;
  initialResponse?: number;
  initialSessions?: number;
  /** Показывать собственный заголовок внутри панели (для встроенного режима на странице). */
  showHeader?: boolean;
  onSelectModel?: (
    modelId: number,
    weightsPrecision: string,
    values: Partial<LoadProfileDefaults> &
      Pick<CalculationForm, 'load_profile' | 'request' | 'response' | 'sessions'>
  ) => void;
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

function noWeights(row: GpuModelFit) {
  return (
    row.reasonCode === 'MODEL_WEIGHTS_UNAVAILABLE' ||
    row.reason?.startsWith('Модель не поддерживает точность весов') === true
  );
}

function rejectionSummary(rows: Row[], weights: string) {
  const counts = new Map<string, number>();
  for (const row of rows) {
    const reason = noWeights(row)
      ? 'нет весов ' + weights + ' в каталоге'
      : row.reasonCode === 'MEMORY_NOT_FIT'
        ? 'недостаточно видеопамяти'
        : row.reasonCode === 'UNSUPPORTED_PRECISION'
          ? 'GPU не поддерживает точность'
          : row.reasonCode === 'CONTEXT_LIMIT' || row.reason?.includes('максимальный контекст')
            ? 'превышен контекст'
            : 'не удалось проверить';
    counts.set(reason, (counts.get(reason) ?? 0) + 1);
  }
  return [...counts].map(([reason, count]) => reason + ' – ' + count).join(' · ');
}

/** Причина в одну строку для ячейки: полный текст бэкенда длинный. */
function shortReason(row: GpuModelFit, weights: string) {
  const reason = row.reason ?? '';
  if (noWeights(row)) return `нет весов ${weights}`;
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
    // 'largest' – самые мощные из помещающихся первыми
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
  const scale = Math.max(available ?? 0, required, Number.EPSILON);
  const weightsPct = Math.min(100, (weights / scale) * 100);
  const kvPct = Math.min(100 - weightsPct, (kv / scale) * 100);
  const extra = required - weights - kv;
  const other = extra > 0.15 ? extra : 0;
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

const OFFLOAD_PAGE = 5;

function OffloadDemo({
  rows,
  ramGb,
  gpuId,
}: {
  rows: Row[];
  ramGb?: number | null;
  gpuId: number;
}) {
  const [enabled, setEnabled] = useState(false);
  const demo = useIsDemo();
  // Проверка на стенде – по просьбе заказчика выгрузку предлагаем только при ручном запуске
  const allStands = useOffloadStands(enabled && !demo);
  const stands = allStands && allStands.filter((stand) => stand.gpu?.id === gpuId);
  const [launch, setLaunch] = useState<{
    stand: Stand;
    modelId: number;
    tp: number;
    total: number;
  } | null>(null);
  // ОЗУ сервера из каталога – сразу ответ «хватит ли»; своё значение можно ввести поверх
  const [budget, setBudget] = useState(ramGb ? String(ramGb) : '');
  // ОЗУ – сервера заказчика (сборка из каталога), а не нашего стенда: у заказчика она может быть другой.
  // Память стенда видна отдельной строкой и проверяется у кнопки теста
  const limit = Number(budget);
  const invalid = !Number.isFinite(limit) || limit <= 0;
  const overCatalog = !invalid && ramGb != null && limit > ramGb;
  const rejected = rows.filter(
    (r) =>
      !r.compatible &&
      r.reasonCode === 'MEMORY_NOT_FIT' &&
      r.missingMemoryGb != null &&
      r.missingMemoryGb > 0 &&
      r.selectedGpuCount &&
      r.weightsGb
  );
  const estimates = rejected
    .map((row) => {
      // API rounds the total deficit to tenths of a decimal GB. Round the per-GPU budget upwards.
      const tp = row.selectedGpuCount!;
      const {
        perCard: needed,
        total,
        possible,
      } = offloadEstimate(row.missingMemoryGb!, tp, row.weightsGb!);
      return { row, tp, total, needed, possible };
    })
    .sort((a, b) => a.total - b.total);
  const helps = estimates.filter(({ possible }) => possible);
  // Моделей может быть много – страницами, а не прокруткой внутри блока
  const [offloadPage, setOffloadPage] = useState(1);
  const [offloadQuery, setOffloadQuery] = useState('');
  const shownHelps = helps.filter(({ row }) =>
    row.modelName.toLowerCase().includes(offloadQuery.trim().toLowerCase())
  );
  return (
    <section className="rounded-xl border px-4 py-3 text-sm">
      <label className="flex items-center gap-2 cursor-pointer">
        <span className="font-medium">Часть весов в ОЗУ</span>
        <InfoHint label="Как оцениваем выгрузку">
          «Вынести в ОЗУ» – сколько видеопамяти не хватает. vLLM задаёт выгрузку на каждую карту,
          поэтому делим на число карт и округляем вверх. KV-кэш остаётся на видеокартах. Сколько на
          самом деле перенесёт движок, видно только в тесте.
        </InfoHint>
        <Switch
          className="ml-auto"
          aria-label="Часть весов в ОЗУ"
          checked={enabled}
          onCheckedChange={setEnabled}
        />
      </label>
      {enabled && (
        <div className="mt-3 space-y-3 border-t pt-3">
          <p className="text-muted-foreground">
            Не хватает видеопамяти – часть весов держим в ОЗУ сервера. Модель запустится, но
            медленнее.
          </p>
          {helps.length === 0 ? (
            <p>Выгрузка не нужна или не поможет ни одной модели.</p>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="flex flex-wrap items-center gap-2">
                  Свободная ОЗУ сервера заказчика, ГБ
                  <Input
                    type="number"
                    min="0.1"
                    step="0.1"
                    className="h-9 w-28"
                    placeholder="Напр. 256"
                    value={budget}
                    onChange={(e) => setBudget(e.target.value)}
                  />
                  {ramGb != null && (
                    <span className="text-xs text-muted-foreground">
                      всего на сервере {ramGb} ГБ
                    </span>
                  )}
                </label>
                <div className="relative">
                  <Search
                    className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
                    aria-hidden
                  />
                  <Input
                    value={offloadQuery}
                    onChange={(e) => {
                      setOffloadQuery(e.target.value);
                      setOffloadPage(1);
                    }}
                    placeholder="Поиск модели"
                    aria-label="Поиск модели для выгрузки"
                    className="h-9 w-56 pl-8"
                  />
                </div>
              </div>
              {stands?.map((stand) => (
                <p key={stand.id} className="text-xs text-muted-foreground">
                  Стенд «{stand.name}»: {standRamLabel(stand) ?? 'ОЗУ ещё не проверяли'}
                </p>
              ))}
              {budget && invalid && (
                <p role="alert" className="text-xs text-destructive-text">
                  Укажите объём больше нуля.
                </p>
              )}
              {overCatalog && (
                <p className="text-xs text-amber-700">
                  Больше, чем ОЗУ сервера в каталоге ({ramGb} ГБ) – проверьте состав сборки.
                </p>
              )}
              <div>
                <table className="w-full table-fixed">
                  <thead className="text-left text-xs text-muted-foreground">
                    <tr>
                      <th className="py-1.5 font-medium">Модель</th>
                      <th className="w-60 py-1.5 text-right font-medium">Вынести в ОЗУ</th>
                      <th className="w-52 py-1.5 pl-4 font-medium">Хватит ОЗУ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {shownHelps
                      .slice((offloadPage - 1) * OFFLOAD_PAGE, offloadPage * OFFLOAD_PAGE)
                      .map(({ row, tp, total, needed }) => (
                        <tr key={row.modelId}>
                          <td className="truncate py-2" title={row.modelName}>
                            {row.modelName}
                          </td>
                          <td className="py-2 text-right tabular-nums">
                            {gbFormat.format(total)} ГБ
                            {tp > 1 && (
                              <span className="block text-xs whitespace-nowrap text-muted-foreground">
                                по {gbFormat.format(needed)} ГБ с каждой из {tp} карт
                              </span>
                            )}
                          </td>
                          <td className="py-2 pl-4">
                            <span className="flex flex-wrap items-center gap-2">
                              {budget && !invalid ? (
                                limit >= total ? (
                                  <span className="text-emerald-700">да</span>
                                ) : (
                                  <span className="text-amber-700">
                                    нет, нужно ещё {gbFormat.format(total - limit)} ГБ
                                  </span>
                                )
                              ) : (
                                <span className="text-muted-foreground">укажите ОЗУ</span>
                              )}
                              {stands?.some(
                                (stand) => stand.gpuCount >= tp && standRamFits(stand, total)
                              ) && (
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="xs"
                                  onClick={() =>
                                    setLaunch({
                                      stand: stands.find(
                                        (stand) =>
                                          stand.gpuCount >= tp && standRamFits(stand, total)
                                      )!,
                                      modelId: row.modelId,
                                      tp,
                                      total,
                                    })
                                  }
                                >
                                  Тест на стенде
                                </Button>
                              )}
                              {offloadBlockReason(stands, gpuId, tp, total) && (
                                <span className="text-xs text-muted-foreground">
                                  тест: {offloadBlockReason(stands, gpuId, tp, total)}
                                </span>
                              )}
                            </span>
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
              <PaginationBar
                page={offloadPage}
                pageSize={OFFLOAD_PAGE}
                total={shownHelps.length}
                onPageChange={setOffloadPage}
              />
            </>
          )}
        </div>
      )}
      {launch && (
        <StandRunJobDialog
          stand={launch.stand}
          models={[]}
          gpus={[]}
          initial={{
            modelId: launch.modelId,
            gpuId,
            gpuCount: launch.tp,
            tp: launch.tp,
            offloadTotalGb: launch.total,
          }}
          onClose={() => setLaunch(null)}
          onCreated={() => setLaunch(null)}
        />
      )}
    </section>
  );
}

export function GpuModelsPanel({
  gpu,
  cardsPerServer,
  platformName,
  ramGb,
  initialWeightsPrecision,
  initialRequest,
  initialResponse,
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
  const fromCalculation =
    initialRequest != null && initialRequest > 0 && initialResponse != null && initialResponse > 0;
  const [chosenWeight, setWeights] = useState(initialWeight);
  const weights = precisions.includes(chosenWeight) ? chosenWeight : initialWeight;
  const [profile, setProfile] = useState<LoadProfile>(fromCalculation ? 'MANUAL' : 'CHAT');
  const [load, setLoad] = useState<Load>(() => {
    if (!fromCalculation) return profileLoad('CHAT');
    return {
      request: initialRequest,
      response: initialResponse,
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
    streaming?: boolean;
    error?: string;
  } | null>(null);

  // KV-кэш – в 16 битах, как держит движок без отдельного флага
  const kv = precisions[0];
  const requestCards = buildMode ? cardsPerServer : CARD_COUNTS[CARD_COUNTS.length - 1];
  const key = [gpu.id, requestCards, weights, kv, load.request, load.response, sessions].join('/');

  useEffect(() => {
    const controller = new AbortController();
    const outputTokens = load.response;
    const inputTokens = load.request;
    const firstChunk = 50;
    const nextChunk = 80;
    const baseParams = {
      cardsPerServer: requestCards,
      inputTokens,
      outputTokens,
      contextTokens: context,
      sessions,
      weightsPrecision: weights,
      kvPrecision: kv,
    };

    async function loadChunks() {
      const accumulated: GpuModelFit[] = [];
      let offset = 0;
      let limit = firstChunk;

      while (!controller.signal.aborted) {
        const chunk = await api.getGpuModels(
          gpu.id,
          { ...baseParams, offset, limit },
          controller.signal
        );
        if (controller.signal.aborted) return;

        if (chunk.length === 0 || (offset > 0 && chunk[0]?.modelId === accumulated[0]?.modelId)) {
          setState({ key, items: [...accumulated], streaming: false });
          return;
        }

        accumulated.push(...chunk);
        offset += chunk.length;
        const done = chunk.length < limit;
        setState({ key, items: [...accumulated], streaming: !done });
        if (done) return;

        limit = nextChunk;
        await new Promise<void>((resolve) => {
          const timer = window.setTimeout(resolve, 25);
          controller.signal.addEventListener(
            'abort',
            () => {
              window.clearTimeout(timer);
              resolve();
            },
            { once: true }
          );
        });
      }
    }

    void loadChunks().catch((error: unknown) => {
      if (!controller.signal.aborted) {
        setState({ key, error: getApiError(error).message || 'Не удалось проверить модели' });
      }
    });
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
  const matching = sortedRows.filter((row) => row.modelName.toLowerCase().includes(needle));
  const hideRejected = buildMode && onlyCompatible;
  const filtered = hideRejected ? matching.filter((row) => row.compatible) : matching;

  const currentPage = Math.min(page, Math.max(1, Math.ceil(filtered.length / PAGE_SIZE)));
  const pageRows = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const fitting = sortedRows.filter(({ group }) => group === 0);
  const onOne = fitting.filter(({ selectedGpuCount }) => selectedGpuCount === 1).length;
  const totalVramGb = gpu.vramGb != null && buildMode ? gpu.vramGb * cardsPerServer : null;

  const summaryText = buildMode
    ? [
        platformName,
        totalVramGb != null ? `${intFormat.format(totalVramGb)} ГБ VRAM суммарно` : null,
        current?.items
          ? `Подходят по памяти и формату: ${fitting.length} из ${sortedRows.length}` +
            (current.streaming ? ' · догружаем в фоне…' : '')
          : null,
      ]
        .filter(Boolean)
        .join(' · ')
    : current?.items
      ? `На одной карте: ${onOne} · до 8 карт: ${fitting.length} из ${sortedRows.length}` +
        (current.streaming ? ' · догружаем в фоне…' : '')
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
                Проверяем формат весов, контекст и видеопамять. Для INT8 и INT4 у модели в каталоге
                должны быть соответствующие веса. KV-кэш остаётся 16-битным. Скорость – прогноз, её
                можно проверить на стенде.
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
              {intFormat.format(load.request)} + {intFormat.format(load.response)} ток. · Сессии:{' '}
              {sessions}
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

      {buildMode && current?.items && (
        <OffloadDemo
          key={gpu.id + '-' + cardsPerServer + '-' + platformName}
          rows={matching}
          ramGb={ramGb}
          gpuId={gpu.id}
        />
      )}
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
        <div role="status" className="space-y-2 py-6 text-center text-sm text-muted-foreground">
          {!sortedRows.length ? (
            'В каталоге нет моделей'
          ) : !matching.length ? (
            'Ничего не найдено'
          ) : (
            <>
              <p className="font-medium text-foreground">Нет подходящих моделей для {weights}</p>
              <p>{rejectionSummary(matching, weights)}</p>
              {matching.some(noWeights) && (
                <p>Для запуска нужны веса {weights}. Поддержки формата видеокартой недостаточно.</p>
              )}
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setOnlyCompatible(false);
                  setPage(1);
                }}
              >
                Показать причины по моделям
              </Button>
            </>
          )}
        </div>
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
                      VRAM на экземпляр
                      <InfoHint label="Цвета полосы">
                        Синий – веса с резервом, голубой – KV-кэш, светлый фон – свободная память.
                        Красная полоса показывает потребность при нехватке памяти.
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
                          disabled={row.group === 2}
                          variant={row.compatible ? 'outline' : 'ghost'}
                          onClick={() => {
                            onSelectModel(row.modelId, weights, {
                              ...loadProfiles[profile].defaults,
                              load_profile: profile,
                              request: String(load.request),
                              response: String(load.response),
                              sessions: String(load.sessions),
                            });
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
                        const attempt = row.attempts?.find((item) => item.gpuCount === count);
                        const fits =
                          attempt?.fits ?? (row.compatible && row.selectedGpuCount === count);
                        return (
                          <td key={count} className="px-2 py-2 text-center">
                            {fits ? (
                              <Check
                                className="mx-auto size-4 text-emerald-600"
                                aria-label={`помещается на ${count} GPU`}
                              />
                            ) : (
                              <span
                                title={attempt?.message ?? 'Нет данных'}
                                aria-label={attempt?.message ?? 'Нет данных'}
                              >
                                {attempt ? '·' : '–'}
                              </span>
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
  initialRequest,
  initialResponse,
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
              служебное. Оценка TTFT и TPOT расчётная – достижение целевых SLA требует полного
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
          initialRequest={initialRequest}
          initialResponse={initialResponse}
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
