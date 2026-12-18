import type {
  CalculationCandidate,
  CalculationResponse,
  CalculationTest,
  MemoryAlternatives,
  PlacementDetails,
} from '@/api-types';

import { testSourceMeta } from '@/components/tests/testFields';
import { displayText } from '@/lib/utils';

const exactNumber = (value: unknown) =>
  (typeof value !== 'number' && typeof value !== 'string') ||
  !displayText(value) ||
  !Number.isFinite(Number(value))
    ? null
    : Number(value);

/** Сколько вариантов просить в первом ответе: остальное страница результата догрузит сама. */
export const FIRST_CANDIDATES = 50;

export function formatNumber(value: unknown, digits = 0) {
  const number = exactNumber(value);
  return number == null
    ? '–'
    : number.toLocaleString('ru-RU', {
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
      });
}

export function fittingQuantizationOptions(alternatives?: MemoryAlternatives | null) {
  return (alternatives?.quantized ?? []).flatMap((option) => {
    const { fitsNow, cardsPerServer, gpuSupported, modelHasVariant, totalGb } = option;
    if (gpuSupported === false || (!fitsNow && cardsPerServer == null)) return [];

    const placement = fitsNow
      ? totalGb == null
        ? 'Модель помещается в видеопамять'
        : `Для размещения модели нужно ${formatNumber(totalGb, 1)} ГБ видеопамяти`
      : `Для размещения модели нужно ${formatNumber(cardsPerServer)} GPU на сервер`;

    return [
      {
        ...option,
        detail:
          modelHasVariant === false ? `${placement}. Добавьте вариант весов в каталог.` : placement,
      },
    ];
  });
}

export function configurationLabel({
  gpuName,
  platformName,
  tp,
}: {
  gpuName?: string | null;
  platformName?: string | null;
  tp?: number | null;
}) {
  return [displayText(gpuName), displayText(platformName), tp != null ? 'TP ' + tp : null]
    .filter(Boolean)
    .join(' + ');
}

function formatMillions(value: unknown) {
  const number = exactNumber(value);
  return number == null ? null : formatNumber(number / 1_000_000, 2);
}

export function formatMoney(value: unknown) {
  const millions = formatMillions(value);
  return millions == null ? '–' : millions + ' млн ₽';
}

const speedStatuses = {
  confirmed: { text: 'подтверждено тестом', style: 'bg-green-100 text-green-900' },
  adjusted: { text: 'с поправкой', style: 'bg-amber-100 text-amber-950' },
  estimate: { text: 'оценка', style: 'bg-secondary text-secondary-foreground' },
  unavailable: { text: 'не рассчитано', style: 'bg-secondary text-muted-foreground' },
};

type SpeedLevel = keyof typeof speedStatuses;

function speedLevel(value?: string | null): SpeedLevel {
  const level = value?.trim().toLowerCase() ?? '';
  if (['test', 'confirmed', 'подтверждено тестом'].includes(level)) return 'confirmed';
  if (['adjusted', 'с поправкой'].includes(level)) return 'adjusted';
  if (['estimate', 'оценка'].includes(level)) return 'estimate';
  return 'unavailable';
}

function sameCandidate(candidate: CalculationCandidate, selected?: CalculationCandidate | null) {
  return (
    selected != null &&
    (candidate.gpuId ?? candidate.gpuName) === (selected.gpuId ?? selected.gpuName) &&
    (candidate.platformId ?? candidate.platformName) ===
      (selected.platformId ?? selected.platformName) &&
    candidate.tp === selected.tp
  );
}

export function resultRows(response: CalculationResponse) {
  const { selected } = response;
  const candidates = response.candidates?.length ? response.candidates : selected ? [selected] : [];
  return candidates
    .map((candidate, index) => {
      const isSelected = sameCandidate(candidate, selected);
      const selectedResult = isSelected ? response.result : null;
      const memory = candidate.result?.memory ?? candidate.memory ?? selectedResult?.memory;
      const performance =
        candidate.result?.performance ?? candidate.performance ?? selectedResult?.performance;
      const placement =
        candidate.result?.placement ?? candidate.placement ?? selectedResult?.placement;
      const cost = candidate.result?.cost ?? candidate.cost ?? selectedResult?.cost;
      const yearlyCosts =
        candidate.result?.yearlyCosts ?? candidate.yearlyCosts ?? selectedResult?.yearlyCosts;
      const level =
        performance?.speedLevel ??
        performance?.speedStatus ??
        candidate.speedLevel ??
        candidate.speedStatus;
      const split = level?.match(/^TTFT:\s*([^;]+);\s*TPOT:\s*(.+)$/i);
      const ttftLevel = speedLevel(performance?.ttftLevel ?? split?.[1] ?? level);
      const tpotLevel = speedLevel(performance?.tpotLevel ?? split?.[2] ?? level);
      return {
        ...candidate,
        key: candidate.id ?? [candidate.gpuId, candidate.platformId, candidate.tp, index].join('-'),
        isSelected,
        candidateIndex: response.candidates?.length ? index : null,
        totalCards: placement?.totalCards ?? candidate.totalCards,
        servers: placement?.servers ?? candidate.servers,
        racks: placement?.racks ?? candidate.racks,
        totalPowerKw: placement?.totalPowerKw ?? candidate.totalPowerKw,
        ttftMs: performance?.ttftMs ?? candidate.ttftP99Ms ?? candidate.ttftMs,
        tpotMs: performance?.tpotMs ?? candidate.tpotP99Ms ?? candidate.tpotMs,
        achievedRps: performance?.achievedRps ?? candidate.achievedRps,
        capexRub: cost?.capexRub ?? candidate.capexRub,
        totalTcoRub: cost?.totalTcoRub ?? candidate.totalTcoRub,
        speed: { ttft: speedStatuses[ttftLevel], tpot: speedStatuses[tpotLevel] },
        canSendToTest:
          performance?.canSendToTest ?? (ttftLevel === 'estimate' || tpotLevel === 'estimate'),
        tests: performance?.usedTests?.length ? performance.usedTests : (candidate.tests ?? []),
        memory,
        performance,
        placement,
        cost,
        yearlyCosts,
      };
    })
    .sort((a, b) => {
      const aCost = exactNumber(a.totalTcoRub);
      const bCost = exactNumber(b.totalTcoRub);
      if (aCost == null) return bCost == null ? 0 : 1;
      return bCost == null ? -1 : aCost - bCost;
    });
}

