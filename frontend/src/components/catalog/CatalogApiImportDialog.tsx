// Импорт в каталог по API (по мотивам мокапа): сгруппирован по тому, ЧТО пополняется.
//   GPU      ← gpu-specs (паспорта ускорителей с цитатами из даташитов)
//   Модели   ← Hugging Face (поиск) или OpenRouter (популярные) – архитектура из config.json на HF
//   Свой JSON ← выгрузка по ссылке (CMDB, прайс-лист)
// В каталог попадает только выбранное, через обычные POST /api/gpus и /api/models.
// Записи без обязательных полей видны, но выбрать их нельзя: расчёт на «нет данных» не строим.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Icon } from '@iconify/react';
import { toast } from 'sonner';
import { api, getApiError } from '@/api';
import type { AiModel, AiModelInput, Gpu, GpuInput } from '@/api-types';
import githubLogo from '@/assets/model-logos/github.svg';
import hfLogo from '@/assets/model-logos/huggingface-color.svg';
import nvidiaLogo from '@/assets/model-logos/nvidia-color.svg';
import openrouterLogo from '@/assets/model-logos/openrouter.svg';
import qwenLogo from '@/assets/model-logos/qwen-color.svg';
import amdLogo from '@/assets/model-logos/amd-color.svg';
import deepseekLogo from '@/assets/model-logos/deepseek-color.svg';
import GpuVendorLogo from '@/components/GpuVendorLogo';
import ModelLogo from '@/components/ModelLogo';
import PriceFeedPanel from '@/components/catalog/PriceFeedPanel';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { InfoHint } from '@/components/ui/info-hint';
import { safeExternalUrl } from '@/lib/utils';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import PaginationBar from '@/components/ui/pagination-bar';
import {
  fetchCustomCatalogJson,
  applyGpuChanges,
  applyModelChanges,
  gpuSourceChanges,
  modelSourceChanges,
  type SourceChange,
  searchGpuSpecs,
  searchHuggingFaceModels,
  searchOpenRouterModels,
  type LookupItem,
} from '@/lib/catalogLookup';

type Group = 'gpus' | 'models' | 'prices' | 'custom';
type ModelSource = 'hf' | 'openrouter';
type Item = LookupItem<GpuInput | AiModelInput>;

const PAGE_SIZE = 8;

const GROUPS: {
  id: Group;
  title: string;
  icon: string;
  what: string;
  source: string;
  sourceLogo?: string;
  /** Логотипы в карточке группы – чтобы сразу было видно, что внутри. */
  logos: string[];
  hint: string;
}[] = [
  {
    id: 'gpus',
    title: 'GPU',
    icon: 'solar:cpu-linear',
    what: 'Память, пропускная способность, TFLOPS, TDP',
    source: 'gpu-specs',
    sourceLogo: githubLogo,
    logos: [nvidiaLogo, amdLogo],
    hint: 'Открытый реестр паспортов ускорителей: у каждого значения – ссылка на документ производителя и цитата. Цен нет – их задаёте в каталоге.',
  },
  {
    id: 'models',
    title: 'Модели',
    icon: 'solar:widget-4-linear',
    what: 'Параметры, слои, KV-головы, контекст',
    source: 'Hugging Face',
    sourceLogo: hfLogo,
    logos: [qwenLogo, deepseekLogo, hfLogo],
    hint: 'Архитектура читается из config.json модели. Закрытые репозитории (Llama, Gemma) без доступа config не отдают – такие записи помечены.',
  },
  {
    id: 'prices',
    title: 'Цены',
    icon: 'solar:tag-price-linear',
    what: 'Цены GPU и платформ из прайс-листов поставщиков',
    source: 'прайс-листы',
    logos: [],
    hint: '',
  },
  {
    id: 'custom',
    title: 'Свой JSON',
    icon: 'solar:link-minimalistic-2-linear',
    what: 'Выгрузка по ссылке',
    source: 'ваша ссылка',
    logos: [],
    hint: 'Массив объектов или { data: [...] }. Для GPU нужны name и vramGb (или memory), для моделей – name, paramsMrd и maxContextTokens. Сервер должен разрешать CORS.',
  },
];

const norm = (value: string) => value.toLowerCase().replace(/[\s_\-.]+/g, '');

