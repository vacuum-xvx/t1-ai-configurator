import { useEffect, useState, type ReactNode } from 'react';
import { Icon } from '@iconify/react';
import { ArrowUpRight } from 'lucide-react';
import { Link, useOutletContext, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { api, getApiError, type AuthUser } from '@/api';
import type { CatalogPayload, CatalogRow, CatalogType } from '@/api-types';
import CatalogEntryDialog from '@/components/catalog/CatalogEntryDialog';
import CatalogImportDialog from '@/components/catalog/CatalogImportDialog';
import CatalogModelVariants from '@/components/catalog/CatalogModelVariants';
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

const numberFormat = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 20 });
const formatNumber = (value?: number | null) =>
  value == null ? 'нет данных' : numberFormat.format(value);

const types = {
  model: { label: 'Модели', singular: 'Модель', load: api.getModels, importKey: 'models' },
  gpu: { label: 'GPU', singular: 'GPU', load: api.getGpus, importKey: 'gpus' },
  config: {
    label: 'Конфигурации',
    singular: 'Конфигурация',
    load: api.getConfigurations,
    importKey: 'configurations',
  },
  platform: {
    label: 'Платформы',
    singular: 'Платформа',
    load: api.getPlatforms,
    importKey: 'platforms',
  },
};

const configurationTypes = {
  PRESET: 'Пресет',
  BUILD: 'Сборка',
};

type CatalogColumn = [label: string, render: (item: CatalogRow) => ReactNode, hint?: string];

const nameColumn: CatalogColumn = [
  'Название',
  (item) => (
    <div className="max-w-[200px] whitespace-normal [overflow-wrap:anywhere]" title={item.name}>
      {item.name}
    </div>
  ),
];

function shortModelName(name: string) {
  const cleanName = name.trim();
  return (
    cleanName
      .replace(/^[\w.-]+\/(?=[\w.-]+$)/i, '')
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
    'Название',
    (model) => {
      const shortName = shortModelName(model.name);
      const name = counts.get(shortName.toLowerCase()) === 1 ? shortName : model.name;
      return (
        <Dialog>
          <DialogTrigger asChild>
            <button
              type="button"
              className="max-w-[200px] rounded-sm text-left whitespace-normal text-link underline-offset-2 [overflow-wrap:anywhere] hover:underline focus-visible:underline"
              aria-label={'Открыть карточку модели ' + name}
              title={name === model.name ? undefined : model.name}
            >
              {name}
            </button>
          </DialogTrigger>
          <DialogContent aria-describedby={undefined}>
            <DialogTitle className="[overflow-wrap:anywhere]">{name}</DialogTitle>
            <dl className="grid gap-3">
              {name !== model.name && (
                <div>
                  <dt className="text-muted-foreground">Полное название</dt>
                  <dd className="[overflow-wrap:anywhere]">{model.name}</dd>
                </div>
              )}
              <div>
                <dt className="text-muted-foreground">HF ID</dt>
                <dd className="font-mono [overflow-wrap:anywhere]">
                  {model.hfId?.trim() || 'нет данных'}
                </dd>
              </div>
            </dl>
            <CatalogModelVariants modelId={model.id} />
          </DialogContent>
        </Dialog>
      );
    },
  ];
}