export type CandidateRow = ReturnType<typeof resultRows>[number];
export interface CandidateColumn {
  field:
    | 'gpuName'
    | 'platformName'
    | 'tp'
    | 'sessionsPerCopy'
    | 'totalCards'
    | 'servers'
    | 'racks'
    | 'totalPowerKw'
    | 'ttftMs'
    | 'tpotMs'
    | 'achievedRps'
    | 'capexRub'
    | 'totalTcoRub';
  label: string;
  digits?: number;
  money?: boolean;
}

const russianPluralRules = new Intl.PluralRules('ru');

export function candidateColumns(horizon?: number | null): CandidateColumn[] {
  const yearCases: Partial<Record<Intl.LDMLPluralRule, string>> = {
    one: 'год',
    few: 'года',
    many: 'лет',
    other: 'лет',
  };
  const tco =
    horizon == null
      ? 'TCO'
      : 'TCO за ' +
        formatNumber(horizon) +
        ' ' +
        (yearCases[russianPluralRules.select(horizon)] ?? yearCases.other);
  return [
    { field: 'gpuName', label: 'GPU' },
    { field: 'platformName', label: 'Платформа' },
    { field: 'tp', label: 'TP', digits: 0 },
    { field: 'sessionsPerCopy', label: 'Батч', digits: 0 },
    { field: 'totalCards', label: 'Карт всего', digits: 0 },
    { field: 'servers', label: 'Серверов всего', digits: 0 },
    { field: 'racks', label: 'Стоек', digits: 0 },
    { field: 'totalPowerKw', label: 'Мощность, кВт', digits: 1 },
    { field: 'ttftMs', label: 'TTFT p99, мс', digits: 2 },
    { field: 'tpotMs', label: 'TPOT p99, мс', digits: 3 },
    { field: 'achievedRps', label: 'Достигнутый RPS', digits: 1 },
    { field: 'capexRub', label: 'CAPEX', money: true },
    { field: 'totalTcoRub', label: tco, money: true },
  ];
}

export function displayCandidateValue(row: CandidateRow, column: CandidateColumn) {
  const value = row[column.field];
  if (column.field === 'totalCards' && value == null && row.gpuCount != null) {
    return formatNumber(row.gpuCount) + ' на копию';
  }
  if (column.money) return formatMillions(value) ?? '–';
  if (column.digits != null) return formatNumber(value, column.digits);
  return displayText(value) ?? '–';
}

const additionalRacksWarning =
  /Необходимо дополнительно\s+(\d+)\s+(?:стойку|стойки|стойка|стоек)(?!\p{L})/iu;

export function reportedAdditionalRacks(warnings?: string[] | null) {
  for (const warning of warnings ?? []) {
    const count = additionalRacksWarning.exec(warning)?.[1];
    if (count != null) return Number(count);
  }
  return null;
}

const rejectionReasons: Record<string, string> = {
  UNSUPPORTED_PRECISION: 'GPU не поддерживает выбранную точность',
  MISSING_GPU_DATA: 'Для GPU не хватает данных',
  MISSING_PLATFORM_DATA: 'Для сборки не хватает данных',
  PLATFORM_NOT_FOUND: 'Подходящая сборка не найдена',
  MEMORY_NOT_FIT: 'Модель не помещается в видеопамять',
  PERFORMANCE_NOT_FIT: 'Конфигурация не укладывается в требования по скорости',
  CALCULATION_ERROR: 'Не удалось рассчитать конфигурацию',
  NOT_SELECTED: 'Конфигурация не прошла подбор',
};