export interface CatalogApiImportDialogProps {
  open: boolean;
  onClose: () => void;
  /**
   * Каталог пополнен – страница перечитывает данные.
   * done=true: всё добавлено, страница сама закрывает диалог и открывает вкладку target.
   */
  onImported: (target: 'model' | 'gpu', done: boolean) => void;
}

/** «Было → стало» по полям позиции из каталога. Снятая галочка – поле остаётся как в каталоге. */
function SourceChangesPanel({
  changes,
  rejected,
  onToggle,
}: {
  changes: SourceChange[];
  rejected: string[];
  onToggle: (field: string) => void;
}) {
  const show = (value: number | null) =>
    value == null ? 'пусто' : value.toLocaleString('ru-RU', { maximumFractionDigits: 3 });
  return (
    <div className="mt-1 ml-11 rounded-lg border border-border bg-muted/30 px-3 py-2 text-sm">
      <p className="mb-1 text-xs text-muted-foreground">
        Что запишется в каталог. Снимите галочку, чтобы оставить значение каталога.
      </p>
      <ul className="grid gap-1">
        {changes.map((change) => (
          <li key={change.field}>
            <label className="flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={!rejected.includes(change.field)}
                onChange={() => onToggle(change.field)}
                className="size-4 accent-primary"
              />
              <span className="w-44 shrink-0 text-muted-foreground">{change.label}</span>
              <span className="tabular-nums">
                <span className={change.from == null ? 'text-muted-foreground' : 'line-through'}>
                  {show(change.from)}
                </span>
                {' → '}
                <b>{show(change.to)}</b>
              </span>
            </label>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Счётчик-кнопка: клик выделяет ровно эти позиции, повторный клик снимает выделение. */
function PickCount({
  label,
  keys,
  selected,
  onSelect,
  className,
}: {
  label: string;
  keys: string[];
  selected: string[];
  onSelect: (keys: string[]) => void;
  className: string;
}) {
  const active =
    keys.length > 0 &&
    selected.length === keys.length &&
    keys.every((key) => selected.includes(key));
  if (!keys.length) {
    return (
      <span className="px-1.5 py-0.5">
        {label} <b className={className}>0</b>
      </span>
    );
  }
  return (
    <button
      type="button"
      aria-pressed={active}
      title={active ? 'Показать все позиции' : 'Показать и выделить только эти'}
      onClick={() => onSelect(active ? [] : keys)}
      className={`rounded-md px-1.5 py-0.5 underline-offset-2 hover:underline ${active ? 'bg-primary/10 text-foreground' : ''}`}
    >
      {label} <b className={className}>{keys.length}</b>
    </button>
  );
}

export default function CatalogApiImportDialog({
  open,
  onClose,
  onImported,
}: CatalogApiImportDialogProps) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent
        onOpenAutoFocus={(event) => event.preventDefault()}
        className="max-h-[92vh] gap-5 overflow-y-auto [--dialog-pad:2rem] sm:max-w-4xl"
      >
        <DialogHeader>
          <DialogTitle className="text-xl">Импорт по API</DialogTitle>
          <p className="text-sm text-muted-foreground">
            Выберите, что пополнить. В каталог попадёт только отмеченное.
          </p>
        </DialogHeader>
        {open && <ImportBody onClose={onClose} onImported={onImported} />}
      </DialogContent>
    </Dialog>
  );
}

function ImportBody({ onClose, onImported }: Omit<CatalogApiImportDialogProps, 'open'>) {
  const [group, setGroup] = useState<Group>('gpus');
  const [modelSource, setModelSource] = useState<ModelSource>('openrouter');
  const [query, setQuery] = useState('');
  const [customUrl, setCustomUrl] = useState('');
  const [customTarget, setCustomTarget] = useState<'gpus' | 'models'>('gpus');
  const [items, setItems] = useState<Item[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [latency, setLatency] = useState<number | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  // Клик по «можно добавить / дополнить» показывает только эти позиции и выделяет их
  const [onlyKeys, setOnlyKeys] = useState<string[] | null>(null);
  const pick = (keys: string[]) => {
    setSelected(keys);
    setOnlyKeys(keys.length ? keys : null);
    setPage(1);
  };
  const [page, setPage] = useState(1);
  // Неполные записи (нет обязательных полей, закрытые модели) добавить всё равно нельзя – по умолчанию скрыты
  const [hideIncomplete, setHideIncomplete] = useState(true);
  const [importing, setImporting] = useState(false);
  const [existing, setExisting] = useState<{ models: AiModel[]; gpus: Gpu[] }>({
    models: [],
    gpus: [],
  });

  const target: 'gpus' | 'models' =
    group === 'custom' ? customTarget : group === 'prices' ? 'gpus' : group;

  // Что уже есть в каталоге – чтобы не плодить дубли и знать, что можно дополнить
  const loadExisting = useCallback(
    () =>
      Promise.allSettled([api.getModels(), api.getGpus()]).then(([models, gpus]) =>
        setExisting({
          models: models.status === 'fulfilled' ? models.value : [],
          gpus: gpus.status === 'fulfilled' ? gpus.value : [],
        })
      ),
    []
  );
  useEffect(() => {
    void loadExisting();
  }, [loadExisting]);

  const inCatalog = useCallback(
    (item: Item) => {
      if (target === 'gpus') {
        const name = norm((item.input as GpuInput).name);
        return existing.gpus.some((gpu) => norm(gpu.name) === name);
      }
      const model = item.input as AiModelInput;
      return existing.models.some(
        (m) =>
          (model.hfId && (m.hfId ?? '').toLowerCase() === model.hfId.toLowerCase()) ||
          norm(m.name) === norm(model.name)
      );
    },
    [existing, target]
  );

  // Карта уже в каталоге, но у неё пусты поля, которые есть в источнике (например, TOPS INT8) –
  // такую можно дополнить: дописываются только пустые поля, ручные значения не меняются
  // Позиция уже в каталоге: что из источника можно дописать в пустые поля и что там изменилось.
  // Ручные значения молча не перезаписываем – изменения показываются «было → стало» и принимаются галочкой
  const changesFor = useCallback(
    (item: Item): { id: number; changes: SourceChange[] } | null => {
      if (item.blocked) return null;
      if (target === 'gpus') {
        const input = item.input as GpuInput;
        const current = existing.gpus.find((gpu) => norm(gpu.name) === norm(input.name));
        if (!current) return null;
        const changes = gpuSourceChanges(current, input);
        return changes.length ? { id: current.id, changes } : null;
      }
      const input = item.input as AiModelInput;
      const current = existing.models.find(
        (m) =>
          (input.hfId && (m.hfId ?? '').toLowerCase() === input.hfId.toLowerCase()) ||
          norm(m.name) === norm(input.name)
      );
      if (!current) return null;
      const changes = modelSourceChanges(current, input);
      return changes.length ? { id: current.id, changes } : null;
    },
    [existing, target]
  );
  // Снятые галочки у отдельных полей: ключ позиции → поля, которые не принимаем
  const [rejectedFields, setRejectedFields] = useState<Record<string, string[]>>({});

  const load = useCallback(
    async (nextGroup: Group, search: string, source: ModelSource) => {
      if (nextGroup === 'custom' && !customUrl.trim()) {
        setItems([]);
        return;
      }
      setLoading(true);
      setError('');
      const started = performance.now();
      try {
        let data: Item[];
        if (nextGroup === 'gpus') data = await searchGpuSpecs(search, 300, { browse: true });
        else if (nextGroup === 'models')
          data =
            source === 'openrouter'
              ? await searchOpenRouterModels(search, 24)
              : await searchHuggingFaceModels(search, 16);
        else data = await fetchCustomCatalogJson(customUrl.trim(), customTarget);
        setItems(data);
        setLatency(Math.round(performance.now() - started));
      } catch (cause) {
        setItems([]);
        setLatency(null);
        setError(
          `Источник не ответил: ${cause instanceof Error ? cause.message : String(cause)}. ` +
            'Возможно, нет выхода в интернет из браузера.'
        );
      } finally {
        setSelected([]);
        setOnlyKeys(null);
        setPage(1);
        setLoading(false);
      }
    },
    [customUrl, customTarget]
  );

  // Первая загрузка: весь список серверных GPU
  useEffect(() => {
    const timer = setTimeout(() => void load('gpus', '', 'openrouter'), 0);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function switchGroup(next: Group) {
    setGroup(next);
    setQuery('');
    setItems([]);
    setError('');
    if (next === 'gpus' || next === 'models') void load(next, '', modelSource);
  }

  const selectable = useCallback(
    (item: Item) => (!item.blocked && !inCatalog(item)) || changesFor(item) != null,
    [inCatalog, changesFor]
  );
  const stats = useMemo(
    () => ({
      freshKeys: items.filter((item) => !item.blocked && !inCatalog(item)).map((item) => item.key),
      fillKeys: items
        .filter((item) => changesFor(item)?.changes.some(({ kind }) => kind === 'fill'))
        .map((item) => item.key),
      changeKeys: items
        .filter((item) => changesFor(item)?.changes.some(({ kind }) => kind === 'change'))
        .map((item) => item.key),
      // «Уже в каталоге» – только те, с которыми делать нечего
      present: items.filter((item) => inCatalog(item) && changesFor(item) == null).length,
      partial: items.filter((item) => item.blocked && !inCatalog(item)).length,
    }),
    [items, inCatalog, changesFor]
  );
  const shownItems = onlyKeys
    ? items.filter((item) => onlyKeys.includes(item.key))
    : hideIncomplete
      ? items.filter((item) => !(item.blocked && !inCatalog(item)))
      : items;
  const pageCount = Math.max(1, Math.ceil(shownItems.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const pageItems = shownItems.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const meta = GROUPS.find((item) => item.id === group)!;

  async function handleImport() {
    const chosen = items.filter((item) => selected.includes(item.key));
    if (!chosen.length || importing) return;
    setImporting(true);
    let added = 0;
    let updated = 0;
    const failed: string[] = [];
    for (const item of chosen) {
      try {
        const found = changesFor(item);
        if (found) {
          const skip = rejectedFields[item.key] ?? [];
          const accepted = found.changes.filter(({ field }) => !skip.includes(field));
          if (!accepted.length) continue;
          const current =
            target === 'gpus'
              ? existing.gpus.find(({ id }) => id === found.id)
              : existing.models.find(({ id }) => id === found.id);
          if (!current) continue;
          if (target === 'gpus') {
            await api.updateGpu(
              found.id,
              applyGpuChanges(current as Gpu, item.input as GpuInput, accepted)
            );
          } else {
            await api.updateModel(
              found.id,
              applyModelChanges(current as AiModel, item.input as AiModelInput, accepted)
            );
          }
          updated += 1;
        } else if (target === 'gpus') {
          await api.createGpu(item.input as GpuInput);
          added += 1;
        } else {
          await api.createModel(item.input as AiModelInput);
          added += 1;
        }
      } catch (cause) {
        failed.push(`${item.title}: ${getApiError(cause).message}`);
      }
    }
    setImporting(false);
    setSelected([]);
    setOnlyKeys(null);
    const done = failed.length === 0;
    if (added || updated) {
      toast.success(
        [added && `Добавлено в каталог: ${added}`, updated && `Обновлено: ${updated}`]
          .filter(Boolean)
          .join(' · ')
      );
      void loadExisting();
      onImported(target === 'gpus' ? 'gpu' : 'model', done);
    }
    if (!done) {
      toast.error(`Не добавлено: ${failed.length}`, { description: failed.slice(0, 3).join('\n') });
      return;
    }
    if (!added && !updated) onClose();
  }

  const selectableKeys = items.filter(selectable).map((item) => item.key);
  const allSelected = selectableKeys.length > 0 && selected.length === selectableKeys.length;

  return (
    <>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {GROUPS.map((item) => {
          const active = item.id === group;
          return (
            <button
              key={item.id}
              type="button"
              aria-pressed={active}
              onClick={() => switchGroup(item.id)}
              className={`flex flex-col gap-1 rounded-xl border-2 px-4 py-3 text-left transition-colors ${
                active ? 'border-primary bg-primary/5' : 'border-border hover:border-foreground/30'
              }`}
            >
              <span className="flex items-center gap-2 text-[15px] font-semibold text-foreground">
                {/* Есть логотипы справа — значок слева лишний */}
                {item.logos.length === 0 && (
                  <Icon
                    icon={item.icon}
                    className={`size-[18px] ${active ? 'text-primary' : 'text-muted-foreground'}`}
                    aria-hidden="true"
                  />
                )}
                {item.title}
                {item.logos.length > 0 && (
                  <span className="ml-auto flex -space-x-1.5" aria-hidden="true">
                    {item.logos.map((logo) => (
                      <span
                        key={logo}
                        className="grid size-6 place-items-center rounded-md border border-border/70 bg-background ring-2 ring-background"
                      >
                        <img src={logo} alt="" className="size-4 object-contain" />
                      </span>
                    ))}
                  </span>
                )}
              </span>
              <span className="text-xs leading-snug text-muted-foreground">{item.what}</span>
            </button>
          );
        })}
      </div>

      {group === 'prices' ? (
        <PriceFeedPanel onClose={onClose} onApplied={() => onImported('gpu', false)} />
      ) : (
        <>
          <div className="flex flex-col gap-3 rounded-xl border border-border bg-muted/30 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span className="flex items-center gap-1.5">
                Источник:{' '}
                {meta.sourceLogo && !(group === 'models' && modelSource === 'openrouter') && (
                  <img src={meta.sourceLogo} alt="" className="size-4 object-contain" />
                )}
                <b>
                  {group === 'models' && modelSource === 'openrouter'
                    ? 'OpenRouter + Hugging Face'
                    : meta.source}
                </b>
                <InfoHint>
                  {group === 'models' && modelSource === 'openrouter'
                    ? 'OpenRouter даёт список популярных открытых моделей и ссылку на Hugging Face; архитектуру берём из config.json на HF.'
                    : meta.hint}
                </InfoHint>
              </span>
              {group !== 'custom' && (
                <span className="flex items-center gap-1.5 text-xs text-muted-foreground tabular-nums">
                  <span
                    aria-hidden="true"
                    className={`size-2 rounded-full ${
                      loading
                        ? 'animate-pulse bg-sky-500'
                        : error
                          ? 'bg-rose-500'
                          : 'bg-emerald-500'
                    }`}
                  />
                  {loading
                    ? 'загрузка…'
                    : error
                      ? 'нет связи'
                      : latency != null
                        ? `на связи · ${latency} мс`
                        : ''}
                </span>
              )}
            </div>

            {group === 'models' && (
              <div
                role="radiogroup"
                className="inline-flex w-fit gap-1 rounded-lg border border-border bg-background p-1"
              >
                {(
                  [
                    { id: 'openrouter', label: 'OpenRouter', logo: openrouterLogo },
                    { id: 'hf', label: 'Hugging Face', logo: hfLogo },
                  ] as const
                ).map((source) => (
                  <button
                    key={source.id}
                    type="button"
                    role="radio"
                    aria-checked={modelSource === source.id}
                    onClick={() => {
                      setModelSource(source.id);
                      void load('models', query, source.id);
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium ${
                      modelSource === source.id
                        ? 'bg-primary text-primary-foreground'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    <span className="grid size-5 place-items-center rounded bg-background">
                      <img src={source.logo} alt="" className="size-3.5 object-contain" />
                    </span>
                    {source.label}
                  </button>
                ))}
              </div>
            )}

            <form
              onSubmit={(event) => {
                event.preventDefault();
                void load(group, query, modelSource);
              }}
              className="flex flex-wrap items-center gap-2"
            >
              {group === 'custom' ? (
                <>
                  <Input
                    aria-label="Ссылка на JSON"
                    value={customUrl}
                    onChange={(event) => setCustomUrl(event.target.value)}
                    placeholder="https://example.com/gpus.json"
                    className="min-w-60 flex-1 font-mono"
                  />
                  <select
                    aria-label="Куда добавить"
                    value={customTarget}
                    onChange={(event) => setCustomTarget(event.target.value as 'gpus' | 'models')}
                    className="h-10 rounded-lg border border-input bg-background px-3 text-sm"
                  >
                    <option value="gpus">в GPU</option>
                    <option value="models">в модели</option>
                  </select>
                </>
              ) : (
                <div className="relative min-w-60 flex-1">
                  <Icon
                    icon="solar:magnifier-linear"
                    className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <Input
                    aria-label="Поиск"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder={
                      group === 'gpus'
                        ? 'H200, MI300X, L40S, RTX 4090…'
                        : 'Qwen3, DeepSeek, Mistral…'
                    }
                    className="pl-9"
                  />
                </div>
              )}
              <Button type="submit" variant="outline" disabled={loading}>
                <Icon
                  icon="solar:refresh-linear"
                  className={loading ? 'animate-spin' : undefined}
                  aria-hidden="true"
                />
                {group === 'custom' ? 'Загрузить' : 'Найти'}
              </Button>
            </form>
          </div>

          <div className="flex min-h-72 flex-col gap-3">
            {!loading && items.length > 0 && (
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
                <span className="px-1.5 py-0.5">
                  Найдено <b className="text-foreground">{items.length}</b>
                </span>
                <PickCount
                  label="можно добавить"
                  keys={stats.freshKeys}
                  selected={selected}
                  onSelect={pick}
                  className="text-emerald-700"
                />
                {stats.fillKeys.length > 0 && (
                  <span className="flex items-center gap-1">
                    <PickCount
                      label="можно дополнить"
                      keys={stats.fillKeys}
                      selected={selected}
                      onSelect={pick}
                      className="text-link"
                    />
                    <InfoHint>
                      Карта уже есть в каталоге, но у неё пусты поля, которые есть в источнике.
                      Дописываются только пустые поля, введённые вручную значения не меняются.
                    </InfoHint>
                  </span>
                )}
                {stats.changeKeys.length > 0 && (
                  <span className="flex items-center gap-1">
                    <PickCount
                      label="изменилось в источнике"
                      keys={stats.changeKeys}
                      selected={selected}
                      onSelect={pick}
                      className="text-amber-700"
                    />
                    <InfoHint>
                      В источнике другие значения, чем в каталоге (разница больше 3 %). Отметьте
                      позицию – под ней появится «было → стало», лишние поля можно снять.
                    </InfoHint>
                  </span>
                )}
                {stats.present > 0 && (
                  <span className="px-1.5 py-0.5">уже в каталоге: {stats.present}</span>
                )}
                {stats.partial > 0 && (
                  <label className="ml-auto flex cursor-pointer items-center gap-2 text-foreground">
                    <Switch
                      checked={hideIncomplete}
                      onCheckedChange={(on) => {
                        setHideIncomplete(on);
                        setPage(1);
                      }}
                    />
                    Скрыть неполные ({stats.partial})
                    <InfoHint>
                      В источнике нет полей, без которых каталог не примет запись (или модель
                      закрыта). Такую позицию можно добавить только вручную со значением из
                      даташита.
                    </InfoHint>
                  </label>
                )}
              </div>
            )}

            {loading ? (
              <p className="py-16 text-center text-sm text-muted-foreground">
                Получаем данные…
                {group === 'models' && modelSource === 'openrouter' && (
                  <span className="mt-1 block text-xs">
                    Первый раз OpenRouter отдаёт список около 15 секунд
                  </span>
                )}
              </p>
            ) : error ? (
              <p
                role="alert"
                className="rounded-xl border border-destructive/30 p-4 text-sm text-destructive-text"
              >
                {error}
              </p>
            ) : group === 'custom' && !customUrl.trim() ? (
              <p className="py-14 text-center text-sm text-muted-foreground">
                Вставьте ссылку на JSON и нажмите «Загрузить».
              </p>
            ) : pageItems.length === 0 ? (
              <p className="py-16 text-center text-sm text-muted-foreground">
                {items.length > 0
                  ? 'Все найденные позиции неполные – снимите «Скрыть неполные», чтобы их увидеть.'
                  : 'Ничего не найдено.'}
              </p>
            ) : (
              <ul className="flex flex-col gap-2">
                {pageItems.map((item) => {
                  const present = inCatalog(item);
                  const found = changesFor(item);
                  const fills = found?.changes.filter(({ kind }) => kind === 'fill') ?? [];
                  const diffs = found?.changes.filter(({ kind }) => kind === 'change') ?? [];
                  const can = selectable(item);
                  const checked = selected.includes(item.key);
                  return (
                    <li key={item.key}>
                      <label
                        className={`flex items-center gap-3 rounded-xl border px-4 py-3 transition-colors ${
                          !can
                            ? 'cursor-default border-border bg-muted/40'
                            : checked
                              ? 'cursor-pointer border-primary bg-primary/5'
                              : 'cursor-pointer border-border hover:border-foreground/30'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={!can}
                          onChange={() =>
                            setSelected((prev) =>
                              prev.includes(item.key)
                                ? prev.filter((key) => key !== item.key)
                                : [...prev, item.key]
                            )
                          }
                          className="size-4 shrink-0 accent-primary disabled:opacity-30"
                        />
                        {target === 'models' ? (
                          <ModelLogo name={item.title} size={30} />
                        ) : (
                          <GpuVendorLogo name={`${item.vendor ?? ''} ${item.title}`} size={30} />
                        )}
                        <span className="min-w-0 flex-1">
                          <span className="flex flex-wrap items-center gap-2">
                            <span
                              className={`text-sm font-semibold ${can ? 'text-foreground' : 'text-muted-foreground'}`}
                            >
                              {item.title}
                            </span>
                            {fills.length > 0 && (
                              <span className="rounded-md bg-primary/10 px-1.5 py-0.5 text-[11px] text-link">
                                дополнить: {fills.map(({ label }) => label).join(', ')}
                              </span>
                            )}
                            {diffs.length > 0 && (
                              <span className="rounded-md bg-amber-50 px-1.5 py-0.5 text-[11px] text-amber-800">
                                изменилось: {diffs.map(({ label }) => label).join(', ')}
                              </span>
                            )}
                            {found ? null : present ? (
                              <span className="rounded-md bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">
                                уже в каталоге
                              </span>
                            ) : item.blocked ? (
                              <span className="rounded-md bg-amber-50 px-1.5 py-0.5 text-[11px] text-amber-800">
                                {item.gated ? 'закрытая модель' : 'неполные данные'}
                              </span>
                            ) : (
                              <span className="rounded-md bg-emerald-50 px-1.5 py-0.5 text-[11px] text-emerald-700">
                                новая
                              </span>
                            )}
                            {item.evidence && item.evidence.length > 0 && (
                              <InfoHint>{item.evidence.join(' · ')}</InfoHint>
                            )}
                          </span>
                          <span
                            className="mt-0.5 block truncate text-xs text-muted-foreground tabular-nums"
                            title={item.blocked ?? item.summary}
                          >
                            {item.blocked && !present ? item.blocked : item.summary}
                          </span>
                        </span>
                        {(() => {
                          const originHref = safeExternalUrl(item.origin);
                          return (
                            originHref && (
                              <a
                                href={originHref}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={(event) => event.stopPropagation()}
                                aria-label="Открыть источник"
                                title="Открыть источник"
                                className="grid size-8 shrink-0 place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
                              >
                                <Icon
                                  icon="solar:square-arrow-right-up-linear"
                                  aria-hidden="true"
                                />
                              </a>
                            )
                          );
                        })()}
                      </label>
                      {checked && found && (
                        <SourceChangesPanel
                          changes={found.changes}
                          rejected={rejectedFields[item.key] ?? []}
                          onToggle={(field) =>
                            setRejectedFields((prev) => {
                              const current = prev[item.key] ?? [];
                              return {
                                ...prev,
                                [item.key]: current.includes(field)
                                  ? current.filter((name) => name !== field)
                                  : [...current, field],
                              };
                            })
                          }
                        />
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
            <PaginationBar
              page={currentPage}
              pageSize={PAGE_SIZE}
              total={shownItems.length}
              onPageChange={setPage}
            />
          </div>

          <DialogFooter className="items-center gap-3 sm:justify-between">
            <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
              {selected.length > 0
                ? `Выбрано: ${selected.length} → каталог «${target === 'gpus' ? 'GPU' : 'Модели'}»`
                : stats.fillKeys.length + stats.changeKeys.length > 0
                  ? 'Отметьте позиции, которые нужно добавить или обновить'
                  : 'Отметьте позиции, которые нужно добавить'}
              {!loading && selectableKeys.length > 1 && (
                <button
                  type="button"
                  onClick={() => {
                    setSelected(allSelected ? [] : selectableKeys);
                    setOnlyKeys(null);
                  }}
                  className="font-medium text-link underline-offset-2 hover:underline"
                >
                  {allSelected
                    ? 'Снять выделение'
                    : stats.fillKeys.length + stats.changeKeys.length > 0
                      ? `Выбрать все (${selectableKeys.length})`
                      : `Выбрать все новые (${selectableKeys.length})`}
                </button>
              )}
            </span>
            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={onClose} disabled={importing}>
                Отмена
              </Button>
              <Button type="button" onClick={handleImport} disabled={!selected.length || importing}>
                {importing
                  ? 'Сохраняем…'
                  : `${stats.fillKeys.length + stats.changeKeys.length > 0 ? 'Сохранить' : 'Добавить'}${selected.length ? ` (${selected.length})` : ''}`}
              </Button>
            </div>
          </DialogFooter>
        </>
      )}
    </>
  );
}
