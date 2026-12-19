import TokenPair from '@/components/ui/TokenPair';
import ShareLinkButton from '@/components/ui/ShareLinkButton';
import { useIsDemo } from '@/lib/role';
import {
  offloadBlockReason,
  offloadEstimate,
  offloadStandFor,
  standRamFits,
  standRamLabel,
  useOffloadStands,
} from '@/lib/offload';
import StandRunJobDialog from '@/components/stands/StandRunJobDialog';
import { Fragment, useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useOutletContext, useSearchParams } from 'react-router';
import {
  CheckCircle2,
  ChevronDown,
  CircleAlert,
  Columns3,
  Copy,
  Download,
  Info,
  MoreHorizontal,
  RotateCw,
  Search,
} from 'lucide-react';
import { toast } from 'sonner';
import { api, getApiError } from '@/api';
import type {
  CalculationCandidate,
  CalculationDetails,
  CalculationInput,
  Gpu,
  RejectedCandidate,
  Stand,
  StandJob,
} from '@/api-types';
import type { CalculationForm, ResultState } from '@/calculation-form';
import type { LayoutContext } from '@/components/ui/Layout';
import { ownEquipmentResultTitle } from '@/pages';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import GpuModelsDialog, { type GpuModelsTarget } from '@/components/catalog/GpuModelsDialog';
import { downloadResultCsv } from '@/components/result/calculation-archive';
import OwnEquipmentResult from '@/components/result/OwnEquipmentResult';
import CandidateDetails from '@/components/result/CandidateDetails';
import SensitivityCharts from '@/components/result/SensitivityCharts';
import CandidatePresetDialog from '@/components/result/CandidatePresetDialog';
import TestDetailsDialog from '@/components/tests/TestDetailsDialog';
import { cn, displayText } from '@/lib/utils';
import { testSourceMeta } from '@/components/tests/testFields';
import StandTestButton from '@/components/result/StandTestButton';
import { Input } from '@/components/ui/input';
import PaginationBar from '@/components/ui/pagination-bar';
import {
  isActiveStandJob,
  candidateColumns,
  cardsInServer,
  serversPerCopy,
  serversReason,
  displayCandidateValue,
  formatMoney,
  formatNumber,
  formatRejectionReason,
  resultRows,
  type CandidateColumn,
  type CandidateRow,
  testLabel,
} from '@/components/result/result-data';
import '@/components/result/result-candidates.css';

// Шапка в две строки у всех столбцов: сверху короткое название, снизу единица –
// так строки шапки совпадают, а длинные «CAPEX, млн ₽» не рвутся как попало
const shortCandidateHeadings: Partial<Record<CandidateColumn['field'], [string, string]>> = {
  tp: ['TP', ''],
  sessionsPerCopy: ['Батч', ''],
  totalCards: ['Карт', ''],
  servers: ['Серв.', ''],
  racks: ['Стоек', ''],
  totalPowerKw: ['Мощн.', 'кВт'],
  ttftMs: ['TTFT', 'мс'],
  tpotMs: ['TPOT', 'мс'],
  achievedRps: ['RPS', 'запр/с'],
  capexRub: ['CAPEX', 'млн ₽'],
  totalTcoRub: ['TCO', 'млн ₽'],
};

/** Вариантов в одной фоновой порции: ~100 КБ в gzip, 1000 – предел сервера. */
const BACKGROUND_CHUNK = 1000;

function candidateHeading(column: CandidateColumn) {
  return column.label + (column.money ? ', млн ₽' : '');
}

/**
 * Статус скорости в строке кандидата. Тесты, по которым посчитана поправка, – списком по клику
 * на плашку (число тестов на ней), а не столбиком ссылок под ней.
 */