export function formatRejectionReason(reason?: string | null, code?: string | null) {
  const text = displayText(reason);
  const key =
    text && /^[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+$/.test(text) ? text : (displayText(code) ?? '');
  const known = Object.hasOwn(rejectionReasons, key) ? rejectionReasons[key] : null;
  const label = text && text !== key ? text : (known ?? 'Причина не указана');
  return label
    .replace(additionalRacksWarning, (_, value: string) => {
      const count = Number(value);
      const plural = russianPluralRules.select(count);
      const noun = plural === 'one' ? 'стойку' : plural === 'few' ? 'стойки' : 'стоек';
      return 'Нужно добавить ' + formatNumber(count) + ' ' + noun;
    })
    .replace(
      /(-?\d+(?:[ \u00a0\u202f]\d{3})*(?:[.,]\d+)?)\s+(мс|ГБ|кВт)(?![\p{L}\d])/gu,
      (_, value: string, unit: string) => {
        const numericValue = Number(value.replace(/\s/g, '').replace(',', '.'));
        const digits = unit === 'мс' ? (Number.isInteger(numericValue) ? 0 : 2) : 1;
        return formatNumber(numericValue, digits) + ' ' + unit;
      }
    );
}

type CsvCell = string | number | null | undefined;

interface CalculationCsvMetadata {
  createdAt?: string | null;
  settingsVersionNumber?: number | null;
}

export function csvNumber(value: unknown, digits = 0) {
  const number = exactNumber(value);
  return number == null ? 'нет данных' : Number(number.toFixed(digits));
}

const csvDateFormat = new Intl.DateTimeFormat('ru-RU', {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});

function csvDate(value?: string | null) {
  const date = value ? new Date(value) : null;
  return date && Number.isFinite(date.getTime()) ? csvDateFormat.format(date) : 'нет данных';
}

function csvCell(value: CsvCell) {
  if (value == null) return '';
  if (typeof value === 'number')
    return Number.isFinite(value) ? String(value).replace('.', ',') : '';
  const safeText = /^\s*[=+\-@]/.test(value) ? "'" + value : value;
  return '"' + safeText.replaceAll('"', '""') + '"';
}

export function downloadCalculationCsv(
  fileName: string,
  records: CsvCell[][],
  metadata?: CalculationCsvMetadata
) {
  const header = metadata
    ? [
        ['Дата расчёта', csvDate(metadata.createdAt)],
        ['Версия настроек', metadata.settingsVersionNumber ?? 'нет данных'],
        [],
      ]
    : [];
  const csv = [...header, ...records].map((record) => record.map(csvCell).join(';')).join('\r\n');
  downloadBlob(fileName, new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' }));
}

export function downloadBlob(fileName: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

export function testLabel(test: CalculationTest) {
  return (
    [
      test.id != null ? '№ ' + test.id : null,
      displayText(test.name),
      testSourceMeta(test.sourceType)?.label,
    ]
      .filter(Boolean)
      .join(' · ') || 'Тест без названия'
  );
}

/** Заявка на тест ещё не завершена: вторую на ту же конфигурацию не отправляем. */
export const isActiveStandJob = ({ status }: { status: string }) =>
  status === 'QUEUED' || status === 'ASSIGNED' || status === 'RUNNING';

/** На скольких серверах одна копия: больше 1 – копия на кластере (TP внутри сервера, PP между ними). */
export function serversPerCopy(placement?: PlacementDetails | null) {
  return Math.max(1, placement?.serversPerCopy ?? 1);
}

/** Сколько копий целиком встаёт на servers серверов, без вычета резерва. */
export function copiesOnServers(placement: PlacementDetails | null | undefined, servers: number) {
  const perCopy = serversPerCopy(placement);
  if (perCopy > 1) return Math.floor(servers / perCopy);
  return placement?.copiesPerServer != null ? servers * placement.copiesPerServer : null;
}

const copiesForm = (n: number) =>
  n % 10 === 1 && n % 100 !== 11
    ? 'копия'
    : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14)
      ? 'копии'
      : 'копий';

/**
 * Почему серверов больше одного. Модель помещается в один сервер – остальные только под нагрузку.
 * Не помещается – одна копия занимает несколько серверов, а копий может быть несколько.
 */
export function serversReason(
  placement: PlacementDetails | null | undefined,
  servers?: number | null
) {
  if (servers == null || servers <= 1) return null;
  const perCopy = serversPerCopy(placement);
  if (perCopy > 1) {
    const copies = Math.floor(servers / perCopy);
    const serversWord =
      perCopy % 10 >= 2 && perCopy % 10 <= 4 && (perCopy % 100 < 12 || perCopy % 100 > 14)
        ? 'сервера'
        : 'серверов';
    return `${copies} ${copiesForm(copies)} по ${perCopy} ${serversWord} – модель не помещается в один`;
  }
  return 'Модель помещается в один сервер, остальные – под нагрузку';
}

/** Сколько карт занято в одном сервере. */
export function cardsInServer(placement?: PlacementDetails | null, totalCards?: number | null) {
  const perCopy = serversPerCopy(placement);
  if (perCopy > 1 && placement?.cardsPerCopy) return placement.cardsPerCopy / perCopy;
  return placement?.copiesPerServer && placement?.cardsPerCopy && totalCards
    ? Math.min(totalCards, placement.copiesPerServer * placement.cardsPerCopy)
    : null;
}