function CatalogSource({ source }: { source?: string | null }) {
  if (!source?.trim()) return 'нет данных';

  const parts = source.split(/(https?:\/\/[^\s;<>"'«»]+)/gi);
  return parts.map((part, index) => {
    const url = index % 2 === 1 && URL.canParse(part) ? new URL(part) : null;
    if (!url) {
      const label = part
        .trim()
        .replace(/^;+|;+$/g, '')
        .trim();
      return label ? (
        <span key={index} className="[overflow-wrap:anywhere]">
          {label}
        </span>
      ) : null;
    }

    const host = url.host.replace(/^www\./, '');
    const resource = url.pathname.split('/').filter(Boolean).at(-1);

    return (
      <a
        key={index}
        href={part}
        target="_blank"
        rel="noopener noreferrer"
        title={part}
        className="inline-flex max-w-full items-center gap-1 rounded-sm text-link underline-offset-2 hover:underline focus-visible:underline"
      >
        <span className="truncate">
          <span className="font-medium">{host}</span>
          {resource && <span className="text-muted-foreground"> / {resource}</span>}
        </span>
        <ArrowUpRight aria-hidden="true" className="size-3.5 shrink-0" />
      </a>
    );
  });
}

const sourceColumn: CatalogColumn = [
  'Источник · дата',
  (item) => (
    <div className="flex max-w-48 flex-col items-start gap-1 text-xs">
      <CatalogSource source={item.source} />
      {item.sourceDate && (
        <time className="whitespace-nowrap text-muted-foreground" dateTime={item.sourceDate}>
          {item.sourceDate}
        </time>
      )}
    </div>
  ),
];

function configurationSummary(item: CatalogRow) {
  return (
    item.gpuName +
    ' · ' +
    item.cardsPerServer +
    ' карт · ' +
    item.servers +
    ' серверов · лимит ' +
    formatNumber(item.rackLimitKw) +
    ' кВт'
  );
}

const columnsByType: Record<CatalogType, CatalogColumn[]> = {
  model: [
    ['Разработчик', (item) => item.developer],
    ['Параметры (млрд)', (item) => formatNumber(item.paramsMrd)],
    [
      'Активные параметры (MoE), млрд',
      (item) => formatNumber(item.activeParamsMrd),
      'Число параметров, используемых для обработки одного токена. Полное число параметров указано в поле «Параметры (млрд)».',
    ],
    ['Контекст (токенов)', (item) => formatNumber(item.maxContextTokens)],
    sourceColumn,
  ],
  gpu: [
    nameColumn,
    ['Память (ГБ)', (item) => formatNumber(item.vramGb)],
    ['Пропускная (ТБ/с)', (item) => formatNumber(item.memoryBandwidthTbS)],
    ['F FP16 (TFLOPS)', (item) => formatNumber(item.tflopsFp16)],
    ['F FP8 (TFLOPS)', (item) => formatNumber(item.tflopsFp8)],
    ['F FP4 (TFLOPS)', (item) => formatNumber(item.tflopsFp4)],
    ['Форм-фактор', (item) => item.formFactor || 'нет данных'],
    ['Мощность (Вт)', (item) => formatNumber(item.powerW)],
    sourceColumn,
  ],
  config: [
    nameColumn,
    [
      'Тип',
      (item) => (
        <Badge variant="outline">{configurationTypes[item.configurationType ?? 'PRESET']}</Badge>
      ),
    ],
    ['Характеристики', configurationSummary],
    [
      'Тесты',
      (item) =>
        item.configurationType === 'BUILD' && item.testIds?.length ? (
          <ul className="flex flex-wrap gap-x-3 gap-y-1">
            {item.testIds.map((id) => (
              <li key={id}>
                <Link to={'/tests/' + id} className="text-link hover:underline">
                  Тест №{id}
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          'нет данных'
        ),
    ],
    sourceColumn,
  ],
  platform: [
    nameColumn,
    ['Производитель', (item) => item.manufacturer],
    ['Форм-фактор', (item) => item.gpuFormFactor],
    ['Слоты GPU', (item) => item.gpuSlots],
    ['NVLink', (item) => (item.nvlink ? 'Да' : 'Нет')],
    [
      'Мощность без GPU (Вт)',
      (item) =>
        formatNumber(Number(item.cpuCount) * Number(item.cpuTdpW) + Number(item.otherPowerW)),
    ],
    ['Цена без GPU (₽)', (item) => formatNumber(item.priceWithoutGpuRub)],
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
      <SelectTrigger aria-label={label}>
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
}

export default function CatalogPage() {
  const canEditCatalog = useOutletContext<AuthUser | undefined>()?.role === 'ADMIN';
  const [sections, setSections] = useState<Partial<Record<CatalogType, CatalogSection>>>({});
  const [revision, setRevision] = useState(0);
  const [configurationType, setConfigurationType] = useState('all');
  const [search, setSearch] = useState('');
  const [formFactor, setFormFactor] = useState('all');
  const [slots, setSlots] = useState('all');
  const [nvlink, setNvlink] = useState('all');
  const [editingItem, setEditingItem] = useState<CatalogRow | null>(null);
  const [itemToDelete, setItemToDelete] = useState<CatalogRow | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = searchParams.get('tab');
  const activeTab: CatalogType = tab && Object.hasOwn(types, tab) ? (tab as CatalogType) : 'model';
  const focusedBuild = activeTab === 'config' ? searchParams.get('build') : null;
  const showEntryDialog =
    canEditCatalog && Boolean(editingItem || searchParams.get('add') === 'true');
  const currentSection = sections[activeTab];
  const loading = currentSection?.revision !== revision;
  const failed = !loading && currentSection.failed;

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
    setSearchParams((params) => {
      if (nextTab === 'model') params.delete('tab');
      else params.set('tab', nextTab);
      params.delete('build');
      return params;
    });
  };

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;

    function loadSection(type: CatalogType) {
      types[type].load(signal).then(
        (result) => {
          if (signal.aborted) return;

          const rows = result.map((item) => {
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

          setSections((previous) => ({
            ...previous,
            [type]: { rows, revision, failed: false },
          }));
        },
        () => {
          if (signal.aborted) return;
          setSections((previous) => ({
            ...previous,
            [type]: { rows: previous[type]?.rows ?? [], revision, failed: true },
          }));
        }
      );
    }

    loadSection(activeTab);
    if (showEntryDialog && activeTab !== 'platform') loadSection('platform');
    return () => controller.abort();
  }, [activeTab, revision, showEntryDialog]);

  function reload() {
    setRevision((value) => value + 1);
  }

  const closeModal = () => {
    setSearchParams((params) => {
      params.delete('add');
      params.delete('import');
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
  const rows = currentRecords.filter((item) => {
    const matchesName = item.name.toLowerCase().includes(query);
    if (activeTab === 'model') {
      return (
        matchesName ||
        shortModelName(item.name).toLowerCase().includes(query) ||
        (item.hfId ?? '').toLowerCase().includes(query)
      );
    }
    if (activeTab === 'config') {
      return (
        matchesName &&
        (!focusedBuild || String(item.id) === focusedBuild) &&
        (configurationType === 'all' || (item.configurationType ?? 'PRESET') === configurationType)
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
  const columns =
    activeTab === 'model'
      ? [modelNameColumn(currentRecords), ...columnsByType.model]
      : columnsByType[activeTab];

  return (
    <>
      <Tabs value={activeTab} onValueChange={changeTab} className="flex flex-col gap-6 p-6">
        <div className="space-y-3 rounded-xl border border-border p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <TabsList variant="segmented">
              {Object.entries(types).map(([value, { label }]) => (
                <TabsTrigger key={value} value={value}>
                  {label}
                </TabsTrigger>
              ))}
            </TabsList>
            <Input
              type="search"
              aria-label={
                activeTab === 'platform'
                  ? 'Поиск по названию или производителю'
                  : 'Поиск в каталоге'
              }
              placeholder="Поиск..."
              className="w-full sm:w-64"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>
          {activeTab === 'config' && (
            <div className="flex flex-wrap items-center gap-2">
              <CatalogFilter
                label="Все типы конфигураций"
                value={configurationType}
                onChange={setConfigurationType}
                options={Object.entries(configurationTypes)}
              />
              {focusedBuild && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() =>
                    setSearchParams((params) => {
                      params.delete('build');
                      return params;
                    })
                  }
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
                onChange={setFormFactor}
                options={['SXM', 'PCIe', 'OAM'].map((value) => [value, value])}
              />
              <CatalogFilter
                label="Любое число слотов"
                value={slots}
                onChange={setSlots}
                options={Array.from({ length: 8 }, (_, index) => {
                  const count = String(index + 1);
                  return [count, 'Слоты: ' + count];
                })}
              />
              <CatalogFilter
                label="Любой NVLink"
                value={nvlink}
                onChange={setNvlink}
                options={[
                  ['yes', 'С NVLink'],
                  ['no', 'Без NVLink'],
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
          <div className="overflow-hidden rounded-xl border border-border bg-background">
            <Table>
              <TableHeader>
                <TableRow className="border-b border-navy hover:bg-transparent">
                  {columns.map(([label, , hint]) => (
                    <TableHead
                      key={label}
                      scope="col"
                      className="px-2 py-3 font-bold text-brand whitespace-normal leading-tight"
                    >
                      {label}
                      {hint && (
                        <Tooltip>
                          <TooltipTrigger
                            type="button"
                            aria-label={`Что означает ${label}`}
                            className="ml-1 inline-flex align-middle text-muted-foreground"
                          >
                            <Icon icon="solar:question-circle-linear" aria-hidden="true" />
                          </TooltipTrigger>
                          <TooltipContent sideOffset={5}>{hint}</TooltipContent>
                        </Tooltip>
                      )}
                    </TableHead>
                  ))}
                  {canEditCatalog && (
                    <TableHead scope="col" className="w-18">
                      <span className="sr-only">Действия</span>
                    </TableHead>
                  )}
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.length === 0 && (
                  <TableRow>
                    <TableCell
                      colSpan={columns.length + (canEditCatalog ? 1 : 0)}
                      className="py-8 text-center text-muted-foreground"
                    >
                      {loading ? 'Загрузка…' : failed ? 'Данные недоступны' : 'Ничего не найдено'}
                    </TableCell>
                  </TableRow>
                )}
                {rows.map((item) => (
                  <TableRow key={item.type + '-' + item.id}>
                    {columns.map(([label, render]) => (
                      <TableCell key={label} className="px-2 py-3 whitespace-normal">
                        {render(item)}
                      </TableCell>
                    ))}
                    {canEditCatalog && (
                      <TableCell className="px-1.5 py-3">
                        <div className="flex gap-1">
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
                        </div>
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </TabsContent>
      </Tabs>

      {showEntryDialog &&
        (sections.platform ? (
          <CatalogEntryDialog
            key={editingItem ? editingItem.type + '-' + editingItem.id : 'new'}
            types={types}
            initialType={activeTab}
            platforms={sections.platform.rows}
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