function SpeedBadge({ row, onOpenTest }: { row: CandidateRow; onOpenTest: (id: string) => void }) {
  const statuses =
    row.speed.ttft === row.speed.tpot
      ? [{ label: '', ...row.speed.ttft }]
      : [
          { label: 'TTFT', ...row.speed.ttft },
          { label: 'TPOT', ...row.speed.tpot },
        ];
  const count = row.tests.length;
  const badges = statuses.map(({ label, style, text }, index) => (
    <Badge
      key={label}
      variant="outline"
      className={
        'h-auto min-h-5 gap-0.5 px-1.5 text-[11px] leading-tight whitespace-nowrap ' + style
      }
    >
      {label ? label + ' · ' : ''}
      {text}
      {count > 0 && index === statuses.length - 1 && <span className="opacity-70"> · {count}</span>}
    </Badge>
  ));

  if (count === 0) {
    const ttftReason = displayText(row.performance?.ttftStatus);
    const tpotReason = displayText(row.performance?.tpotStatus);
    const fallbackReason = displayText(row.performance?.speedStatus ?? row.speedStatus);
    const reasons =
      ttftReason || tpotReason
        ? ttftReason === tpotReason
          ? [{ label: '', text: ttftReason! }]
          : [
              ...(ttftReason ? [{ label: 'TTFT', text: ttftReason }] : []),
              ...(tpotReason ? [{ label: 'TPOT', text: tpotReason }] : []),
            ]
        : fallbackReason
          ? [{ label: '', text: fallbackReason }]
          : [];

    if (reasons.length === 0) {
      return <div className="flex flex-col items-start gap-1">{badges}</div>;
    }

    const reasonTitle = reasons
      .map(({ label, text }) => (label ? `${label}: ${text}` : text))
      .join('\n');

    return (
      <Popover>
        <PopoverTrigger
          type="button"
          aria-label="Причина статуса скорости"
          title={reasonTitle}
          className="flex items-center gap-1 rounded-md text-left focus-visible:outline-ring"
        >
          <span className="flex flex-col items-start gap-1">{badges}</span>
          <Info aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />
        </PopoverTrigger>
        <PopoverContent align="start" className="w-80 space-y-1.5 p-3 text-xs leading-relaxed">
          <p className="font-medium text-foreground">Почему такой статус</p>
          {reasons.map(({ label, text }) => (
            <p key={label || 'reason'} className="text-muted-foreground">
              {label && <span className="font-medium text-foreground">{label}: </span>}
              {text}
            </p>
          ))}
        </PopoverContent>
      </Popover>
    );
  }

  return (
    <Popover>
      <PopoverTrigger
        type="button"
        aria-label={'Тесты для поправки: ' + count}
        title={count + ' ' + testsWord(count) + ' – показать'}
        className="flex cursor-pointer flex-col items-start gap-1 rounded-md text-left hover:opacity-80 focus-visible:outline-ring"
      >
        {badges}
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 p-2">
        <p className="px-2 pb-1 text-xs text-muted-foreground">
          По этим тестам посчитана поправка к формуле
        </p>
        <ul className="flex flex-col gap-0.5 text-sm">
          {row.tests.map((test, index) => (
            <li key={test.id ?? index}>
              {test.id != null ? (
                // Тест открывается поверх результата – со страницы расчёта не уходим
                <button
                  type="button"
                  onClick={() => onOpenTest(String(test.id))}
                  className="flex w-full flex-col rounded-md px-2 py-1 text-left hover:bg-muted"
                >
                  <span className="font-medium text-link">Тест № {test.id}</span>
                  <span className="truncate text-xs text-muted-foreground">
                    {usedTestDetails(test)}
                  </span>
                </button>
              ) : (
                <span className="block px-2 py-1 text-muted-foreground">{testLabel(test)}</span>
              )}
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}

/** Под номером теста: откуда замер, движок и его задержки (номер уже в заголовке строки). */
function usedTestDetails(test: CandidateRow['tests'][number]) {
  const ms = (value?: number | null) =>
    value == null ? null : value.toLocaleString('ru-RU', { maximumFractionDigits: 1 }) + ' мс';
  const latency = [
    ms(test.ttftP99Ms) && 'TTFT ' + ms(test.ttftP99Ms),
    ms(test.tpotP99Ms) && 'TPOT ' + ms(test.tpotP99Ms),
  ]
    .filter(Boolean)
    .join(', ');
  return [testSourceMeta(test.sourceType)?.label, displayText(test.name), latency]
    .filter(Boolean)
    .join(' · ');
}

const testsWord = (n: number) =>
  n % 10 === 1 && n % 100 !== 11
    ? 'тест'
    : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100)
      ? 'теста'
      : 'тестов';

const sessionForms = { one: 'сессия', few: 'сессии', default: 'сессий' };
function sessionsLabel(sessions: string | number) {
  const count = new Intl.PluralRules('ru').select(Number(sessions));
  return (
    formatNumber(sessions) +
    ' ' +
    sessionForms[count === 'one' || count === 'few' ? count : 'default']
  );
}

function workloadLabel(
  form?: Partial<CalculationForm>,
  input?: CalculationInput,
  result?: CalculationDetails | null
) {
  const load = input?.load;
  const rps = load?.targetRps ?? form?.rps ?? result?.performance?.targetRps;
  const sessions = load?.totalSessions ?? form?.sessions;
  const inputTokens = load?.inputTokens ?? form?.request;
  const outputTokens = load?.outputTokens ?? form?.response;
  const ttft =
    load?.targetTtftSeconds == null ? (form?.ttft_ms ?? form?.ttft) : load.targetTtftSeconds * 1000;
  const tpot = load?.targetTpotMs ?? form?.tpot_ms;
  const values = [
    rps != null ? formatNumber(rps, 1) + ' RPS' : null,
    sessions != null ? sessionsLabel(sessions) : null,
    inputTokens != null && outputTokens != null ? (
      <>
        <TokenPair input={formatNumber(inputTokens)} output={formatNumber(outputTokens)} /> токенов
      </>
    ) : null,
    ttft != null ? 'TTFT ≤ ' + formatNumber(ttft) + ' мс' : null,
    tpot != null ? 'TPOT ≤ ' + formatNumber(tpot) + ' мс' : null,
  ].filter(Boolean);
  return values.length
    ? values.map((value, i) => (
        <Fragment key={i}>
          {i > 0 && ' · '}
          {value}
        </Fragment>
      ))
    : null;
}

function buildCopiedFormFromInput(
  input?: CalculationInput | null,
  scenario?: string | null
): Partial<CalculationForm> | undefined {
  if (!input) return undefined;
  const isOwn = (scenario ?? input.scenario) === 'OWN_EQUIPMENT';
  const form: Partial<CalculationForm> = {};

  if (input.model?.modelId != null) {
    form.model = String(input.model.modelId);
  } else if (!isOwn && input.model?.modelName) {
    form.model = 'manual';
    form.manualModel = {
      modelName: input.model.modelName,
      paramsMrd: input.model.paramsMrd != null ? String(input.model.paramsMrd) : '',
      activeParamsMrd:
        input.model.activeParamsMrd != null ? String(input.model.activeParamsMrd) : '',
      layersCount: input.model.layersCount != null ? String(input.model.layersCount) : '',
      attentionHeads: input.model.attentionHeads != null ? String(input.model.attentionHeads) : '',
      kvHeads: input.model.kvHeads != null ? String(input.model.kvHeads) : '',
      headSize: input.model.headSize != null ? String(input.model.headSize) : '',
      maxContextTokens:
        input.model.maxContextTokens != null ? String(input.model.maxContextTokens) : '',
    };
  }

  if (input.weightsPrecision) form.weight_precision = input.weightsPrecision;
  if (input.kvPrecision) form.kv_precision = input.kvPrecision;

  const load = input.load;
  if (load) {
    if (load.profile) form.load_profile = load.profile;
    if (load.inputTokens != null) form.request = String(load.inputTokens);
    if (load.outputTokens != null) form.response = String(load.outputTokens);
    if (load.totalSessions != null) form.sessions = String(load.totalSessions);
    if (load.targetTtftSeconds != null) {
      form.ttft_ms = String(Math.round(load.targetTtftSeconds * 1000));
    }
    if (load.targetTpotMs != null) form.tpot_ms = String(load.targetTpotMs);
    if (load.targetRps != null) form.rps = String(load.targetRps);
    if (load.autoBatch != null) {
      form.batch_mode = load.autoBatch ? 'auto' : 'manual';
    }
    if (load.sessionsPerCopy != null) form.batch_size = String(load.sessionsPerCopy);
    if (load.rpsReservePercent != null) form.reserve_percent = String(load.rpsReservePercent);
    if (load.rackPowerLimitKw != null) form.rack_limit = String(load.rackPowerLimitKw);
    if (load.nPlusOne != null) form.n_plus_one = load.nPlusOne;
  }

  if (isOwn) {
    if (input.configurationId != null) {
      form.equipment_mode = 'catalog';
      form.configuration = String(input.configurationId);
    } else {
      form.equipment_mode = 'manual';
      form.gpu = input.gpuId != null ? String(input.gpuId) : 'auto';
      form.server_platform = input.platformId != null ? String(input.platformId) : 'auto';
      if (input.equipment?.cardsPerServer != null) {
        form.cards_per_server = String(input.equipment.cardsPerServer);
      }
      if (input.equipment?.servers != null) {
        form.existing_servers = String(input.equipment.servers);
      }
    }
    if (input.equipment?.racks != null) {
      form.existing_racks = String(input.equipment.racks);
    }
  } else {
    form.gpu = input.gpuId != null ? String(input.gpuId) : 'auto';
    form.server_platform = input.platformId != null ? String(input.platformId) : 'auto';
    if (
      input.platformId != null &&
      input.gpuId == null &&
      input.equipment?.servers &&
      input.equipment.cardsPerServer
    ) {
      form.equipment_mode = 'upgrade';
      form.existing_servers = String(input.equipment.servers);
      form.cards_per_server = String(input.equipment.cardsPerServer);
    }
  }

  return form;
}

/** Кандидатов бывает за полсотни, отсеянных – за сотню: поиск и страницы по 10. */
const RESULT_PAGE_SIZE = 10;
const candidateSorts = [
  ['totalTcoRub', 'Сначала ниже TCO'],
  ['capexRub', 'Сначала ниже CAPEX'],
  ['achievedRps', 'Сначала выше RPS'],
  ['ttftMs', 'Сначала ниже TTFT'],
  ['tpotMs', 'Сначала ниже TPOT'],
  ['totalPowerKw', 'Сначала меньше кВт'],
  ['servers', 'Сначала меньше серверов'],
] as const;
type SortKey = (typeof candidateSorts)[number][0];

function compareCandidates(a: CandidateRow, b: CandidateRow, field: SortKey) {
  const x = a[field];
  const y = b[field];
  if (x == null) return y == null ? 0 : 1;
  if (y == null) return -1;
  return field === 'achievedRps' ? Number(y) - Number(x) : Number(x) - Number(y);
}

const matchesQuery = (query: string, ...texts: (string | null | undefined)[]) => {
  const q = query.trim().toLowerCase();
  return !q || texts.some((text) => (text ?? '').toLowerCase().includes(q));
};

function ResultSearch({
  value,
  onChange,
  label,
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
}) {
  return (
    <div className="relative w-full sm:w-72">
      <Search
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
      />
      <Input
        type="search"
        aria-label={label}
        placeholder="GPU или сборка"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="pl-8"
      />
    </div>
  );
}

/** Сколько вынести в ОЗУ, чтобы вариант запустился, и тест с выгрузкой на подходящем стенде. */
function OffloadCell({
  row,
  stand,
  canTest,
  onTest,
  blockReason,
}: {
  row: RejectedCandidate;
  stand: Stand | null;
  canTest: boolean;
  onTest: (stand: Stand, totalGb: number) => void;
  /** Стенды с этой картой есть, но тест не запустить – почему. */
  blockReason?: (totalGb: number) => string | null;
}) {
  if (row.code !== 'MEMORY_NOT_FIT' || !row.missingMemoryGb || !row.weightsGb || !row.tp) {
    return <span className="text-muted-foreground">–</span>;
  }
  const { perCard, total, possible } = offloadEstimate(row.missingMemoryGb, row.tp, row.weightsGb);
  if (!possible) return <span className="text-muted-foreground">не поможет</span>;
  return (
    <div className="grid justify-items-start gap-1">
      <span className="whitespace-nowrap tabular-nums">
        {formatNumber(total)} ГБ
        {row.tp > 1 && (
          <span className="text-muted-foreground">
            {' '}
            · по {formatNumber(perCard)} с каждой из {row.tp} карт
          </span>
        )}
      </span>
      {!stand && canTest && blockReason?.(total) && (
        <span className="text-xs text-muted-foreground">тест: {blockReason(total)}</span>
      )}
      {stand &&
        canTest &&
        (standRamFits(stand, total) ? (
          <Button
            type="button"
            variant="outline"
            size="xs"
            title={`${stand.name}: ${standRamLabel(stand) ?? 'ОЗУ не проверяли'}`}
            onClick={() => onTest(stand, total)}
          >
            Тест с выгрузкой
          </Button>
        ) : (
          <span className="text-xs text-amber-700">
            на стенде «{stand.name}» мало ОЗУ: {standRamLabel(stand)}
          </span>
        ))}
    </div>
  );
}

function gpuGroupKey(row: Pick<CandidateRow, 'gpuId' | 'gpuName'>) {
  return row.gpuId != null ? `id:${row.gpuId}` : `name:${(row.gpuName ?? '').trim().toLowerCase()}`;
}

function platformChoiceKey(row: Pick<CandidateRow, 'platformId' | 'platformName' | 'key'>) {
  return row.platformId != null
    ? `id:${row.platformId}`
    : (displayText(row.platformName) ?? String(row.key));
}

function PlatformVariantPicker({
  gpuName,
  variants,
  active,
  bestVariant,
  checkedKeys,
  maxCheckedReached,
  onSelect,
  onToggleCompare,
}: {
  gpuName?: string | null;
  variants: CandidateRow[];
  active: CandidateRow;
  bestVariant: CandidateRow;
  checkedKeys: CandidateRow['key'][];
  maxCheckedReached: boolean;
  onSelect: (variant: CandidateRow) => void;
  onToggleCompare: (variant: CandidateRow) => void;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const needle = search.trim().toLowerCase();
  const filtered = useMemo(() => {
    if (!needle) return variants;
    return variants.filter((variant) =>
      [variant.platformName, variant.servers != null ? `${variant.servers} серв` : '']
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(needle)
    );
  }, [variants, needle]);

  const activeLabel = displayText(active.platformName) ?? 'Без платформы';
  const bestTco = bestVariant.totalTcoRub;

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setSearch('');
      }}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          className="candidate-platform-picker flex w-full min-w-0 items-center justify-between gap-1.5 rounded-lg border border-border bg-background px-2 py-1.5 text-left text-xs transition-colors hover:border-primary/50 hover:bg-muted/50 focus-visible:outline-2 focus-visible:outline-ring"
          aria-label={`Выбрать платформу для ${gpuName ?? 'GPU'} (${variants.length})`}
          title={`${activeLabel} · всего ${variants.length} платформ`}
        >
          <span className="min-w-0 flex-1 line-clamp-2 leading-snug font-medium text-foreground">
            {activeLabel}
          </span>
          <span className="inline-flex shrink-0 items-center gap-0.5 rounded-md bg-muted px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground tabular-nums">
            +{variants.length - 1}
            <ChevronDown className="size-3.5" aria-hidden="true" />
          </span>
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="candidate-platform-picker w-[min(26rem,calc(100vw-1.5rem))] p-2.5"
      >
        <div className="mb-2 flex items-center justify-between gap-2 px-1">
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold text-foreground">
              {displayText(gpuName) ?? 'Платформы'}
            </p>
            <p className="text-[11px] text-muted-foreground">
              Подходящих сборок: {variants.length} · дешевле сверху
            </p>
          </div>
        </div>
        {variants.length > 5 && (
          <div className="relative mb-2">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Поиск платформы (ASUS, Supermicro, 4U…)"
              aria-label="Поиск платформы"
              className="h-8 pl-8 text-xs"
            />
          </div>
        )}
        <div className="max-h-72 space-y-1 overflow-y-auto pr-0.5">
          {filtered.map((variant) => {
            const isSelectedVariant = variant.key === active.key;
            const isBestVariant = variant.key === bestVariant.key;
            const isCompared = checkedKeys.includes(variant.key);
            const deltaMln =
              bestTco != null && variant.totalTcoRub != null && variant.totalTcoRub > bestTco
                ? (variant.totalTcoRub - bestTco) / 1_000_000
                : null;
            return (
              <div
                key={variant.key}
                className={cn(
                  'rounded-lg border p-2 text-xs transition-colors',
                  isSelectedVariant
                    ? 'border-primary/40 bg-primary/5'
                    : 'border-transparent hover:border-border hover:bg-muted/60'
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onSelect(variant);
                      setOpen(false);
                    }}
                    className="min-w-0 flex-1 text-left"
                  >
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-medium text-foreground [overflow-wrap:anywhere]">
                        {displayText(variant.platformName) ?? '–'}
                      </span>
                      {isBestVariant && (
                        <Badge
                          variant="outline"
                          className="h-4 border-emerald-200 bg-emerald-50 px-1 text-[10px] text-emerald-800"
                        >
                          лучшая
                        </Badge>
                      )}
                    </div>
                    <p className="mt-1 text-[11px] text-muted-foreground tabular-nums">
                      {[
                        variant.servers != null ? `${formatNumber(variant.servers)} серв.` : null,
                        variant.racks != null ? `${formatNumber(variant.racks)} ст.` : null,
                        variant.totalPowerKw != null
                          ? `${formatNumber(variant.totalPowerKw, 1)} кВт`
                          : null,
                        `TCO ${formatMoney(variant.totalTcoRub)}`,
                        deltaMln != null && deltaMln >= 0.01
                          ? `(+${formatNumber(deltaMln, 2)} млн)`
                          : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  </button>
                  <Button
                    type="button"
                    variant={isCompared ? 'default' : 'ghost'}
                    size="xs"
                    disabled={!isCompared && maxCheckedReached}
                    onClick={() => onToggleCompare(variant)}
                    className="shrink-0 text-[11px]"
                    title="Отметить эту сборку для сравнения"
                  >
                    {isCompared ? 'В сравнении ✓' : 'Сравнить'}
                  </Button>
                </div>
              </div>
            );
          })}
          {filtered.length === 0 && (
            <p className="px-2 py-4 text-center text-xs text-muted-foreground">
              Платформы не найдены
            </p>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

function RejectedCandidates({
  rows,
  input,
}: {
  rows: RejectedCandidate[];
  input?: CalculationInput;
}) {
  const demo = useIsDemo();
  // Выгрузка в ОЗУ – только там, где не хватило памяти, и только ручной тест (так решили с заказчиком)
  const offloadRows = rows.filter(
    (row) => row.code === 'MEMORY_NOT_FIT' && row.missingMemoryGb && row.weightsGb && row.tp
  );
  const stands = useOffloadStands(offloadRows.length > 0 && !demo);
  const modelId = input?.model?.modelId;
  const [launch, setLaunch] = useState<{
    stand: Stand;
    row: RejectedCandidate;
    total: number;
  } | null>(null);
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  // Группируем одинаковые причины отказа на одной GPU, чтобы 80 платформ не засоряли список
  const grouped = useMemo(() => {
    const byKey = new Map<string, RejectedCandidate & { platformCount: number }>();
    for (const row of rows) {
      const key = [row.gpuId ?? row.gpuName ?? '', row.code ?? '', row.reason ?? ''].join('|');
      const existing = byKey.get(key);
      if (existing) {
        existing.platformCount += 1;
      } else {
        byKey.set(key, { ...row, platformCount: 1 });
      }
    }
    return [...byKey.values()];
  }, [rows]);
  // Нехватка памяти – наверх: только там поможет выгрузка в ОЗУ
  const filtered = grouped
    .filter((row) => matchesQuery(query, row.gpuName, row.platformName, row.reason, row.code))
    .sort((a, b) => Number(b.code === 'MEMORY_NOT_FIT') - Number(a.code === 'MEMORY_NOT_FIT'));
  const pageCount = Math.max(1, Math.ceil(filtered.length / RESULT_PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const pageRows = filtered.slice(
    (currentPage - 1) * RESULT_PAGE_SIZE,
    currentPage * RESULT_PAGE_SIZE
  );
  return (
    <details className="group rounded-xl border border-border">
      <summary className="flex cursor-pointer list-none items-center gap-2 px-4 py-3 font-semibold">
        <ChevronDown
          aria-hidden="true"
          className="size-4 -rotate-90 transition-transform group-open:rotate-0"
        />
        Отсеянные варианты ({grouped.length} GPU · {rows.length} сборок)
      </summary>
      {grouped.length > RESULT_PAGE_SIZE && (
        <div className="border-t border-border px-4 py-2">
          <ResultSearch
            label="Поиск по отсеянным вариантам"
            value={query}
            onChange={(value) => {
              setQuery(value);
              setPage(1);
            }}
          />
        </div>
      )}
      {rows.length ? (
        <div className="overflow-x-auto border-t border-border">
          <table className="w-full min-w-96 text-left text-sm">
            <thead className="bg-muted/50 text-muted-foreground">
              <tr>
                {[
                  'GPU',
                  'Платформа',
                  'Причина',
                  ...(offloadRows.length ? ['Выгрузка в ОЗУ'] : []),
                ].map((label) => (
                  <th key={label} scope="col" className="px-4 py-2 font-medium">
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {pageRows.map((row, index) => (
                <tr key={index} className="border-t border-border align-top">
                  <th scope="row" className="px-4 py-2 font-medium">
                    {displayText(row.gpuName) ?? '–'}
                  </th>
                  <td className="px-4 py-2">
                    {row.platformCount > 1
                      ? `${displayText(row.platformName) ?? 'Совместимые платформы'} (и ещё ${row.platformCount - 1})`
                      : (displayText(row.platformName) ?? '–')}
                  </td>
                  <td className="px-4 py-2">{formatRejectionReason(row.reason, row.code)}</td>
                  {offloadRows.length > 0 && (
                    <td className="px-4 py-2">
                      <OffloadCell
                        row={row}
                        stand={offloadStandFor(stands, row.gpuId, row.tp ?? 1)}
                        canTest={modelId != null}
                        onTest={(stand, total) => setLaunch({ stand, row, total })}
                        blockReason={(total) =>
                          offloadBlockReason(stands, row.gpuId, row.tp ?? 1, total)
                        }
                      />
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
          {filtered.length === 0 && (
            <p className="px-4 py-3 text-sm text-muted-foreground">Ничего не найдено.</p>
          )}
          {filtered.length > RESULT_PAGE_SIZE && (
            <div className="border-t border-border px-4 py-2">
              <PaginationBar
                page={currentPage}
                pageSize={RESULT_PAGE_SIZE}
                total={filtered.length}
                onPageChange={setPage}
              />
            </div>
          )}
        </div>
      ) : (
        <p className="border-t border-border px-4 py-3 text-sm text-muted-foreground">
          Отсеянных вариантов нет.
        </p>
      )}
      {launch && modelId != null && (
        <StandRunJobDialog
          stand={launch.stand}
          models={[]}
          gpus={[]}
          initial={{
            modelId,
            gpuId: launch.row.gpuId ?? undefined,
            gpuCount: launch.row.tp ?? 1,
            tp: launch.row.tp ?? 1,
            offloadTotalGb: launch.total,
            inputTokens: input?.load?.inputTokens,
            outputTokens: input?.load?.outputTokens,
            concurrency: input?.load?.sessionsPerCopy,
            weightsPrecision: input?.weightsPrecision ?? undefined,
          }}
          onClose={() => setLaunch(null)}
          onCreated={() => setLaunch(null)}
        />
      )}
    </details>
  );
}

function ResultContent({ data }: { data: ResultState }) {
  const navigate = useNavigate();
  const { username, role, setOwnEquipmentResult } = useOutletContext<LayoutContext>();
  const canSavePreset = role === 'ADMIN';
  const [response, setResponse] = useState(data.result);
  const [groupByGpu, setGroupByGpu] = useState(true);
  const [selectedPlatformByGpu, setSelectedPlatformByGpu] = useState<Record<string, string>>({});
  const [bgChunkOffset, setBgChunkOffset] = useState(0);
  const [bgRetryCount, setBgRetryCount] = useState(0);
  const [bgLoadFailed, setBgLoadFailed] = useState(false);
  const [checked, setChecked] = useState<CandidateRow['key'][]>([]);
  const [expanded, setExpanded] = useState<CandidateRow['key'] | null>(null);
  const [presetCandidate, setPresetCandidate] = useState<CandidateRow | null>(null);
  const [modelsTarget, setModelsTarget] = useState<{
    gpu: GpuModelsTarget;
    cardsPerServer: number;
    platformName?: string;
    row: CandidateRow;
  } | null>(null);
  const [gpusCache, setGpusCache] = useState<Gpu[] | null>(null);
  const [loadingGpuId, setLoadingGpuId] = useState<number | null>(null);
  const [sortKey, setSortKey] = useState<SortKey>('totalTcoRub');
  const [candidateQuery, setCandidateQuery] = useState('');
  // Простые фильтры вместо порогов: бюджет на вложения и только то, что подтверждено замерами
  const [budgetMln, setBudgetMln] = useState('');
  const [onlyTested, setOnlyTested] = useState(false);
  const [candidatePage, setCandidatePage] = useState(1);
  const [openTestId, setOpenTestId] = useState<string | null>(null);
  // Заявки на тесты: кнопка «Тестировать» не даёт отправить одну конфигурацию дважды.
  // Пока есть незавершённые заявки, список обновляется – кнопка вернётся, когда тест закончится
  const [standJobs, setStandJobs] = useState<StandJob[]>([]);
  const hasActiveJobs = standJobs.some(isActiveStandJob);
  const demo = useIsDemo();
  useEffect(() => {
    // Демо-входу заявки на стенды не нужны и закрыты
    if (demo) return;
    const controller = new AbortController();
    const load = () => api.getStandJobs(controller.signal).then(setStandJobs, () => {});
    load();
    const timer = hasActiveJobs ? window.setInterval(load, 15_000) : undefined;
    return () => {
      controller.abort();
      window.clearInterval(timer);
    };
  }, [hasActiveJobs, demo]);
  const [rerunning, setRerunning] = useState(false);
  // Тесты, появившиеся после расчёта: сохранённый результат их не учитывает
  const [newTests, setNewTests] = useState<{ id: string; testIds: number[] } | null>(null);
  const [savingComparison, setSavingComparison] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [matchesSavedResult, setMatchesSavedResult] = useState(true);
  const [version, setVersion] = useState<{ id: number; number: number | null } | null>(null);

  const { formData, calculationInput } = data;
  const effectiveInput = calculationInput ?? response.request ?? undefined;
  const copiedForm = formData ?? buildCopiedFormFromInput(effectiveInput, response.scenario);
  const upgrade = copiedForm?.equipment_mode === 'upgrade';
  const ownEquipment = (response.scenario ?? effectiveInput?.scenario) === 'OWN_EQUIPMENT';

  useLayoutEffect(() => {
    setOwnEquipmentResult(ownEquipment);
    return () => setOwnEquipmentResult(false);
  }, [ownEquipment, setOwnEquipmentResult]);

  useLayoutEffect(() => {
    if (ownEquipment && formData) window.scrollTo(0, 0);
  }, [ownEquipment, formData]);

  const calculationId = response.calculationId ?? response.id;

  async function openModelsForCandidate(row: CandidateRow) {
    if (row.gpuId == null) return;
    const cardsPerServer = Math.max(
      1,
      cardsInServer(row.placement, row.totalCards) ??
        row.placement?.cardsPerCopy ??
        row.totalCards ??
        1
    );
    let list = gpusCache;
    if (!list) {
      setLoadingGpuId(row.gpuId);
      try {
        list = await api.getGpus();
        setGpusCache(list);
      } catch {
        list = [];
      } finally {
        setLoadingGpuId(null);
      }
    }
    const found = list.find((item) => item.id === row.gpuId);
    setModelsTarget({
      gpu: found ?? { id: row.gpuId, name: displayText(row.gpuName) ?? 'GPU' },
      cardsPerServer,
      platformName: displayText(row.platformName) ?? undefined,
      row,
    });
  }
  const loadedCandidatesCount = response.candidates?.length ?? 0;
  const loadedRejectedCount = response.rejectedCandidates?.length ?? 0;
  const totalCandidatesCount = response.totalCandidates ?? loadedCandidatesCount;
  const totalRejectedCount = response.totalRejectedCandidates ?? loadedRejectedCount;
  const hasMoreCandidatesToLoad =
    calculationId != null &&
    matchesSavedResult &&
    (loadedCandidatesCount < totalCandidatesCount || loadedRejectedCount < totalRejectedCount);

  // Постепенная фоновая догрузка оставшихся кандидатов порциями после быстрого показа первых 50
  useEffect(() => {
    if (!hasMoreCandidatesToLoad || calculationId == null || bgLoadFailed) return;
    if (bgChunkOffset >= totalCandidatesCount && loadedRejectedCount >= totalRejectedCount) return;
    const controller = new AbortController();
    const { signal } = controller;
    const needCandidates =
      loadedCandidatesCount < totalCandidatesCount && bgChunkOffset < totalCandidatesCount;
    const needRejected = loadedRejectedCount < totalRejectedCount;

    const timer = window.setTimeout(() => {
      api
        .getCalculationCandidates(
          calculationId,
          {
            offset: needCandidates ? bgChunkOffset : totalCandidatesCount,
            limit: BACKGROUND_CHUNK,
            includeRejected: needRejected,
            rejectedOffset: loadedRejectedCount,
          },
          signal
        )
        .then((chunk) => {
          if (signal.aborted) return;
          setBgRetryCount(0);
          setBgLoadFailed(false);
          if (needCandidates) {
            setBgChunkOffset((prev) => prev + BACKGROUND_CHUNK);
          }
          if (chunk.candidates.length === 0 && chunk.rejectedCandidates.length === 0) return;

          setResponse((previous) => {
            const prevCandidates = previous.candidates ?? [];
            const prevRejected = previous.rejectedCandidates ?? [];
            let mergedCandidates = prevCandidates;
            if (chunk.candidates.length > 0) {
              const byKey = new Map<string, CalculationCandidate>();
              for (const item of prevCandidates) {
                const k =
                  item.candidateIndex != null
                    ? `idx:${item.candidateIndex}`
                    : `${item.gpuId}:${item.platformId}:${item.tp}:${item.sessionsPerCopy}`;
                byKey.set(k, item);
              }
              for (const item of chunk.candidates) {
                const k =
                  item.candidateIndex != null
                    ? `idx:${item.candidateIndex}`
                    : `${item.gpuId}:${item.platformId}:${item.tp}:${item.sessionsPerCopy}`;
                if (!byKey.has(k)) byKey.set(k, item);
              }
              mergedCandidates = [...byKey.values()].sort(
                (a, b) => (a.candidateIndex ?? 999_999) - (b.candidateIndex ?? 999_999)
              );
            }
            return {
              ...previous,
              candidates: mergedCandidates,
              rejectedCandidates: chunk.rejectedCandidates.length
                ? [...prevRejected, ...chunk.rejectedCandidates]
                : prevRejected,
              totalCandidates: chunk.totalCandidates,
              totalRejectedCandidates: chunk.totalRejectedCandidates,
            };
          });
        })
        .catch(() => {
          if (signal.aborted) return;
          if (bgRetryCount < 3) {
            setBgRetryCount((prev) => prev + 1);
          } else {
            setBgLoadFailed(true);
          }
        });
    }, bgRetryCount > 0 ? Math.min(2000, 500 * bgRetryCount) : 50);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [
    calculationId,
    hasMoreCandidatesToLoad,
    bgChunkOffset,
    bgRetryCount,
    bgLoadFailed,
    loadedCandidatesCount,
    loadedRejectedCount,
    totalCandidatesCount,
    totalRejectedCount,
  ]);

  const rows = useMemo(() => resultRows(response), [response]);
  const budgetRub = Number(budgetMln.replace(',', '.')) * 1_000_000;
  const filteredRows = useMemo(() => {
    const matched = rows.filter(
      (row) =>
        matchesQuery(candidateQuery, row.gpuName, row.platformName) &&
        (!budgetRub || (row.capexRub != null && row.capexRub <= budgetRub)) &&
        (!onlyTested ||
          [row.speed.ttft.text, row.speed.tpot.text].some(
            (text) => text === 'подтверждено тестом' || text === 'с поправкой'
          ))
    );
    matched.sort((a, b) => compareCandidates(a, b, sortKey));
    return matched;
  }, [rows, candidateQuery, budgetRub, onlyTested, sortKey]);

  const single = rows.length === 1;
  const isGrouped = groupByGpu && !single && !ownEquipment;

  const gpuGroups = useMemo(() => {
    const byGpu = new Map<string, CandidateRow[]>();
    for (const row of filteredRows) {
      const key = gpuGroupKey(row);
      const list = byGpu.get(key);
      if (list) list.push(row);
      else byGpu.set(key, [row]);
    }
    const groups = [...byGpu.entries()].map(([gpuKey, variants]) => {
      const chosenPlatform = selectedPlatformByGpu[gpuKey];
      const active =
        (chosenPlatform
          ? variants.find((variant) => platformChoiceKey(variant) === chosenPlatform)
          : undefined) ?? variants[0];
      return {
        gpuKey,
        variants,
        bestVariant: variants[0],
        active,
      };
    });
    groups.sort((a, b) => compareCandidates(a.bestVariant, b.bestVariant, sortKey));
    return groups;
  }, [filteredRows, selectedPlatformByGpu, sortKey]);

  const candidatePageCount = Math.max(
    1,
    Math.ceil((isGrouped ? gpuGroups.length : filteredRows.length) / RESULT_PAGE_SIZE)
  );
  const currentCandidatePage = Math.min(candidatePage, candidatePageCount);
  const pageEntries = isGrouped
    ? gpuGroups
        .slice(
          (currentCandidatePage - 1) * RESULT_PAGE_SIZE,
          currentCandidatePage * RESULT_PAGE_SIZE
        )
        .map((group) => ({ row: group.active, group }))
    : filteredRows
        .slice(
          (currentCandidatePage - 1) * RESULT_PAGE_SIZE,
          currentCandidatePage * RESULT_PAGE_SIZE
        )
        .map((row) => ({ row, group: undefined as (typeof gpuGroups)[number] | undefined }));

  const canCompare =
    calculationId != null &&
    rows.length >= 2 &&
    matchesSavedResult &&
    !rerunning &&
    !savingComparison;
  const canExport =
    calculationId != null &&
    (!ownEquipment || rows.length > 0) &&
    matchesSavedResult &&
    !rerunning &&
    !exporting;
  const versionId = response.settingsVersionId;
  const versionNumber =
    response.settingsVersionNumber ?? (version?.id === versionId ? version?.number : null);
  useEffect(() => {
    if (versionId == null || response.settingsVersionNumber != null) return;
    let active = true;
    api.getSettingsVersion(versionId).then(
      (snapshot) => {
        if (active) setVersion({ id: versionId, number: snapshot?.versionNumber ?? null });
      },
      () => {
        if (active) setVersion({ id: versionId, number: null });
      }
    );
    return () => {
      active = false;
    };
  }, [versionId, response.settingsVersionNumber]);

  const recommended = rows.find((row) => row.isSelected) ?? rows[0];
  const recommendedGroupActive =
    isGrouped && recommended
      ? gpuGroups.find((group) => group.gpuKey === gpuGroupKey(recommended))?.active
      : undefined;
  const best = rows.find((row) => row.key === expanded) ?? recommendedGroupActive ?? recommended;
  const warnings = (
    (best === recommended
      ? response.result?.warnings
      : (best?.result?.warnings ?? best?.warnings)) ?? []
  ).filter((warning) => displayText(warning));
  const rejected = response.rejectedCandidates ?? [];
  const onlyMemoryRejections =
    rejected.length > 0 && rejected.every(({ code }) => code === 'MEMORY_NOT_FIT');
  const horizon = best?.cost?.horizonYears ?? response.result?.cost?.horizonYears;
  const columns = candidateColumns(horizon);
  const checkedRows = rows.filter((row) => checked.includes(row.key));
  const modelName =
    displayText(data.modelName) ??
    displayText(best?.modelName) ??
    displayText(calculationInput?.model?.modelName) ??
    (ownEquipment ? ownEquipmentResultTitle : 'Результат подбора');
  const workload = workloadLabel(formData, calculationInput, response.result);
  const timestamp = response.createdAt ? new Date(response.createdAt) : null;
  const hasDate = timestamp && !Number.isNaN(timestamp.getTime());

  async function openComparison(candidates: CandidateRow[]) {
    if (!canCompare || calculationId == null || candidates.length !== 2) return;

    const [a, b] = candidates;
    const tab = window.open('about:blank', '_blank');
    if (tab) tab.opener = null;

    setSavingComparison(true);
    try {
      const comparison = await api.createComparison({
        name: 'Расчёт № ' + calculationId,
        author: username,
        variantA: { calculationId, candidateIndex: a.candidateIndex },
        variantB: { calculationId, candidateIndex: b.candidateIndex },
      });
      const path = '/compare/' + comparison.id;
      if (tab && !tab.closed) tab.location.replace(path);
      else navigate(path);
    } catch (cause) {
      tab?.close();
      toast.error(getApiError(cause).message || 'Не удалось сохранить сравнение.');
    } finally {
      setSavingComparison(false);
    }
  }

  async function exportCalculation() {
    if (!canExport || calculationId == null) return;

    setExporting(true);
    try {
      const file = await api.exportCalculationCsv(calculationId);
      await downloadResultCsv('calculation-' + calculationId + '.csv', file);
    } catch (cause) {
      toast.error(getApiError(cause).message || 'Не удалось скачать CSV расчёта.');
    } finally {
      setExporting(false);
    }
  }

  useEffect(() => {
    if (calculationId == null) return;
    const controller = new AbortController();
    api.getCalculationNewTests(calculationId, controller.signal).then(
      ({ testIds }) => setNewTests({ id: String(calculationId), testIds }),
      () => undefined
    );
    return () => controller.abort();
  }, [calculationId]);
  const freshTests = newTests?.id === String(calculationId) ? newTests.testIds : [];

  async function rerun() {
    if (calculationId == null) return;
    setRerunning(true);
    try {
      const repeated = await api.rerunCalculation(calculationId);
      setResponse((previous) => ({
        ...previous,
        ...repeated.rerunResult,
        settingsVersionId: repeated.settingsVersionId ?? previous.settingsVersionId,
      }));
      setMatchesSavedResult(repeated.identical);
      setBgChunkOffset(0);
      setBgRetryCount(0);
      setBgLoadFailed(false);
      setSelectedPlatformByGpu({});
      setChecked([]);
      setCandidatePage(1);
      setCandidateQuery('');
      setExpanded(null);
      toast.success(
        repeated.identical
          ? 'Повторный расчёт совпал с сохранённым'
          : 'Получен результат повторного расчёта'
      );
    } catch (cause) {
      const error = getApiError(cause);
      toast.error(error.message || 'Не удалось повторить расчёт');
    } finally {
      setRerunning(false);
    }
  }

  return (
    <div className="result-page mx-auto grid w-full min-w-0 max-w-[1680px] grid-cols-1 gap-5 p-4 md:p-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl font-bold">{modelName}</h1>
          {workload && <p className="mt-1 text-sm text-muted-foreground">{workload}</p>}
          <p className="mt-2 text-xs text-muted-foreground">
            {calculationId != null && <>Расчёт № {calculationId} · </>}
            {versionNumber != null
              ? 'Версия настроек № ' + versionNumber
              : versionId != null
                ? 'ID версии настроек ' + versionId
                : 'Версия настроек –'}
            {hasDate && (
              <>
                {' '}
                ·{' '}
                <time dateTime={response.createdAt ?? undefined}>
                  {timestamp.toLocaleString('ru-RU')}
                </time>
              </>
            )}
          </p>
        </div>
        <div className="flex flex-wrap gap-2 print:hidden">
          <Button
            variant="outline"
            type="button"
            disabled={rerunning || savingComparison || exporting || calculationId == null}
            onClick={rerun}
          >
            <RotateCw aria-hidden="true" className={rerunning ? 'animate-spin' : ''} />
            {rerunning ? 'Повторяем…' : 'Повторить расчёт'}
          </Button>
          <Button
            variant="outline"
            type="button"
            disabled={!copiedForm}
            onClick={() =>
              navigate(upgrade ? '/?task=upgrade' : ownEquipment ? '/?task=check' : '/', {
                state: { copiedForm },
              })
            }
          >
            <Copy aria-hidden="true" /> Скопировать в форму
          </Button>
        </div>
      </header>

      {freshTests.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
          <CircleAlert aria-hidden="true" className="size-5 shrink-0" />
          <p className="min-w-0 flex-1">
            После этого расчёта для его модели и карт появились тесты:{' '}
            {freshTests.slice(0, 5).map((id, index) => (
              <span key={id}>
                {index > 0 && ', '}
                <Link to={'/tests/' + id} className="font-medium text-link hover:underline">
                  № {id}
                </Link>
              </span>
            ))}
            {freshTests.length > 5 && ' и ещё ' + (freshTests.length - 5)}. Сохранённый расчёт их не
            учитывает – посчитайте заново.
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!copiedForm}
            onClick={() =>
              navigate(upgrade ? '/?task=upgrade' : ownEquipment ? '/?task=check' : '/', {
                state: { copiedForm },
              })
            }
          >
            <Copy aria-hidden="true" /> Посчитать заново
          </Button>
        </div>
      )}

      {ownEquipment ? (
        <OwnEquipmentResult
          result={response.result}
          input={calculationInput}
          hasCandidate={!!best}
          rejectedForMemory={!best && onlyMemoryRejections}
        />
      ) : (
        <>
          <div
            className={
              'flex items-start gap-3 rounded-xl px-4 py-3 ' +
              (best ? 'bg-green-100 text-green-950' : 'bg-amber-100 text-amber-950')
            }
          >
            {best ? (
              <CheckCircle2 aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
            ) : (
              <CircleAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
            )}
            <p className="font-semibold">
              {best
                ? [
                    best === recommended ? 'Рекомендованный вариант' : 'Выбранный вариант',
                    best.gpuName,
                    best.platformName,
                    best.tp != null ? 'TP = ' + formatNumber(best.tp) : null,
                    serversPerCopy(best.placement) > 1
                      ? 'копия на ' + formatNumber(serversPerCopy(best.placement)) + ' серверах'
                      : best.placement?.copiesPerServer != null
                        ? 'максимум копий на сервер – ' +
                          formatNumber(best.placement.copiesPerServer)
                        : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')
                : onlyMemoryRejections
                  ? 'Не помещается ни на одну GPU каталога.'
                  : 'Подходящая конфигурация не найдена.'}
            </p>
          </div>

          {upgrade && (
            <p className="text-sm text-muted-foreground">
              Серверов в наличии – {copiedForm.existing_servers}. Слотов GPU на сервер –{' '}
              {copiedForm.cards_per_server}. CAPEX включает все требуемые серверы и карты без вычета
              имеющегося оборудования.
            </p>
          )}
          {best && (
            <div className="grid gap-3 sm:grid-cols-3 print:grid-cols-3">
              {[
                [
                  'Серверов',
                  formatNumber(best.servers),
                  serversReason(best.placement, best.servers) ?? displayText(best.gpuName),
                ],
                [
                  'Достигаемый RPS',
                  formatNumber(best.achievedRps, 1),
                  workload &&
                    'Цель – ' +
                      formatNumber(
                        calculationInput?.load?.targetRps ??
                          formData?.rps ??
                          best.performance?.targetRps,
                        1
                      ),
                ],
                [
                  columns.at(-1)?.label ?? 'TCO',
                  formatMoney(best.totalTcoRub),
                  'CAPEX ' + formatMoney(best.capexRub),
                ],
              ].map(([label, value, hint]) => (
                <Card key={label} className="gap-1 bg-muted/60 px-4 py-3 shadow-none">
                  <p className="text-sm text-muted-foreground">{label}</p>
                  <p className="text-2xl font-semibold tabular-nums">{value}</p>
                  {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
                </Card>
              ))}
            </div>
          )}
        </>
      )}
      {warnings.length > 0 && (
        <ul className="list-disc space-y-1 rounded-xl border border-border bg-muted/50 py-3 pl-9 pr-4 text-sm">
          {warnings.map((warning, index) => (
            <li key={index}>{formatRejectionReason(warning)}</li>
          ))}
        </ul>
      )}

      <section aria-labelledby="candidate-heading" className="grid min-w-0 grid-cols-1 gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 id="candidate-heading" className="text-lg font-semibold">
              {single ? 'Конфигурация' : 'Кандидаты'}
            </h2>
            {!single && (
              <p className="text-xs text-muted-foreground">
                {isGrouped
                  ? `${gpuGroups.length} GPU · ${filteredRows.length} сборок`
                  : filteredRows.length === rows.length
                    ? rows.length
                    : filteredRows.length + ' из ' + rows.length}
                {hasMoreCandidatesToLoad && (
                  <span className="print:hidden">
                    {' из ' + totalCandidatesCount}
                    {bgLoadFailed ? (
                      <>
                        {' · не удалось догрузить '}
                        <button
                          type="button"
                          className="underline hover:text-foreground"
                          onClick={() => {
                            setBgLoadFailed(false);
                            setBgRetryCount(0);
                          }}
                        >
                          Повторить
                        </button>
                      </>
                    ) : (
                      ' · догружаем в фоне…'
                    )}
                  </span>
                )}
                {checkedRows.length > 0 && (
                  <span className="print:hidden">{' · выбрано ' + checkedRows.length}</span>
                )}
              </p>
            )}
            {!matchesSavedResult && (
              <p className="text-xs text-muted-foreground print:hidden">
                Повторный расчёт отличается от сохранённого. Создайте новый расчёт для сравнения и
                экспорта.
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            {rows.length > 1 && (
              <select
                aria-label="Сортировка кандидатов"
                value={sortKey}
                className="h-8 rounded-lg border bg-background px-2.5 text-xs"
                onChange={(event) => {
                  setSortKey(event.target.value as SortKey);
                  setCandidatePage(1);
                  setExpanded(null);
                }}
              >
                {candidateSorts.map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
            )}
            {rows.length > 1 && (
              <>
                <Button
                  variant="outline"
                  type="button"
                  disabled={!canCompare || checkedRows.length !== 2}
                  title="Отметьте две конфигурации для сравнения"
                  onClick={() => openComparison(checkedRows)}
                >
                  <Columns3 aria-hidden="true" /> Сравнить ({checkedRows.length}/2)
                </Button>
                <Button
                  variant="outline"
                  type="button"
                  disabled={!canCompare}
                  onClick={() =>
                    openComparison(
                      isGrouped && gpuGroups.length >= 2
                        ? gpuGroups.slice(0, 2).map((group) => group.active)
                        : rows.slice(0, 2)
                    )
                  }
                >
                  Сравнить два по TCO
                </Button>
              </>
            )}
            <Button
              variant="outline"
              type="button"
              disabled={!canExport}
              title={
                single
                  ? 'Скачать сохранённый расчёт'
                  : 'Скачать сохранённый расчёт со всеми кандидатами'
              }
              onClick={exportCalculation}
            >
              <Download aria-hidden="true" /> {exporting ? 'Скачиваем…' : 'Экспорт CSV'}
            </Button>
            {calculationId != null && role !== 'DEMO' && (
              <ShareLinkButton kind="calculations" id={calculationId} />
            )}
          </div>
        </div>

        {rows.length > 1 && (
          <div className="flex flex-wrap items-center gap-3">
            {rows.length > RESULT_PAGE_SIZE && (
              <ResultSearch
                label="Поиск по кандидатам"
                value={candidateQuery}
                onChange={(value) => {
                  setExpanded(null);
                  setCandidateQuery(value);
                  setCandidatePage(1);
                }}
              />
            )}
            <label className="flex items-center gap-2 text-sm">
              <span className="text-muted-foreground">Бюджет до</span>
              <Input
                inputMode="decimal"
                value={budgetMln}
                placeholder="любой"
                aria-label="Бюджет на вложения, млн ₽"
                onChange={(event) => {
                  setBudgetMln(event.target.value);
                  setCandidatePage(1);
                }}
                className="h-9 w-24"
              />
              <span className="text-muted-foreground">млн ₽</span>
            </label>
            <label className="flex items-center gap-2 text-sm">
              <Checkbox
                checked={onlyTested}
                onCheckedChange={(checked) => {
                  setOnlyTested(checked === true);
                  setCandidatePage(1);
                }}
              />
              Только подтверждённые тестами
            </label>
            {!single && !ownEquipment && (
              <div
                role="group"
                aria-label="Группировка сборок"
                className="inline-flex rounded-lg bg-muted p-0.5 text-xs"
              >
                <button
                  type="button"
                  onClick={() => {
                    setGroupByGpu(true);
                    setCandidatePage(1);
                  }}
                  className={cn(
                    'rounded-md px-2.5 py-1 font-medium transition-colors',
                    groupByGpu
                      ? 'bg-background text-foreground shadow-xs'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  По GPU ({gpuGroups.length})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setGroupByGpu(false);
                    setCandidatePage(1);
                  }}
                  className={cn(
                    'rounded-md px-2.5 py-1 font-medium transition-colors',
                    !groupByGpu
                      ? 'bg-background text-foreground shadow-xs'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  Все сборки ({filteredRows.length})
                </button>
              </div>
            )}
          </div>
        )}
        {rows.length ? (
          <div
            className="result-candidates relative min-w-0 rounded-xl border border-border"
            role="region"
            aria-labelledby="candidate-heading"
          >
            <table
              role="table"
              aria-label={single ? 'Конфигурация' : 'Кандидаты'}
              className={cn('result-candidates-table w-full text-xs', demo && 'compact-actions')}
            >
              <thead
                role="rowgroup"
                className="rounded-t-xl bg-muted/60 text-xs text-muted-foreground"
              >
                <tr role="row">
                  {!single && (
                    <th scope="col" role="columnheader" className="candidate-select p-2">
                      {checkedRows.length > 0 ? (
                        <button
                          type="button"
                          aria-label="Снять выбор"
                          title="Снять выбор"
                          className="grid size-5 place-items-center rounded hover:bg-background"
                          onClick={() => setChecked([])}
                        >
                          ×
                        </button>
                      ) : (
                        <span className="sr-only">Для сравнения</span>
                      )}
                    </th>
                  )}
                  <th scope="col" role="columnheader" className="candidate-toggle px-1">
                    <span className="sr-only">Детали</span>
                  </th>
                  {columns.map((column) => {
                    const heading = candidateHeading(column);
                    const shortHeading = shortCandidateHeadings[column.field];
                    return (
                      <th
                        key={column.field}
                        data-column={column.field}
                        scope="col"
                        role="columnheader"
                        aria-label={shortHeading ? heading : undefined}
                        title={shortHeading ? heading : undefined}
                        className={
                          // Однострочные заголовки – по центру двухэтажных (название + единица);
                          // числа – по правому краю, как сами значения
                          'px-1 py-3 align-middle font-medium ' +
                          (column.digits != null || column.money ? 'text-right' : 'text-left')
                        }
                      >
                        <span className="block whitespace-nowrap">
                          {shortHeading?.[0] ?? heading}
                        </span>
                        {shortHeading?.[1] && (
                          <span className="block text-[11px] font-normal whitespace-nowrap text-muted-foreground">
                            {shortHeading[1]}
                          </span>
                        )}
                      </th>
                    );
                  })}
                  <th
                    scope="col"
                    role="columnheader"
                    className="candidate-speed px-1 py-3 text-left align-middle font-medium"
                  >
                    <span className="block whitespace-nowrap">Статус скорости</span>
                  </th>
                  <th scope="col" role="columnheader" className="candidate-actions px-2">
                    <span className="sr-only">Действия</span>
                  </th>
                </tr>
              </thead>
              <tbody role="rowgroup">
                {pageEntries.map(({ row, group }, index) => {
                  const open = expanded === row.key;
                  const label = [row.gpuName, row.platformName].filter(Boolean).join(' · ');
                  const groupCheckedVariants =
                    isGrouped && group
                      ? group.variants.filter((variant) => checked.includes(variant.key))
                      : [];
                  const rowChecked = isGrouped
                    ? groupCheckedVariants.length > 0
                    : checked.includes(row.key);
                  return (
                    <Fragment key={isGrouped && group ? 'gpu-' + group.gpuKey : row.key}>
                      <tr
                        role="row"
                        onClick={(event) => {
                          const target = event.target as HTMLElement;
                          if (
                            !event.currentTarget.contains(target) ||
                            target.closest(
                              'button,a,input,select,[role=checkbox],.candidate-actions,.candidate-speed,.candidate-platform-picker'
                            ) ||
                            window.getSelection()?.toString()
                          )
                            return;
                          setExpanded(open ? null : row.key);
                        }}
                        className={
                          'candidate-row cursor-pointer border-t border-border ' +
                          (row === best
                            ? 'bg-green-50/80 dark:bg-green-900/20'
                            : 'hover:bg-muted/40')
                        }
                      >
                        {!single && (
                          <td role="cell" className="candidate-select p-2">
                            <Checkbox
                              aria-label={'Выбрать ' + label}
                              checked={rowChecked}
                              disabled={!rowChecked && checkedRows.length >= 2}
                              onCheckedChange={(value) => {
                                if (isGrouped && group) {
                                  const variantKeys = new Set(group.variants.map((v) => v.key));
                                  setChecked((current) =>
                                    value
                                      ? [...current.filter((key) => !variantKeys.has(key)), row.key]
                                      : current.filter((key) => !variantKeys.has(key))
                                  );
                                } else {
                                  setChecked((current) =>
                                    value
                                      ? [...current, row.key]
                                      : current.filter((key) => key !== row.key)
                                  );
                                }
                              }}
                            />
                          </td>
                        )}
                        <td role="cell" className="candidate-toggle px-1">
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            type="button"
                            aria-expanded={open}
                            aria-controls={open ? 'candidate-details-' + index : undefined}
                            aria-label={(open ? 'Свернуть детали ' : 'Раскрыть детали ') + label}
                            onClick={() => setExpanded(open ? null : row.key)}
                          >
                            <ChevronDown className={open ? '' : '-rotate-90'} aria-hidden="true" />
                          </Button>
                        </td>
                        {columns.map((column) =>
                          column.field === 'gpuName' ? (
                            <th
                              key={column.field}
                              data-column={column.field}
                              scope="row"
                              role="rowheader"
                              className="px-1 py-3 text-left font-semibold"
                            >
                              {displayText(row.gpuName) ?? '–'}
                              {upgrade && row.servers != null && (
                                <span className="block text-xs font-normal text-muted-foreground">
                                  {row.servers > Number(copiedForm.existing_servers)
                                    ? '+' +
                                      (row.servers - Number(copiedForm.existing_servers)) +
                                      ' серв.'
                                    : 'Серверов хватает'}
                                </span>
                              )}
                            </th>
                          ) : column.field === 'platformName' &&
                            isGrouped &&
                            group &&
                            group.variants.length > 1 ? (
                            <td
                              key={column.field}
                              data-column={column.field}
                              role="cell"
                              className="px-1 py-2"
                            >
                              <span className="candidate-cell-label" aria-hidden="true">
                                {candidateHeading(column)}
                              </span>
                              <PlatformVariantPicker
                                gpuName={row.gpuName}
                                variants={group.variants}
                                active={row}
                                bestVariant={group.bestVariant}
                                checkedKeys={checked}
                                maxCheckedReached={checkedRows.length >= 2}
                                onSelect={(nextVariant) => {
                                  setSelectedPlatformByGpu((previous) => ({
                                    ...previous,
                                    [group.gpuKey]: platformChoiceKey(nextVariant),
                                  }));
                                  if (expanded === row.key) {
                                    setExpanded(nextVariant.key);
                                  }
                                  if (
                                    groupCheckedVariants.length === 1 &&
                                    groupCheckedVariants[0].key === row.key
                                  ) {
                                    setChecked((current) =>
                                      current.map((key) =>
                                        key === row.key ? nextVariant.key : key
                                      )
                                    );
                                  }
                                }}
                                onToggleCompare={(variant) =>
                                  setChecked((current) =>
                                    current.includes(variant.key)
                                      ? current.filter((key) => key !== variant.key)
                                      : current.length < 2
                                        ? [...current, variant.key]
                                        : current
                                  )
                                }
                              />
                            </td>
                          ) : (
                            <td
                              key={column.field}
                              data-column={column.field}
                              role="cell"
                              className={
                                'px-1 py-3 tabular-nums ' +
                                (column.digits != null || column.money ? 'text-right' : '')
                              }
                            >
                              <span className="candidate-cell-label" aria-hidden="true">
                                {candidateHeading(column)}
                              </span>
                              {displayCandidateValue(row, column)}
                              {/* Копия на нескольких серверах: «копий × серверов на копию» */}
                              {column.field === 'servers' && serversPerCopy(row.placement) > 1 && (
                                <span
                                  className="block text-[11px] text-muted-foreground"
                                  title={serversReason(row.placement, row.servers) ?? undefined}
                                >
                                  {Math.floor((row.servers ?? 0) / serversPerCopy(row.placement))} ×{' '}
                                  {serversPerCopy(row.placement)}
                                </span>
                              )}
                            </td>
                          )
                        )}
                        <td role="cell" className="candidate-speed px-1 py-3">
                          <span className="candidate-cell-label" aria-hidden="true">
                            Статус скорости
                          </span>
                          <div className="candidate-speed-value">
                            <SpeedBadge row={row} onOpenTest={setOpenTestId} />
                          </div>
                        </td>
                        <td role="cell" className="candidate-actions py-3 pl-1 pr-3">
                          <div className="flex items-center justify-end gap-1">
                            {row.canSendToTest ? (
                              <StandTestButton
                                row={row}
                                calculationId={calculationId}
                                calculationInput={calculationInput}
                                formData={formData}
                                jobs={standJobs}
                                onCreated={(job) => setStandJobs((prev) => [job, ...prev])}
                              />
                            ) : row.gpuId != null ? (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={loadingGpuId === row.gpuId}
                                onClick={() => void openModelsForCandidate(row)}
                              >
                                Подходящие LLM
                              </Button>
                            ) : canSavePreset ? (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => setPresetCandidate(row)}
                              >
                                В пресет
                              </Button>
                            ) : null}

                            {((row.canSendToTest && row.gpuId != null) ||
                              (upgrade && row.gpuId != null) ||
                              (canSavePreset && (row.canSendToTest || row.gpuId != null))) && (
                              <Popover>
                                <PopoverTrigger asChild>
                                  <Button
                                    type="button"
                                    size="icon-sm"
                                    variant="outline"
                                    className="candidate-actions-more shrink-0"
                                    aria-label="Дополнительные действия со сборкой"
                                  >
                                    <MoreHorizontal className="size-4" aria-hidden="true" />
                                  </Button>
                                </PopoverTrigger>
                                <PopoverContent align="end" className="w-48 p-1">
                                  <div className="flex flex-col gap-0.5">
                                    {row.canSendToTest && row.gpuId != null && (
                                      <Button
                                        type="button"
                                        size="sm"
                                        variant="ghost"
                                        className="w-full justify-start font-normal"
                                        disabled={loadingGpuId === row.gpuId}
                                        onClick={() => void openModelsForCandidate(row)}
                                      >
                                        Подходящие LLM
                                      </Button>
                                    )}
                                    {row.gpuId != null && (
                                      <Button
                                        type="button"
                                        size="sm"
                                        variant="ghost"
                                        className="w-full justify-start font-normal"
                                        title="Открыть эту сборку в «Своём оборудовании»: поменять карты, серверы или точность и пересчитать"
                                        onClick={() =>
                                          navigate('/?task=check', {
                                            state: {
                                              // Сразу посчитать эту сборку как есть, дальше правят поля слева
                                              autoRun: true,
                                              copiedForm: {
                                                ...copiedForm,
                                                equipment_mode: 'manual',
                                                gpu: String(row.gpuId),
                                                server_platform:
                                                  row.platformId != null
                                                    ? String(row.platformId)
                                                    : 'auto',
                                                weight_precision:
                                                  row.weightsPrecision ??
                                                  copiedForm?.weight_precision,
                                                existing_servers:
                                                  row.servers != null
                                                    ? String(row.servers)
                                                    : copiedForm?.existing_servers,
                                                cards_per_server:
                                                  cardsInServer(row.placement, row.totalCards) !=
                                                  null
                                                    ? String(
                                                        cardsInServer(row.placement, row.totalCards)
                                                      )
                                                    : copiedForm?.cards_per_server,
                                              },
                                            },
                                          })
                                        }
                                      >
                                        Изменить вручную
                                      </Button>
                                    )}
                                    {canSavePreset && (
                                      <Button
                                        type="button"
                                        size="sm"
                                        variant="ghost"
                                        className="w-full justify-start font-normal"
                                        onClick={() => setPresetCandidate(row)}
                                      >
                                        Сохранить как пресет
                                      </Button>
                                    )}
                                  </div>
                                </PopoverContent>
                              </Popover>
                            )}
                          </div>
                        </td>
                      </tr>
                      {open && (
                        <tr
                          id={'candidate-details-' + index}
                          role="row"
                          className="candidate-details-row border-t border-border bg-muted/50"
                        >
                          <td
                            role="cell"
                            colSpan={columns.length + (single ? 3 : 4)}
                            className="p-3"
                          >
                            <CandidateDetails row={row} />
                            {effectiveInput && (
                              <SensitivityCharts input={effectiveInput} row={row} />
                            )}
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
            {filteredRows.length === 0 && (
              <p className="px-4 py-3 text-sm text-muted-foreground">Ничего не найдено.</p>
            )}
          </div>
        ) : (
          <p className="rounded-xl border border-border px-4 py-3 text-sm text-muted-foreground">
            Список кандидатов пуст.
          </p>
        )}
        <PaginationBar
          page={currentCandidatePage}
          pageSize={RESULT_PAGE_SIZE}
          total={isGrouped ? gpuGroups.length : filteredRows.length}
          onPageChange={(page) => {
            setCandidatePage(page);
            setExpanded(null);
          }}
        />
      </section>

      {rejected.length > 0 && <RejectedCandidates rows={rejected} input={effectiveInput} />}
      {openTestId && <TestDetailsDialog id={openTestId} onClose={() => setOpenTestId(null)} />}
      {canSavePreset && presetCandidate && (
        <CandidatePresetDialog
          key={presetCandidate.key}
          candidate={presetCandidate}
          calculationId={calculationId}
          createdAt={response.createdAt}
          settingsVersionId={versionId}
          ownEquipment={ownEquipment}
          fromRerun={!matchesSavedResult}
          equipmentCards={calculationInput?.equipment?.cardsPerServer}
          onClose={() => setPresetCandidate(null)}
        />
      )}
      {modelsTarget && (
        <GpuModelsDialog
          gpu={modelsTarget.gpu}
          cardsPerServer={modelsTarget.cardsPerServer}
          platformName={modelsTarget.platformName}
          initialWeightsPrecision={effectiveInput?.weightsPrecision ?? copiedForm?.weight_precision}
          initialRequest={effectiveInput?.load?.inputTokens}
          initialResponse={effectiveInput?.load?.outputTokens}
          initialSessions={effectiveInput?.load?.totalSessions ?? undefined}
          onSelectModel={(modelId, precision, load) =>
            navigate('/?task=check', {
              state: {
                copiedForm: {
                  ...copiedForm,
                  equipment_mode: 'manual',
                  model: String(modelId),
                  ...load,
                  weight_precision: precision,
                  gpu: String(modelsTarget.row.gpuId),
                  server_platform:
                    modelsTarget.row.platformId != null
                      ? String(modelsTarget.row.platformId)
                      : (copiedForm?.server_platform ?? 'auto'),
                  cards_per_server: String(modelsTarget.cardsPerServer),
                  existing_servers: String(
                    modelsTarget.row.servers ?? copiedForm?.existing_servers ?? 1
                  ),
                },
              },
            })
          }
          onClose={() => setModelsTarget(null)}
        />
      )}
    </div>
  );
}

function SavedResult({ calculationId }: { calculationId: string }) {
  const [data, setData] = useState<ResultState | { error: string } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;

    api.getCalculation(calculationId, signal, { candidateLimit: 50 }).then(
      (result) => {
        if (signal.aborted) return;
        setData(
          result
            ? { result, calculationInput: result.request ?? undefined }
            : { error: 'Сохранённый расчёт не найден.' }
        );
      },
      (cause: unknown) => {
        if (!signal.aborted) {
          setData({ error: getApiError(cause).message || 'Не удалось загрузить расчёт.' });
        }
      }
    );

    return () => controller.abort();
  }, [calculationId]);

  if (data && !('error' in data)) return <ResultContent data={data} />;

  return (
    <div className="mx-auto w-full max-w-[1200px] space-y-3 p-6">
      <h1 className="text-xl font-bold">Результат расчёта</h1>
      {data ? (
        <>
          <p role="alert" className="text-destructive">
            {data.error}
          </p>
          <Button asChild>
            <Link to="/history">К истории расчётов</Link>
          </Button>
        </>
      ) : (
        <p role="status">Загружаем сохранённый расчёт…</p>
      )}
    </div>
  );
}

export default function ResultPage() {
  const { state, key } = useLocation();
  const [params] = useSearchParams();
  const calculationId = params.get('calculationId');
  const data = state as ResultState | null;

  if (calculationId && /^[1-9]\d*$/.test(calculationId)) {
    return <SavedResult key={calculationId} calculationId={calculationId} />;
  }

  if (!data?.result) {
    return (
      <div className="mx-auto w-full max-w-[1200px] space-y-3 p-6">
        <h1 className="text-xl font-bold">Результат подбора</h1>
        <p className="text-sm text-muted-foreground">Результат расчёта не найден.</p>
        <Button asChild>
          <Link to="/">Вернуться к подбору</Link>
        </Button>
      </div>
    );
  }

  return <ResultContent key={key} data={data} />;
}
