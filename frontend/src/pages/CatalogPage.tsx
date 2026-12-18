import { catalogAge } from '@/lib/catalogAge';
import { Fragment, useEffect, useState, type ReactNode } from 'react';
import { Icon } from '@iconify/react';
import { ArrowUpRight, Link2, CircleAlert } from 'lucide-react';
import { Link, useNavigate, useOutletContext, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { api, getApiError, type AuthUser } from '@/api';
import type {
  BenchmarkTest,
  CatalogPayload,
  CatalogRecord,
  CatalogRow,
  CatalogType,
} from '@/api-types';
import CatalogEntryDialog from '@/components/catalog/CatalogEntryDialog';
import { gpuFormats, weightFormats } from '@/components/catalog/catalogFormats';
import CatalogApiImportDialog from '@/components/catalog/CatalogApiImportDialog';
import CatalogImportDialog from '@/components/catalog/CatalogImportDialog';
import CatalogLookup from '@/components/catalog/CatalogLookup';
import CatalogModelVariants from '@/components/catalog/CatalogModelVariants';
import CatalogPagination from '@/components/catalog/CatalogPagination';
import ConfigurationTestLinks from '@/components/tests/ConfigurationTestLinks';
import { isMeasuredTestSource } from '@/components/tests/testFields';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import FavoriteStar from '@/components/FavoriteStar';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { searchGpuSpecs, searchHuggingFaceModels } from '@/lib/catalogLookup';
import GpuModelsDialog, { type GpuModelsTarget } from '@/components/catalog/GpuModelsDialog';
import PlatformDetailsDialog from '@/components/catalog/PlatformDetailsDialog';
import { parseSources } from '@/lib/sources';
import { groupByPrecision, parseWeightVariants } from '@/lib/weightVariants';
import { cn, displayText } from '@/lib/utils';

const numberFormat = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 20 });
const pluralRules = new Intl.PluralRules('ru-RU');
const priceMillionsFormat = new Intl.NumberFormat('ru-RU', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const formatNumber = (value?: number | null) => {
  const text = displayText(value);
  return text && Number.isFinite(Number(text)) ? numberFormat.format(Number(text)) : 'нет данных';
};

const types = {
  model: { label: 'Модели', load: api.getModels, endpoint: '/models', cacheKey: 'models', importKey: 'models' },
  gpu: { label: 'GPU', load: api.getGpus, endpoint: '/gpus', cacheKey: 'gpus', importKey: 'gpus' },
  platform: {
    label: 'Сборки',
    load: api.getPlatforms,
    endpoint: '/platforms',
    cacheKey: 'platforms',
    importKey: 'platforms',
  },
  config: {
    label: 'Конфигурации LLM',
    load: api.getConfigurations,
    endpoint: '/configurations',
    cacheKey: 'configurations',
    importKey: 'configurations',
  },
};

const configurationTypes = {
  PRESET: 'Без тестов',
  BUILD: 'С тестами',
};

/** Чем является сборка: с тестами, сервер заказчика (из платформы с картами) или сохранённый вариант. */
function configurationKindLabel(item: CatalogRow) {
  if (item.configurationType === 'BUILD') return 'С тестами';
  return item.fromPlatformId != null ? 'Сборка заказчика' : 'Сохранённый вариант';
}

const defaultCatalogTab: CatalogType = 'model';
const catalogTypes = Object.keys(types) as CatalogType[];
const gpuFp8Options: [string, string][] = [
  ['yes', 'С поддержкой FP8'],
  ['no', 'Без поддержки FP8'],
  ['unknown', 'Поддержка FP8 неизвестна'],
];

function gpuFp8Support(gpu: CatalogRow) {
  const formats = gpu.supportedPrecisions?.toUpperCase().split(/[,;/|\s]+/) ?? [];
  if (formats.includes('FP8') || (gpu.tflopsFp8 ?? 0) > 0) return 'yes';
  return formats.some((format) => gpuFormats.includes(format)) ? 'no' : 'unknown';
}

function gpuFormFactorOptions(gpus: CatalogRow[]): [string, string][] {
  const options = new Map<string, string>();
  for (const gpu of gpus) {
    const formFactor = displayText(gpu.formFactor);
    if (formFactor) options.set(formFactor.toUpperCase(), formFactor);
  }
  return [...options].sort(([, left], [, right]) => left.localeCompare(right));
}

type CatalogColumn = [
  label: string,
  render: (item: CatalogRow) => ReactNode,
  options?: { numeric?: boolean; hint?: string; width?: string },
];

function modelWeightPrecisions(item: CatalogRow) {
  const [formats] = (item.precisions ?? '').split(/\s+[—–-]\s+/, 1);
  return [
    ...new Set(
      formats
        .toUpperCase()
        .split(/[,;/|\s]+/)
        .filter((format) => weightFormats.includes(format))
    ),
  ];
}

const nameColumn: CatalogColumn = [
  'Название',
  (item) => (
    <div
      className="mx-auto max-w-[200px] whitespace-normal [overflow-wrap:anywhere]"
      title={item.name}
    >
      {item.name}
    </div>
  ),
];

function modelNameWithoutNamespace(name: string) {
  return name.trim().replace(/^[\w.-]+\/(?=[\w.-]+$)/, '');
}

function shortModelName(name: string) {
  const cleanName = modelNameWithoutNamespace(name);
  return (
    cleanName
      .replace(/[-_\s]+(?:instruct|it)$/i, '')
      .replace(/[-_](?=A?\d+(?:[.,]\d+)?[BM](?:[-_\s]|$))/gi, ' ') || cleanName
  );
}

function modelNameColumn(models: CatalogRow[]): CatalogColumn {
  const counts = new Map<string, number>();
  for (const model of models) {
    const key = shortModelName(model.name).toLowerCase();
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }

  return [
    'Модель',
    (model) => {
      const shortName = shortModelName(model.name);
      const name =
        counts.get(shortName.toLowerCase()) === 1
          ? shortName
          : [modelNameWithoutNamespace(model.name), displayText(model.developer)]
              .filter(Boolean)
              .join(' / ');
      return (
        <Dialog>
          <DialogTrigger asChild>
            <button
              type="button"
              className="w-full cursor-pointer rounded-sm text-center font-semibold whitespace-normal text-link underline-offset-2 [overflow-wrap:anywhere] hover:underline"
              aria-label={'Открыть карточку модели ' + name}
            >
              {name}
            </button>
          </DialogTrigger>
          <DialogContent aria-describedby={undefined} size="md">
            <DialogTitle className="[overflow-wrap:anywhere]">{name}</DialogTitle>
            <dl className="grid gap-3">
              {name !== model.name && (
                <div>
                  <dt className="text-muted-foreground">Полное название</dt>
                  <dd className="[overflow-wrap:anywhere]">{model.name}</dd>
                </div>
              )}
              {displayText(model.developer) && (
                <div>
                  <dt className="text-muted-foreground">Разработчик</dt>
                  <dd>{model.developer}</dd>
                </div>
              )}
              <div>
                <dt className="text-muted-foreground">HF ID</dt>
                <dd className="font-mono [overflow-wrap:anywhere]">
                  {displayText(model.hfId) ?? 'нет данных'}
                </dd>
              </div>
            </dl>
            <CatalogModelVariants model={model} />
          </DialogContent>
        </Dialog>
      );
    },
  ];
}

const shortDate = (date: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(date) ? date.split('-').reverse().join('.') : date;

/**
 * Источник компактно: значок ссылки (с числом, если источников несколько), под ним дата.
 * Один источник открывается сразу, несколько – списком по клику. Раньше каждая ссылка шла
 * отдельной строкой, и ячейка вырастала в башню.
 */
const catalogChip =
  'inline-flex shrink-0 items-center gap-0.5 rounded-md border border-border px-1.5 py-0.5 text-xs font-medium text-link hover:bg-muted';

function warnings(item: CatalogRow) {
  if (item.type !== 'model' && item.type !== 'gpu') return [];
  const dates = [
    { label: 'Характеристики', date: item.sourceDate, warning: 'Характеристики устарели' },
  ];
  if (item.type === 'gpu')
    dates.push({ label: 'Цена', date: item.priceDate, warning: 'Цена устарела' });
  return dates.flatMap(({ label, date, warning }) => {
    const age = catalogAge(date);
    if (age !== null && age <= 90) return [];
    return [
      {
        label,
        unknown: age === null,
        text: age === null ? label + ' – дата неизвестна' : warning,
        hint:
          age === null
            ? 'Дата сверки не указана'
            : shortDate(date!) +
              ' · ' +
              new Intl.NumberFormat('ru-RU', {
                style: 'unit',
                unit: 'day',
                unitDisplay: 'long',
              }).format(age) +
              ' назад',
      },
    ];
  });
}
function CatalogWarnings({
  item,
  edit,
  reload,
}: {
  item: CatalogRow;
  edit?: () => void;
  reload: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const issues = warnings(item);
  if (!issues.length) return null;
  const title = issues.map((x) => x.text + ' · ' + x.hint).join('\n');
  async function confirmDate(price: boolean) {
    if (!edit || busy || (item.type !== 'model' && item.type !== 'gpu')) return;
    setBusy(true);
    try {
      const records = await (item.type === 'gpu' ? api.getGpus() : api.getModels());
      const record = records.find((r) => r.id === item.id);
      if (!record || Object.entries(record).some(([k, v]) => item[k as keyof CatalogRow] !== v)) {
        toast.warning('Запись изменилась. Проверьте данные ещё раз.');
        setOpen(false);
        reload();
        return;
      }
      const payload = Object.fromEntries(Object.entries(record).filter(([k]) => k !== 'id'));
      const date = new Date().toLocaleDateString('sv-SE');
      await api.updateItem(item.type, item.id, {
        ...payload,
        [price ? 'priceDate' : 'sourceDate']: date,
      });
      toast.success(price ? 'Дата сверки цены обновлена' : 'Дата сверки характеристик обновлена');
      setOpen(false);
      reload();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Не удалось обновить дату');
    } finally {
      setBusy(false);
    }
  }
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        type="button"
        aria-label={issues.map((x) => x.text).join(', ') + ' – ' + item.name}
        title={title}
        className="ml-1 inline-grid size-7 shrink-0 place-items-center rounded-md text-amber-600 hover:bg-amber-50 hover:text-amber-700"
      >
        <CircleAlert className="size-4" strokeWidth={1.8} aria-hidden />
      </PopoverTrigger>
      <PopoverContent className="w-fit min-w-56 p-3 text-sm">
        <div className="divide-y">
          {issues.map((issue) => {
            const price = issue.label === 'Цена';
            return (
              <div key={issue.label} className="space-y-1 py-3 first:pt-0 last:pb-0">
                <p className="font-semibold">{issue.text}</p>
                <p className="text-xs text-muted-foreground">{issue.hint}</p>
                {price && item.priceRub != null && (
                  <p className="price-private">{formatNumber(item.priceRub)} ₽</p>
                )}
                {edit && (
                  <div className="flex items-center gap-2 pt-2">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() => {
                        setOpen(false);
                        edit();
                      }}
                    >
                      Изменить
                    </Button>
                    {(!price || item.priceRub != null) && (
                      <Button
                        size="sm"
                        disabled={busy}
                        title="Обновить дату сверки на сегодня"
                        onClick={() => void confirmDate(price)}
                      >
                        Подтвердить
                      </Button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}

function CatalogSourceDetails({
  source,
  date,
  className,
}: {
  source?: string | null;
  date?: string | null;
  className?: string;
}) {
  const { links, labels } = parseSources(source);
  const total = links.length + labels.length;
  const sourceDate = displayText(date);
  const chip = catalogChip;

  return (
    <div
      className={cn(
        'mx-auto flex flex-col items-center justify-center gap-0.5 text-xs whitespace-nowrap text-muted-foreground',
        className
      )}
    >
      {total === 0 ? (
        <span>нет данных</span>
      ) : total === 1 && links.length === 1 ? (
        <a
          href={links[0].url}
          target="_blank"
          rel="noopener noreferrer"
          title={links[0].url}
          aria-label={'Источник: ' + links[0].host}
          className={chip}
        >
          <Link2 aria-hidden="true" className="size-3.5" />
        </a>
      ) : total === 1 ? (
        <span className="max-w-[min(100%,8rem)] truncate" title={labels[0]}>
          {labels[0]}
        </span>
      ) : (
        <Popover>
          <PopoverTrigger
            type="button"
            aria-label={'Источники: ' + total}
            title={links.map(({ host }) => host).join(', ')}
            className={chip}
          >
            <Link2 aria-hidden="true" className="size-3.5" />
            {total}
          </PopoverTrigger>
          <PopoverContent className="w-80 p-2">
            <ul className="flex flex-col gap-1 text-sm">
              {links.map(({ url, host, resource }) => (
                <li key={url}>
                  <a
                    href={url}
                    target="_blank"
                    rel="noopener noreferrer"
                    title={url}
                    className="flex items-center gap-1 rounded-md px-2 py-1 hover:bg-muted"
                  >
                    <span className="min-w-0 truncate">
                      <span className="font-medium text-link">{host}</span>
                      {resource && <span className="text-muted-foreground"> / {resource}</span>}
                    </span>
                    <ArrowUpRight aria-hidden="true" className="size-3.5 shrink-0 text-link" />
                  </a>
                </li>
              ))}
              {labels.map((label) => (
                <li key={label} className="px-2 py-1 text-muted-foreground">
                  {label}
                </li>
              ))}
            </ul>
          </PopoverContent>
        </Popover>
      )}
      {sourceDate && (
        <time dateTime={sourceDate} className="shrink-0">
          {shortDate(sourceDate)}
        </time>
      )}
    </div>
  );
}

const sourceColumn: CatalogColumn = [
  'Источник',
  (item) => <CatalogSourceDetails source={item.source} date={item.sourceDate} />,
];

const gpuPriceColumn: CatalogColumn = [
  'Цена, млн ₽',
  ({ priceRub, priceSource, priceDate }) => {
    if (priceRub == null) return <span className="text-muted-foreground">нет данных</span>;
    const sourceDate = displayText(priceDate);

    // Две строки, как у «Источника»: цена со значком источника, под ней дата
    return (
      <div className="flex flex-col items-center gap-0.5">
        <div className="flex w-full items-center justify-center gap-1.5">
          <span
            title={formatNumber(priceRub) + ' ₽'}
            className="price-private shrink-0 whitespace-nowrap"
          >
            {priceMillionsFormat.format(priceRub / 1_000_000)}
          </span>
          {displayText(priceSource) && (
            <CatalogSourceDetails source={priceSource} className="mx-0 min-w-0 max-w-full" />
          )}
        </div>
        {sourceDate && (
          <time dateTime={sourceDate} className="text-xs whitespace-nowrap text-muted-foreground">
            {shortDate(sourceDate)}
          </time>
        )}
      </div>
    );
  },
  { numeric: true, width: 'w-24' },
];

function activeModelParams(model: CatalogRow) {
  if (model.activeParamsMrd != null) return model.activeParamsMrd;

  const name = model.name.trim().toLowerCase();
  const developer = model.developer?.replace(/\s+/g, '').toLowerCase();
  const repoId =
    model.hfId?.trim().toLowerCase() || (name.includes('/') ? name : `${developer}/${name}`);
  return repoId === 'liquidai/lfm3-1.7b' ? model.paramsMrd : null;
}

function configurationQuantity(
  count: number | null | undefined,
  forms: { one: string; few: string; other: string }
) {
  if (count == null) return null;

  const category = pluralRules.select(count);
  const label = category === 'one' || category === 'few' ? forms[category] : forms.other;
  return `${formatNumber(count)} ${label}`;
}

function configurationSummary({ gpuName, cardsPerServer, servers, rackLimitKw }: CatalogRow) {
  const parts = [
    displayText(gpuName),
    configurationQuantity(cardsPerServer, { one: 'карта', few: 'карты', other: 'карт' }),
    configurationQuantity(servers, { one: 'сервер', few: 'сервера', other: 'серверов' }),
    rackLimitKw != null ? `лимит ${formatNumber(rackLimitKw)} кВт` : null,
  ];
  return parts.filter(Boolean).join(' · ') || 'нет данных';
}

const columnsByType: Record<CatalogType, CatalogColumn[]> = {
  model: [
    ['N, млрд', (item) => formatNumber(item.paramsMrd), { numeric: true }],
    [
      'Активные параметры, млрд',
      (item) => formatNumber(activeModelParams(item)),
      {
        numeric: true,
        hint: 'Число параметров, задействованных при обработке одного токена. У MoE-моделей учитываются только выбранные для этого токена эксперты, поэтому значение может быть меньше общего числа параметров N.',
      },
    ],
    ['Слоёв', (item) => formatNumber(item.layersCount), { numeric: true }],
    ['KV-голов', (item) => formatNumber(item.kvHeads), { numeric: true }],
    ['Контекст, ток.', (item) => formatNumber(item.maxContextTokens), { numeric: true }],
    [
      'Варианты весов',
      (item) => {
        const variants = parseWeightVariants(item.precisions, item.quantizationMethod).filter(
          ({ precision }) => weightFormats.includes(precision)
        );
        return variants.length ? (
          <div className="flex flex-wrap justify-center gap-1">
            {groupByPrecision(variants).map(({ precision, methods }) => (
              <Badge key={precision} variant="outline">
                {precision}
                {methods.length > 0 && (
                  <span className="font-normal text-muted-foreground">{methods.join(', ')}</span>
                )}
              </Badge>
            ))}
          </div>
        ) : (
          'нет данных'
        );
      },
      {
        hint: 'В каких разрядностях есть готовые веса. Рядом серым – чем сжаты (AWQ, GPTQ). FP8 из 16-битных весов движок делает сам при запуске, добавлять его не нужно',
      },
    ],
    sourceColumn,
  ],
  gpu: [
    ['Память, ГБ', (item) => formatNumber(item.vramGb), { numeric: true, width: 'w-[76px]' }],
    [
      'ПСП, ТБ/с',
      (item) => formatNumber(item.memoryBandwidthTbS),
      { numeric: true, width: 'w-[84px]', hint: 'Пропускная способность видеопамяти' },
    ],
    [
      'TFLOPS',
      ({ tflopsFp16, tflopsFp8, tflopsFp4, topsInt8 }) => {
        const performance = [
          ['FP16', tflopsFp16],
          ['FP8', tflopsFp8],
          ['INT8', topsInt8],
          ['FP4', tflopsFp4],
        ] as const;
        const available = performance.filter(([, value]) => value != null);
        if (!available.length) return 'нет данных';

        return (
          <dl className="mx-auto grid w-fit max-w-full grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-2 gap-y-0.5 text-left text-xs tabular-nums">
            {available.map(([label, value]) => (
              <Fragment key={label}>
                <dt className="text-muted-foreground">{label}</dt>
                <dd className="text-right">{formatNumber(value)}</dd>
              </Fragment>
            ))}
          </dl>
        );
      },
      {
        width: 'w-[100px]',
        hint: 'Пиковая производительность без разреженности. INT8 – в TOPS, отдельно от FP8: у A100 FP8 нет, а у B300 INT8 в 30 раз медленнее FP8.',
      },
    ],
    ['Форм-фактор', (item) => displayText(item.formFactor) ?? 'нет данных', { width: 'w-[94px]' }],
    ['TDP, Вт', (item) => formatNumber(item.powerW), { numeric: true, width: 'w-[66px]' }],
    gpuPriceColumn,
    [sourceColumn[0], sourceColumn[1], { width: 'w-[100px]' }],
  ],
  config: [
    nameColumn,
    ['Тип', (item) => <Badge variant="outline">{configurationKindLabel(item)}</Badge>],
    ['Платформа', ({ platformName }) => displayText(platformName) ?? 'нет данных'],
    ['Характеристики', configurationSummary],
    [
      'Тесты',
      (item) =>
        item.testIds?.length ? (
          <ConfigurationTestLinks ids={item.testIds} />
        ) : (
          <span className="text-muted-foreground">нет данных</span>
        ),
      { width: 'w-[100px]' },
    ],
    sourceColumn,
  ],
  platform: [
    nameColumn,
    // В таблице – то, по чему выбирают сборку; высота, питание и связь карт – в карточке
    [
      'Слоты GPU',
      (item) =>
        [formatNumber(item.gpuSlots), displayText(item.gpuFormFactor)].filter(Boolean).join(' × '),
    ],
    [
      'Карты',
      (item) =>
        item.gpuName ? (
          formatNumber(item.gpuCount ?? item.gpuSlots) + ' × ' + item.gpuName
        ) : (
          <span className="text-muted-foreground">подберёт расчёт</span>
        ),
    ],
    [
      'CPU и ОЗУ',
      (item) =>
        [
          displayText(item.cpuModel) &&
            (item.cpuCount != null ? item.cpuCount + ' × ' : '') +
              // «AMD EPYC 7543 (32c/64t, 2.9GHz…)» → «AMD EPYC 7543»: подробности – в карточке
              item.cpuModel!.replace(/\s*\(.*$/, ''),
          item.ramGb != null && formatNumber(item.ramGb) + ' ГБ',
        ]
          .filter(Boolean)
          .join(' · ') || '–',
    ],
    [
      'Цена сервера, ₽',
      (item) => {
        const cards =
          item.gpuName && item.gpuPriceRub != null
            ? (item.gpuCount ?? item.gpuSlots ?? 0) * item.gpuPriceRub
            : null;
        if (item.priceWithoutGpuRub == null) return '–';
        return cards == null ? (
          <span className="price-private">{formatNumber(item.priceWithoutGpuRub)}</span>
        ) : (
          <div className="flex flex-col items-center">
            <span className="price-private">{formatNumber(item.priceWithoutGpuRub + cards)}</span>
            <span className="text-xs text-muted-foreground">с картами</span>
          </div>
        );
      },
      {
        numeric: true,
        hint: 'Сервер целиком: шасси, процессоры, ОЗУ, сеть и накопители. Если в сервере уже стоят карты – вместе с ними. В новом подборе карты расчёт добавляет сам.',
      },
    ],
    sourceColumn,
  ],
};

function CatalogFilter({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: [string, string][];
}) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger aria-label={label} className="w-full rounded-xl sm:w-60">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="all">{label}</SelectItem>
        {options.map(([value, text]) => (
          <SelectItem key={value} value={value}>
            {text}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

interface CatalogSection {
  rows: CatalogRow[];
  revision: number;
  failed: boolean;
  streaming?: boolean;
}

interface GpuTestCounts {
  measured: number;
  simulated: number;
}

function countGpuTests(tests: BenchmarkTest[]) {
  const counts = new Map<number, GpuTestCounts>();

  for (const { gpuId, sourceType } of tests) {
    if (gpuId == null) continue;
    const gpu = counts.get(gpuId) ?? { measured: 0, simulated: 0 };
    if (isMeasuredTestSource(sourceType)) gpu.measured += 1;
    if (sourceType === 'SIMULATOR') gpu.simulated += 1;
    counts.set(gpuId, gpu);
  }

  return counts;
}

function gpuTestsColumn(
  counts: Map<number, GpuTestCounts> | undefined,
  failed: boolean
): CatalogColumn {
  return [
    'Тесты',
    (gpu) => {
      if (!counts) {
        return <span className="text-muted-foreground">{failed ? 'нет данных' : 'Загрузка…'}</span>;
      }

      const { measured = 0, simulated = 0 } = counts.get(gpu.id) ?? {};
      if (!measured && !simulated) return <span className="text-muted-foreground">нет</span>;

      return (
        <Link
          to={'/tests?gpuId=' + gpu.id}
          aria-label={'Тесты для ' + gpu.name}
          className="inline-flex flex-col gap-0.5 text-link underline-offset-2 hover:underline focus-visible:underline"
        >
          {measured > 0 && (
            <span className="font-semibold text-emerald-700">есть ({measured})</span>
          )}
          {simulated > 0 && <span>Симулятор ({simulated})</span>}
        </Link>
      );
    },
    { width: 'w-[100px]' },
  ];
}

export default function CatalogPage() {
  const navigate = useNavigate();
  const canEditCatalog = useOutletContext<AuthUser | undefined>()?.role === 'ADMIN';
  const [sections, setSections] = useState<Partial<Record<CatalogType, CatalogSection>>>({});
  const [revision, setRevision] = useState(0);
  const [configurationType, setConfigurationType] = useState('all');
  // ?q= в адресе – сразу найти позицию, например карту без цены из результата расчёта
  const [search, setSearch] = useState(
    () => new URLSearchParams(window.location.search).get('q') ?? ''
  );
  // Пришли по ссылке на конкретную позицию (например, из результата расчёта) – она точно есть
  // в каталоге, поэтому «Не то? Найти в gpu-specs» не предлагаем, пока человек сам не сменит поиск
  const [searchFromLink, setSearchFromLink] = useState(
    () => !!new URLSearchParams(window.location.search).get('q')
  );
  const [precision, setPrecision] = useState('all');
  const [gpuFormFactor, setGpuFormFactor] = useState('all');
  const [gpuFp8, setGpuFp8] = useState('all');
  const [onlyMeasuredGpus, setOnlyMeasuredGpus] = useState(false);
  const [gpuTestsAttempt, setGpuTestsAttempt] = useState(0);
  const [gpuTests, setGpuTests] = useState<{
    revision: number;
    counts?: Map<number, GpuTestCounts>;
  } | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(6);
  const [formFactor, setFormFactor] = useState('all');
  const [slots, setSlots] = useState('all');
  const [nvlink, setNvlink] = useState('all');
  const [editingItem, setEditingItem] = useState<CatalogRow | null>(null);
  // Карта или сборка, для которой открыт список «какие модели потянет»
  const [modelsTarget, setModelsTarget] = useState<{
    gpu: GpuModelsTarget;
    cardsPerServer?: number;
    platformName?: string;
    buildId?: number;
    weightsPrecision?: string;
  } | null>(null);
  const [openPlatform, setOpenPlatform] = useState<CatalogRow | null>(null);
  const [itemToDelete, setItemToDelete] = useState<CatalogRow | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = searchParams.get('tab');
  const activeTab: CatalogType =
    tab && Object.hasOwn(types, tab) ? (tab as CatalogType) : defaultCatalogTab;
  const focusedBuild = activeTab === 'config' ? searchParams.get('build') : null;
  const entryType = editingItem?.type ?? activeTab;
  const showEntryDialog =
    canEditCatalog && Boolean(editingItem || searchParams.get('add') === 'true');
  const currentSection = sections[activeTab];
  const loading = currentSection?.revision !== revision;
  const failed = !loading && currentSection.failed;
  const gpuTestCounts = gpuTests?.revision === revision ? gpuTests.counts : undefined;
  const gpuTestsFailed = gpuTests?.revision === revision && !gpuTests.counts;

  useEffect(() => {
    if (tab !== 'all') return;
    setSearchParams(
      (params) => {
        params.delete('tab');
        return params;
      },
      { replace: true }
    );
  }, [setSearchParams, tab]);

  const changeTab = (nextTab: string) => {
    setPage(1);
    setSearchParams((params) => {
      if (nextTab !== 'gpu' && nextTab !== 'model') params.delete('review');
      if (nextTab === defaultCatalogTab) params.delete('tab');
      else params.set('tab', nextTab);
      params.delete('build');
      return params;
    });
  };

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let backgroundTimer: number | undefined;

    function normalizeRows(type: CatalogType, items: CatalogRecord[]): CatalogRow[] {
      return items.map((item) => {
        const record: CatalogRow = { ...item, type };
        if (
          type === 'gpu' &&
          record.memoryBandwidthTbS == null &&
          record.memoryBandwidthGbS != null
        ) {
          record.memoryBandwidthTbS = record.memoryBandwidthGbS / 1_000;
        }
        return record;
      });
    }

    async function loadSection(type: CatalogType) {
      const meta = types[type];
      try {
        await api.loadProgressive<CatalogRecord>(meta.cacheKey, meta.endpoint, {
          firstChunk: 40,
          nextChunk: 80,
          delayMs: 25,
          signal,
          forceRefresh: revision > 0,
          onProgress: (items, done) => {
            if (signal.aborted) return;
            const rows = normalizeRows(type, items);
            setSections((previous) => ({
              ...previous,
              [type]: { rows, revision, failed: false, streaming: !done },
            }));
          },
        });
      } catch {
        if (signal.aborted) return;
        setSections((previous) => ({
          ...previous,
          [type]: { rows: previous[type]?.rows ?? [], revision, failed: true, streaming: false },
        }));
      }
    }

    // Сначала сразу грузим активную вкладку, остальные разделы – тихо в фоне после её показа
    const otherTypes = catalogTypes.filter((type) => type !== activeTab);
    void loadSection(activeTab).then(() => {
      if (signal.aborted) return;
      backgroundTimer = window.setTimeout(() => {
        void (async () => {
          for (const type of otherTypes) {
            if (signal.aborted) return;
            await loadSection(type);
          }
        })();
      }, 100);
    });

    return () => {
      if (backgroundTimer != null) window.clearTimeout(backgroundTimer);
      controller.abort();
    };
  }, [activeTab, revision]);

  useEffect(() => {
    if (activeTab !== 'gpu') return;
    const controller = new AbortController();
    const { signal } = controller;

    api
      .loadProgressive<BenchmarkTest>('tests', '/tests', {
        firstChunk: 40,
        nextChunk: 80,
        delayMs: 25,
        signal,
        forceRefresh: revision > 0 || gpuTestsAttempt > 0,
        onProgress: (tests) => {
          if (!signal.aborted) setGpuTests({ revision, counts: countGpuTests(tests) });
        },
      })
      .catch(() => {
        if (!signal.aborted) setGpuTests({ revision });
      });

    return () => controller.abort();
  }, [activeTab, revision, gpuTestsAttempt]);

  function reload() {
    setRevision((value) => value + 1);
  }

  function openCatalogAction(action: 'add' | 'import' | 'apiImport') {
    setSearchParams((params) => {
      params.delete('add');
      params.delete('import');
      params.delete('apiImport');
      params.set(action, 'true');
      return params;
    });
  }

  const closeModal = () => {
    setSearchParams((params) => {
      params.delete('add');
      params.delete('import');
      params.delete('apiImport');
      return params;
    });
    setEditingItem(null);
  };

  const saveItem = async (type: CatalogType, payload: CatalogPayload) => {
    if (!canEditCatalog) throw new Error('Изменение каталога доступно только администратору.');

    if (editingItem) {
      await api.updateItem(type, editingItem.id, payload);
      toast.success('Запись обновлена');
    } else {
      await api.createItem(type, payload);
      toast.success('Запись создана');
    }
    closeModal();
    reload();
  };

  const deleteItem = async () => {
    if (!canEditCatalog || !itemToDelete) return;
    setDeleting(true);
    try {
      await api.deleteItem(itemToDelete.type, itemToDelete.id);
      toast.success('Запись удалена');
      setItemToDelete(null);
      reload();
    } catch (cause) {
      const error = getApiError(cause);
      toast.error(error.message || 'Не удалось удалить запись');
    } finally {
      setDeleting(false);
    }
  };

  const query = search.trim().toLowerCase();
  const currentRecords = currentSection?.rows ?? [];
  const gpuFormOptions = gpuFormFactorOptions(sections.gpu?.rows ?? []);
  const selectedGpuFormFactor = gpuFormOptions.some(([value]) => value === gpuFormFactor)
    ? gpuFormFactor
    : 'all';
  const matching = currentRecords.filter((item) => {
    const matchesName = item.name.toLowerCase().includes(query);
    if (activeTab === 'model') {
      const matchesModel =
        matchesName ||
        shortModelName(item.name).toLowerCase().includes(query) ||
        (item.hfId ?? '').toLowerCase().includes(query) ||
        (item.developer ?? '').toLowerCase().includes(query);
      return (
        matchesModel && (precision === 'all' || modelWeightPrecisions(item).includes(precision))
      );
    }
    if (activeTab === 'config') {
      return (
        matchesName &&
        (!focusedBuild || String(item.id) === focusedBuild) &&
        (configurationType === 'all' || (item.configurationType ?? 'PRESET') === configurationType)
      );
    }
    if (activeTab === 'gpu') {
      const entryFormFactor = item.formFactor?.trim().toUpperCase();
      return (
        matchesName &&
        (selectedGpuFormFactor === 'all' || selectedGpuFormFactor === entryFormFactor) &&
        (gpuFp8 === 'all' || gpuFp8 === gpuFp8Support(item)) &&
        (!onlyMeasuredGpus || (gpuTestCounts?.get(item.id)?.measured ?? 0) > 0)
      );
    }
    if (item.type !== 'platform') return matchesName;

    const matchesManufacturer = (item.manufacturer ?? '').toLowerCase().includes(query);
    return (
      (matchesName || matchesManufacturer) &&
      (activeTab !== 'platform' ||
        ((formFactor === 'all' || item.gpuFormFactor === formFactor) &&
          (slots === 'all' || item.gpuSlots === Number(slots)) &&
          (nvlink === 'all' || item.nvlink === (nvlink === 'yes'))))
    );
  });
  const reviewable = activeTab === 'model' || activeTab === 'gpu';
  const review = reviewable && searchParams.get('review') === '1';
  const flagged = matching.filter((item) => warnings(item).length > 0);
  const rows = review ? flagged : matching;
  const precisionOptions = [...new Set((sections.model?.rows ?? []).flatMap(modelWeightPrecisions))]
    .sort()
    .map<[string, string]>((value) => [value, value]);
  const currentPage = Math.min(page, Math.max(1, Math.ceil(rows.length / pageSize)));
  const start = (currentPage - 1) * pageSize;
  const visibleRows = rows.slice(start, start + pageSize);
  async function openModelsForBuild(item: CatalogRow) {
    const gpuName = displayText(item.gpuName);
    if (!gpuName) {
      toast.info('У этой сборки не указана GPU.');
      return;
    }
    let gpuList: GpuModelsTarget[] = sections.gpu?.rows ?? [];
    if (!gpuList.length) {
      try {
        gpuList = await api.getGpus();
      } catch {
        toast.error('Не удалось загрузить справочник GPU.');
        return;
      }
    }
    const gpu = gpuList.find((g) => g.name.toLowerCase() === gpuName.toLowerCase());
    if (!gpu) {
      toast.info(`Видеокарта «${gpuName}» не найдена в каталоге GPU.`);
      return;
    }
    setModelsTarget({
      gpu,
      cardsPerServer: Math.max(1, item.cardsPerServer ?? 1),
      platformName: displayText(item.platformName) ?? undefined,
      buildId: item.id,
      weightsPrecision: item.weightsPrecision ?? undefined,
    });
  }

  const isGpuTable = activeTab === 'gpu';
  const baseColumns: CatalogColumn[] =
    activeTab === 'model'
      ? [modelNameColumn(currentRecords), ...columnsByType.model]
      : isGpuTable
        ? [
            [
              'GPU',
              (item) => (
                <button
                  type="button"
                  className="mx-auto block max-w-[200px] font-semibold text-link underline-offset-2 [overflow-wrap:anywhere] hover:underline"
                  title={`Какие модели потянет ${item.name}`}
                  onClick={() => setModelsTarget({ gpu: item })}
                >
                  {item.name}
                </button>
              ),
              { width: '@min-[960px]:w-32' },
            ],
            gpuTestsColumn(gpuTestCounts, gpuTestsFailed),
            ...columnsByType.gpu,
          ]
        : activeTab === 'config'
          ? [
              [
                'Название',
                (item) => (
                  <button
                    type="button"
                    className="mx-auto block max-w-[200px] font-semibold text-link underline-offset-2 [overflow-wrap:anywhere] hover:underline"
                    title={`Какие модели потянет сборка ${item.name}`}
                    onClick={() => void openModelsForBuild(item)}
                  >
                    {item.name}
                  </button>
                ),
              ],
              ...columnsByType.config.slice(1),
            ]
          : activeTab === 'platform'
            ? [
                [
                  'Название',
                  (item) => (
                    <button
                      type="button"
                      className="mx-auto block max-w-[200px] font-semibold text-link underline-offset-2 [overflow-wrap:anywhere] hover:underline"
                      title={'Полная конфигурация ' + item.name}
                      onClick={() => setOpenPlatform(item)}
                    >
                      {item.name}
                    </button>
                  ),
                ],
                ...columnsByType.platform.slice(1),
              ]
            : columnsByType[activeTab];
  // Звёздочка «в избранное» – у названия на любой вкладке
  // Новый массив, а не правка на месте: базовые колонки – общие константы
  const [[firstTitle, firstCell, firstOptions], ...otherColumns] = baseColumns;
  const columns: CatalogColumn[] = [
    [
      firstTitle,
      (item) => (
        <div
          className={cn(
            'flex min-w-44 gap-1.5 text-left',
            reviewable ? 'items-center gap-0' : 'items-center'
          )}
        >
          <FavoriteStar kind={activeTab} id={item.id} name={item.name} />
          <div
            className={cn(
              'min-w-0 [&>*]:mx-0 [&>*]:text-left',
              reviewable ? 'w-fit ml-1' : 'flex-1'
            )}
          >
            {firstCell(item)}
          </div>
          <CatalogWarnings
            item={item}
            edit={canEditCatalog ? () => setEditingItem(item) : undefined}
            reload={reload}
          />
        </div>
      ),
      firstOptions,
    ],
    ...otherColumns,
  ];
  const emptyTableMessage = loading
    ? 'Загрузка…'
    : failed
      ? 'Данные недоступны'
      : activeTab === 'gpu' && onlyMeasuredGpus && !gpuTestCounts
        ? gpuTestsFailed
          ? 'Данные о тестах недоступны'
          : 'Загружаем тесты GPU…'
        : 'Ничего не найдено';

  return (
    <>
      <Tabs value={activeTab} onValueChange={changeTab} className="flex flex-col gap-4 p-4 sm:p-6">
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <TabsList
              aria-label="Разделы каталога"
              className="flex-wrap gap-1 rounded-xl border border-border bg-background group-data-horizontal/tabs:h-auto"
            >
              {catalogTypes.map((value) => {
                const section = sections[value];
                return (
                  <TabsTrigger
                    key={value}
                    value={value}
                    className="gap-2 rounded-lg px-3 py-1.5 data-[state=active]:border-foreground data-[state=active]:font-semibold data-[state=active]:text-foreground"
                  >
                    {types[value].label}
                    {section && !section.failed && (
                      <span className="text-xs text-muted-foreground tabular-nums">
                        {section.rows.length}
                        {section.streaming ? '…' : ''}
                      </span>
                    )}
                  </TabsTrigger>
                );
              })}
            </TabsList>
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <Input
                type="search"
                aria-label="Поиск по каталогу"
                placeholder="Поиск по каталогу…"
                className="h-9 w-full rounded-xl sm:w-56"
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value);
                  setSearchFromLink(false);
                  setPage(1);
                }}
              />
              {canEditCatalog ? (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-9 rounded-xl px-3"
                    aria-label="Импорт CSV"
                    title="Импорт CSV"
                    onClick={() => openCatalogAction('import')}
                  >
                    <Icon icon="solar:upload-linear" aria-hidden="true" />
                    CSV
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-9 rounded-xl px-3"
                    onClick={() => openCatalogAction('apiImport')}
                  >
                    <Icon icon="solar:cloud-download-linear" aria-hidden="true" />
                    Импорт по API
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    className="h-9 rounded-xl px-3"
                    onClick={() => openCatalogAction('add')}
                  >
                    <Icon icon="solar:add-circle-linear" aria-hidden="true" />
                    Добавить
                  </Button>
                </>
              ) : (
                <span className="px-2 text-xs text-muted-foreground">Чтение</span>
              )}
            </div>
          </div>
          {reviewable && (
            <div className="flex flex-wrap items-center gap-2">
              {activeTab === 'model' && (
                <CatalogFilter
                  label="Любая точность весов"
                  value={precision}
                  onChange={(value) => {
                    setPrecision(value);
                    setPage(1);
                  }}
                  options={precisionOptions}
                />
              )}
              {activeTab === 'gpu' && (
                <div className="flex flex-wrap items-center gap-2">
                  <CatalogFilter
                    label="Любой форм-фактор"
                    value={selectedGpuFormFactor}
                    onChange={(value) => {
                      setGpuFormFactor(value);
                      setPage(1);
                    }}
                    options={gpuFormOptions}
                  />
                  <CatalogFilter
                    label="Любая поддержка FP8"
                    value={gpuFp8}
                    onChange={(value) => {
                      setGpuFp8(value);
                      setPage(1);
                    }}
                    options={gpuFp8Options}
                  />
                  <Button
                    variant="outline"
                    type="button"
                    aria-pressed={onlyMeasuredGpus}
                    disabled={!gpuTestCounts && !onlyMeasuredGpus}
                    className="h-10 rounded-xl aria-pressed:border-foreground aria-pressed:bg-muted"
                    onClick={() => {
                      setOnlyMeasuredGpus((value) => !value);
                      setPage(1);
                    }}
                  >
                    Только с реальными замерами
                  </Button>
                  {gpuTestsFailed && (
                    <>
                      <span role="alert" className="text-sm text-destructive-text">
                        Не удалось загрузить тесты GPU.
                      </span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setGpuTests(null);
                          setGpuTestsAttempt((value) => value + 1);
                        }}
                      >
                        Повторить
                      </Button>
                    </>
                  )}
                </div>
              )}
              <Button
                type="button"
                variant="outline"
                aria-pressed={review}
                className="h-10 rounded-xl gap-2 font-normal aria-pressed:border-primary aria-pressed:text-primary aria-pressed:bg-primary/5"
                onClick={() => {
                  setPage(1);
                  setSearchParams((params) => {
                    if (review) params.delete('review');
                    else params.set('review', '1');
                    return params;
                  });
                }}
              >
                Требуют обновления
                <span
                  className={cn(
                    'inline-flex min-w-5 h-5 items-center justify-center rounded-full px-1.5 text-xs font-medium tabular-nums',
                    flagged.length
                      ? 'bg-amber-100 text-amber-900'
                      : 'bg-muted text-muted-foreground'
                  )}
                >
                  {flagged.length}
                </span>
              </Button>
            </div>
          )}
          {activeTab === 'config' && (
            <div className="flex flex-wrap items-center gap-2">
              <CatalogFilter
                label="Все типы конфигураций"
                value={configurationType}
                onChange={(value) => {
                  setConfigurationType(value);
                  setPage(1);
                }}
                options={Object.entries(configurationTypes)}
              />
              {focusedBuild && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setPage(1);
                    setSearchParams((params) => {
                      params.delete('build');
                      return params;
                    });
                  }}
                >
                  Показать все конфигурации
                </Button>
              )}
            </div>
          )}
          {activeTab === 'platform' && (
            <div className="flex flex-wrap gap-2">
              <CatalogFilter
                label="Все форм-факторы"
                value={formFactor}
                onChange={(value) => {
                  setFormFactor(value);
                  setPage(1);
                }}
                options={['SXM', 'PCIe', 'OAM'].map((value) => [value, value])}
              />
              <CatalogFilter
                label="Любое число слотов"
                value={slots}
                onChange={(value) => {
                  setSlots(value);
                  setPage(1);
                }}
                options={Array.from({ length: 8 }, (_, index) => {
                  const count = String(index + 1);
                  return [count, 'Слоты: ' + count];
                })}
              />
              <CatalogFilter
                label="Любая связь карт"
                value={nvlink}
                onChange={(value) => {
                  setNvlink(value);
                  setPage(1);
                }}
                options={[
                  ['yes', 'С быстрой связью'],
                  ['no', 'Только PCIe'],
                ]}
              />
            </div>
          )}
        </div>

        <TabsContent value={activeTab} className="space-y-3">
          {failed && (
            <div
              role="alert"
              className="flex flex-wrap items-center gap-2 text-sm text-destructive"
            >
              <span>Ошибка загрузки: {types[activeTab].label}</span>
              <Button variant="outline" size="sm" onClick={reload}>
                Повторить
              </Button>
            </div>
          )}
          <div
            className={cn(
              'overflow-hidden rounded-2xl border border-border bg-background',
              isGpuTable && '@container'
            )}
          >
            <Table
              role="table"
              className={
                isGpuTable
                  ? 'table-fixed @max-[860px]:block @min-[860px]:[&_tr>*:first-child]:pl-4 @min-[860px]:[&_tr>*:last-child]:pr-4'
                  : '[&_tr>*:first-child]:pl-4 [&_tr>*:last-child]:pr-4'
              }
            >
              <TableHeader
                role="rowgroup"
                className={isGpuTable ? '@max-[860px]:sr-only' : undefined}
              >
                <TableRow role="row" className="border-border bg-muted/50 hover:bg-muted/50">
                  {columns.map(([label, , options], index) => (
                    <TableHead
                      key={label}
                      role="columnheader"
                      scope="col"
                      className={cn(
                        'px-3 py-2 text-center text-xs leading-tight font-semibold text-muted-foreground',
                        activeTab === 'model' && index === 0 && 'w-[26%]',
                        isGpuTable && 'px-2',
                        isGpuTable && options?.width
                      )}
                    >
                      {options?.hint ? (
                        <Tooltip>
                          <TooltipTrigger
                            type="button"
                            className="rounded-sm text-center whitespace-nowrap underline-offset-2 hover:underline focus-visible:underline"
                          >
                            {label}
                          </TooltipTrigger>
                          <TooltipContent sideOffset={5}>{options.hint}</TooltipContent>
                        </Tooltip>
                      ) : (
                        label
                      )}
                    </TableHead>
                  ))}
                  {canEditCatalog && (
                    <TableHead
                      role="columnheader"
                      scope="col"
                      className={cn(
                        'px-3 text-center text-xs font-semibold text-muted-foreground',
                        isGpuTable && 'w-[84px] px-2'
                      )}
                    >
                      Действия
                    </TableHead>
                  )}
                </TableRow>
              </TableHeader>
              <TableBody role="rowgroup" className={isGpuTable ? '@max-[860px]:block' : undefined}>
                {rows.length === 0 && (
                  <TableRow role="row" className={isGpuTable ? '@max-[860px]:block' : undefined}>
                    <TableCell
                      role="cell"
                      colSpan={columns.length + (canEditCatalog ? 1 : 0)}
                      className={cn(
                        'py-8 text-center text-muted-foreground',
                        isGpuTable && '@max-[860px]:block @max-[860px]:whitespace-normal'
                      )}
                    >
                      {emptyTableMessage}
                    </TableCell>
                  </TableRow>
                )}
                {visibleRows.map((item) => (
                  <TableRow
                    key={item.type + '-' + item.id}
                    role="row"
                    className={cn(
                      'h-14 border-border',
                      isGpuTable &&
                        '@max-[860px]:grid @max-[860px]:h-auto @max-[860px]:grid-cols-2 @max-[860px]:gap-3 @max-[860px]:p-3'
                    )}
                  >
                    {columns.map(([label, render, options], index) => (
                      <TableCell
                        key={label}
                        role="cell"
                        className={cn(
                          'px-3 py-2 text-center whitespace-normal',
                          options?.numeric && 'whitespace-nowrap tabular-nums',
                          isGpuTable &&
                            'min-w-0 px-2 whitespace-normal [overflow-wrap:anywhere] @max-[860px]:block @max-[860px]:p-0',
                          isGpuTable &&
                            index === 0 &&
                            '@max-[860px]:col-span-2 @max-[860px]:font-semibold'
                        )}
                      >
                        {isGpuTable && index > 0 && (
                          <span
                            aria-hidden="true"
                            className="hidden text-xs text-muted-foreground @max-[860px]:block"
                          >
                            {label}
                          </span>
                        )}
                        {render(item)}
                      </TableCell>
                    ))}
                    {canEditCatalog && (
                      <TableCell
                        role="cell"
                        className={cn(
                          'px-3 py-2 text-center',
                          isGpuTable &&
                            'px-2 @max-[860px]:col-span-2 @max-[860px]:block @max-[860px]:p-0'
                        )}
                      >
                        <div className="flex justify-center gap-1">
                          {item.type === 'config' && item.fromPlatformId != null ? (
                            // Сборка ведётся платформой: правят и удаляют сервер, а не её
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              aria-label={'Открыть сервер ' + item.name}
                              title="Оборудование заказчика меняется в разделе «Сборки»"
                              onClick={() => {
                                const server = sections.platform?.rows.find(
                                  ({ id }) => id === item.fromPlatformId
                                );
                                if (server) setOpenPlatform(server);
                              }}
                            >
                              <Icon icon="solar:server-square-linear" />
                            </Button>
                          ) : (
                            <>
                              <Button
                                variant="ghost"
                                size="icon-sm"
                                aria-label={'Редактировать ' + item.name}
                                onClick={() => setEditingItem(item)}
                              >
                                <Icon icon="solar:pen-linear" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon-sm"
                                className="hover:text-destructive"
                                aria-label={'Удалить ' + item.name}
                                onClick={() => setItemToDelete(item)}
                              >
                                <Icon icon="solar:trash-bin-trash-linear" />
                              </Button>
                            </>
                          )}
                        </div>
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          {canEditCatalog &&
            !loading &&
            search.trim() &&
            !searchFromLink &&
            (activeTab === 'model' || activeTab === 'gpu') && (
              <div className="rounded-xl border border-dashed border-border p-1">
                {activeTab === 'model' ? (
                  <CatalogLookup
                    key={'model:' + search.trim()}
                    query={search}
                    hasCatalogMatches={rows.length > 0}
                    sourceLabel="Hugging Face"
                    addLabel="Добавить в каталог"
                    search={async (q) => {
                      const items = await searchHuggingFaceModels(q);
                      const known = new Set(
                        (sections.model?.rows ?? []).map((row) =>
                          String((row as { hfId?: string | null }).hfId ?? '').toLowerCase()
                        )
                      );
                      return items.filter(
                        (item) => !known.has(item.input.hfId?.toLowerCase() ?? '')
                      );
                    }}
                    onAdd={async (item) => {
                      await api.createModel(item.input);
                      reload();
                    }}
                  />
                ) : (
                  <CatalogLookup
                    key={'gpu:' + search.trim()}
                    query={search}
                    hasCatalogMatches={rows.length > 0}
                    sourceLabel="gpu-specs"
                    addLabel="Добавить в каталог"
                    search={async (q) => {
                      const items = await searchGpuSpecs(q);
                      const norm = (value: string) => value.toLowerCase().replace(/[\s_-]+/g, '');
                      const known = new Set(
                        (sections.gpu?.rows ?? []).map((row) => norm(row.name))
                      );
                      return items.filter((item) => !known.has(norm(item.input.name)));
                    }}
                    onAdd={async (item) => {
                      await api.createGpu(item.input);
                      reload();
                    }}
                  />
                )}
              </div>
            )}
          <CatalogPagination
            total={rows.length}
            page={currentPage}
            pageSize={pageSize}
            onPageChange={setPage}
            onPageSizeChange={(size) => {
              setPageSize(size);
              setPage(1);
            }}
          />
        </TabsContent>
      </Tabs>

      {modelsTarget && (
        <GpuModelsDialog
          gpu={modelsTarget.gpu}
          cardsPerServer={modelsTarget.cardsPerServer}
          platformName={modelsTarget.platformName}
          initialWeightsPrecision={modelsTarget.weightsPrecision}
          onSelectModel={
            modelsTarget.buildId != null
              ? (modelId, precision, load) =>
                  navigate('/?task=check', {
                    state: {
                      copiedForm: {
                        equipment_mode: 'catalog',
                        configuration: String(modelsTarget.buildId),
                        model: String(modelId),
                        ...load,
                        weight_precision: precision,
                      },
                    },
                  })
              : undefined
          }
          onClose={() => setModelsTarget(null)}
        />
      )}
      {openPlatform && (
        <PlatformDetailsDialog
          platform={openPlatform}
          onClose={() => setOpenPlatform(null)}
          onEdit={
            canEditCatalog
              ? () => {
                  setEditingItem(openPlatform);
                  setOpenPlatform(null);
                }
              : undefined
          }
        />
      )}
      {showEntryDialog &&
        (entryType !== 'config' || sections.platform ? (
          <CatalogEntryDialog
            key={entryType + '-' + (editingItem?.id ?? 'new')}
            type={entryType}
            platforms={sections.platform?.rows ?? []}
            gpus={sections.gpu?.rows ?? []}
            models={sections.model?.rows ?? []}
            initialConfigurationKind="BUILD"
            item={editingItem}
            onSave={saveItem}
            onClose={closeModal}
          />
        ) : (
          <Dialog open onOpenChange={(open) => !open && closeModal()}>
            <DialogContent aria-describedby={undefined}>
              <DialogTitle>{editingItem ? 'Редактировать запись' : 'Добавить запись'}</DialogTitle>
              <p role="status">Загружаем справочник платформ…</p>
            </DialogContent>
          </Dialog>
        ))}

      {canEditCatalog && (
        <CatalogApiImportDialog
          open={searchParams.get('apiImport') === 'true'}
          onClose={closeModal}
          onImported={(target, done) => {
            reload();
            if (!done) return;
            setSearchParams((params) => {
              params.delete('apiImport');
              params.delete('build');

              if (target === 'gpu') params.delete('tab');
              else params.set('tab', target);
              return params;
            });
          }}
        />
      )}

      {canEditCatalog && searchParams.get('import') === 'true' && (
        <CatalogImportDialog
          types={types}
          initialType={activeTab}
          onImported={reload}
          onClose={closeModal}
        />
      )}

      {canEditCatalog && (
        <AlertDialog
          open={!!itemToDelete}
          onOpenChange={(open) => !open && !deleting && setItemToDelete(null)}
        >
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Удалить запись?</AlertDialogTitle>
              <AlertDialogDescription>{itemToDelete?.name}</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={deleting}>Отмена</AlertDialogCancel>
              <AlertDialogAction
                disabled={deleting}
                onClick={(event) => {
                  event.preventDefault();
                  deleteItem();
                }}
                className="bg-destructive text-white hover:bg-destructive/90"
              >
                Удалить
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </>
  );
}
