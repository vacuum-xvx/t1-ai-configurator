import TokenPair from '@/components/ui/TokenPair';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpRight, Check, CircleHelp, Globe, ListFilter, Search, X } from 'lucide-react';
import { Dialog as Primitive } from 'radix-ui';
import {
  Dialog,
  DialogTrigger,
  DialogPortal,
  DialogOverlay,
  DialogTitle,
  DialogDescription,
  DialogClose,
} from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import PaginationBar from '@/components/ui/pagination-bar';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import ModelLogo from '@/components/ModelLogo';
import { api, getApiError } from '@/api';
import { searchHuggingFaceModels } from '@/lib/catalogLookup';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';
import { useWatch, type UseFormReturn } from 'react-hook-form';
import type { AiModel } from '@/api-types';
import type { CalculationForm } from '@/calculation-form';
import { workloadPresets } from './workloads';
import {
  fetchGlobalOpenSourceModels,
  rankCatalogModels,
  rankGlobalOpenModels,
  type GlobalOpenModel,
  type Task,
  type TierGrade,
} from './modelRecommendations';

const taskLabels: Record<Task, string> = {
  assistant: 'Ассистент',
  chat: 'Чат',
  rag: 'RAG',
  code: 'Код',
  batch: 'Батч',
};

const tierBadgeStyles: Record<TierGrade, string> = {
  S: 'border-emerald-200 bg-emerald-500/15 text-emerald-700 dark:border-emerald-800 dark:text-emerald-300',
  A: 'border-blue-200 bg-blue-500/15 text-blue-700 dark:border-blue-800 dark:text-blue-300',
  B: 'border-border bg-muted text-foreground/80',
  C: 'border-border bg-muted/50 text-muted-foreground',
};

const loadKeys = ['rps', 'sessions', 'request', 'response'] as const;
const numberFormat = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 });
const intFormat = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 });

type SourceMode = 'global' | 'catalog';

type TierProps = {
  models: AiModel[];
  form: UseFormReturn<CalculationForm>;
  onModelAdded?: (model: AiModel) => void;
  onSelect: (id: number) => void;
  availableVramGb?: number;
};

export default function ModelTiers({
  models,
  form,
  onModelAdded,
  onSelect,
  availableVramGb,
}: TierProps) {
  const [open, setOpen] = useState(false);
  const [source, setSource] = useState<SourceMode>('global');
  const [task, setTask] = useState<Task>('assistant');
  const [onlyFitsVram, setOnlyFitsVram] = useState(false);
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [addingHfId, setAddingHfId] = useState('');
  const [actionError, setActionError] = useState('');
  const resultsRef = useRef<HTMLElement>(null);

  useLayoutEffect(() => {
    resultsRef.current?.scrollTo({ top: 0, behavior: 'instant' });
  }, [task]);

  const [globalState, setGlobalState] = useState<{
    status: 'idle' | 'loading' | 'ready' | 'error';
    items: GlobalOpenModel[];
    error?: string;
  }>({ status: 'idle', items: [] });

  useEffect(() => {
    if (!open || source !== 'global' || globalState.status === 'ready') return;
    const controller = new AbortController();
    let active = true;
    fetchGlobalOpenSourceModels(controller.signal).then(
      (items) => {
        if (!active) return;
        setGlobalState({ status: 'ready', items });
      },
      (cause: unknown) => {
        if (!active || controller.signal.aborted) return;
        const message =
          cause instanceof Error ? cause.message : 'Не удалось загрузить мировой рейтинг';
        setGlobalState({ status: 'error', items: [], error: message });
        setSource('catalog');
      }
    );
    return () => {
      active = false;
      controller.abort();
    };
  }, [open, source, globalState.status]);

  const currentLoad = useWatch({ control: form.control, name: loadKeys });
  const currentModel = useWatch({ control: form.control, name: 'model' });

  const preset = workloadPresets.find((item) => item.task === task) ?? workloadPresets[0];
  const [rps, sessions, request, response] = preset.values;

  const userTokens = Number(currentLoad[2]) + Number(currentLoad[3]);
  const presetTokens = Number(request) + Number(response);
  const requiredContext = Number.isFinite(userTokens) && userTokens > 0 ? userTokens : presetTokens;

  const rankedCatalog = useMemo(
    () =>
      rankCatalogModels(models, task, {
        requiredContext,
        availableVramGb,
      }),
    [availableVramGb, models, requiredContext, task]
  );

  const rankedGlobal = useMemo(
    () => rankGlobalOpenModels(globalState.items, models, task, requiredContext),
    [globalState.items, models, requiredContext, task]
  );

  const needle = query.trim().toLowerCase();

  const visibleCatalog = useMemo(
    () =>
      rankedCatalog.filter((item) => {
        if (onlyFitsVram && availableVramGb != null && item.fitsVram === false) return false;
        if (
          needle &&
          !item.model.name.toLowerCase().includes(needle) &&
          !(item.model.developer ?? '').toLowerCase().includes(needle)
        ) {
          return false;
        }
        return true;
      }),
    [availableVramGb, needle, onlyFitsVram, rankedCatalog]
  );

  const visibleGlobal = useMemo(
    () =>
      rankedGlobal.filter((item) => {
        if (!needle) return true;
        return (
          item.displayName.toLowerCase().includes(needle) ||
          item.hfId.toLowerCase().includes(needle) ||
          item.provider.toLowerCase().includes(needle)
        );
      }),
    [needle, rankedGlobal]
  );

  // Список длинный (весь мировой топ и весь каталог) – листаем по 10, поиск работает по всему
  const PAGE = 10;
  const pageOf = <T,>(items: T[]) => {
    const current = Math.min(page, Math.max(1, Math.ceil(items.length / PAGE)));
    return items.slice((current - 1) * PAGE, current * PAGE);
  };

  const fittingVramCount = useMemo(
    () => rankedCatalog.filter((item) => item.fitsVram === true).length,
    [rankedCatalog]
  );

  // Выбрали сценарий и модель в нём – нагрузку сценария подставляем вместе с моделью,
  // отдельная кнопка «Подставить нагрузку» была лишним шагом
  function applyProfile() {
    loadKeys.forEach((key, i) =>
      form.setValue(key, preset.values[i], { shouldDirty: true, shouldValidate: true })
    );
  }

  function chooseCatalogModel(model: AiModel) {
    onSelect(model.id);
    applyProfile();
    setOpen(false);
    toast.success(model.name + ' · нагрузка «' + preset.name + '»');
  }

  async function chooseGlobalModel(hfId: string, existing?: AiModel) {
    setActionError('');
    if (existing) {
      chooseCatalogModel(existing);
      return;
    }
    setAddingHfId(hfId);
    try {
      const matches = await searchHuggingFaceModels(hfId, 5);
      const match = matches.find((item) => item.input.hfId?.toLowerCase() === hfId.toLowerCase());
      if (!match || match.blocked) {
        setActionError(
          match?.blocked ??
            `Модель ${hfId} не найдена в открытом доступе Hugging Face (или не хватает параметров в config.json).`
        );
        return;
      }
      const created = await api.createModel(match.input);
      onModelAdded?.(created);
      onSelect(created.id);
      applyProfile();
      setOpen(false);
      toast.success(`Добавлена из мирового топа: ${created.name}`);
    } catch (cause) {
      setActionError(
        getApiError(cause).message ||
          'Не удалось импортировать модель с Hugging Face. Проверьте сеть или добавьте её в каталоге.'
      );
    } finally {
      setAddingHfId('');
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (addingHfId) return;
        if (next) {
          const active = workloadPresets.find((item) =>
            item.values.every((val, i) => val === currentLoad[i])
          );
          if (active) setTask(active.task);
          setOnlyFitsVram(availableVramGb != null && fittingVramCount > 0);
          setQuery('');
          setActionError('');
          if (globalState.status === 'idle') {
            setGlobalState({ status: 'loading', items: [] });
          }
        }
        setOpen(next);
      }}
    >
      <DialogTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-8 gap-1.5 px-2 text-link hover:bg-muted hover:text-link"
        >
          <ListFilter aria-hidden />
          Рейтинг LLM
        </Button>
      </DialogTrigger>
      <DialogPortal>
        <DialogOverlay />
        <Primitive.Content className="fixed inset-y-0 right-0 z-50 flex w-full max-w-[580px] flex-col overflow-hidden border-l bg-background text-sm shadow-xl outline-none motion-safe:data-open:animate-in motion-safe:data-open:slide-in-from-right motion-safe:data-closed:animate-out motion-safe:data-closed:slide-out-to-right duration-200">
          <header className="relative border-b px-5 py-5 sm:px-7">
            <DialogTitle className="flex items-center gap-2 pr-10 text-lg font-semibold">
              Рейтинг LLM с открытыми весами
            </DialogTitle>
            <DialogDescription className="mt-1.5 text-xs leading-5">
              {source === 'global'
                ? 'Рейтинг моделей с открытыми весами по индексам Artificial Analysis (данные OpenRouter). Модели, которых нет в каталоге, можно добавить из Hugging Face.'
                : 'Ранжирование моделей вашего каталога по архитектуре (активные параметры, GQA KV-кэш, контекст, квантование).'}
            </DialogDescription>
            <DialogClose asChild>
              <Button
                disabled={!!addingHfId}
                type="button"
                aria-label="Закрыть"
                variant="ghost"
                size="icon-sm"
                className="absolute top-4 right-4"
              >
                <X />
              </Button>
            </DialogClose>

            <div className="mt-4 flex flex-wrap items-center gap-2">
              <div
                role="group"
                aria-label="Источник тир-листа"
                className="inline-flex rounded-xl bg-muted p-1"
              >
                <button
                  type="button"
                  disabled={!!addingHfId}
                  aria-pressed={source === 'global'}
                  onClick={() => {
                    setSource('global');
                    setPage(1);
                    setActionError('');
                    if (globalState.status === 'error' || globalState.status === 'idle') {
                      setGlobalState({ status: 'loading', items: [] });
                    }
                  }}
                  className="inline-flex h-7 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground aria-pressed:bg-background aria-pressed:text-foreground aria-pressed:shadow-xs"
                >
                  <Globe className="size-3.5" aria-hidden />
                  Мировой топ
                  {globalState.status === 'ready' && (
                    <span className="opacity-65">({globalState.items.length})</span>
                  )}
                </button>
                <button
                  type="button"
                  disabled={!!addingHfId}
                  aria-pressed={source === 'catalog'}
                  onClick={() => {
                    setSource('catalog');
                    setPage(1);
                    setActionError('');
                  }}
                  className="inline-flex h-7 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground aria-pressed:bg-background aria-pressed:text-foreground aria-pressed:shadow-xs"
                >
                  Наш каталог
                  <span className="opacity-65">({models.length})</span>
                </button>
              </div>
              {globalState.status === 'error' && source === 'catalog' && (
                <span className="text-[11px] text-muted-foreground">
                  Мировой рейтинг недоступен – показан каталог
                </span>
              )}
            </div>

            <div
              role="group"
              aria-label="Задача для модели"
              className="mt-3 flex flex-wrap gap-1 rounded-xl bg-muted p-1"
            >
              {workloadPresets.map((item) => (
                <button
                  type="button"
                  key={item.task}
                  disabled={!!addingHfId}
                  aria-pressed={task === item.task}
                  className="h-8 flex-auto rounded-lg px-2 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground aria-pressed:bg-background aria-pressed:text-foreground aria-pressed:shadow-xs"
                  onClick={() => {
                    setTask(item.task);
                    setPage(1);
                  }}
                >
                  {taskLabels[item.task]}
                </button>
              ))}
            </div>
            <p className="mt-3 text-xs text-muted-foreground tabular-nums">
              С моделью подставим нагрузку: {rps} RPS · {sessions} сессий ·{' '}
              <TokenPair input={request} output={response} /> ток.
            </p>
          </header>

          <div className="flex flex-wrap items-center gap-3 border-b bg-muted/30 px-5 py-2.5 sm:px-7">
            <div className="relative min-w-44 flex-1">
              <Search
                aria-hidden
                className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                type="search"
                aria-label="Поиск в тир-листе"
                placeholder="Фильтр по названию или автору…"
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setPage(1);
                }}
                className="h-8 pl-8 text-xs"
              />
            </div>
            {source === 'catalog' && availableVramGb != null && (
              <label className="flex cursor-pointer items-center gap-2 text-xs font-medium">
                <Checkbox
                  checked={onlyFitsVram}
                  onCheckedChange={(checked) => setOnlyFitsVram(checked === true)}
                />
                Помещается в {intFormat.format(availableVramGb)} ГБ ({fittingVramCount})
              </label>
            )}
          </div>

          {actionError && (
            <p
              role="alert"
              className="border-b bg-rose-50 px-5 py-2.5 text-xs text-rose-700 sm:px-7 dark:bg-rose-950/40 dark:text-rose-300"
            >
              {actionError}
            </p>
          )}

          <section ref={resultsRef} className="min-h-0 flex-1 overflow-y-auto px-4 py-3 sm:px-6">
            {source === 'global' ? (
              globalState.status === 'loading' ? (
                <p role="status" className="py-12 text-center text-sm text-muted-foreground">
                  Загружаем мировой рейтинг Artificial Analysis…
                </p>
              ) : !visibleGlobal.length ? (
                <p className="py-10 text-center text-sm text-muted-foreground">
                  В мировом топе ничего не найдено по запросу.
                </p>
              ) : (
                <>
                  <ol className="space-y-2">
                    {pageOf(visibleGlobal).map((item) => {
                      const existing = item.catalogModel;
                      const selected = existing && String(existing.id) === currentModel;
                      const short = !item.contextFits;
                      return (
                        <li
                          key={item.hfId}
                          className={cn(
                            'grid grid-cols-[auto_1fr] items-start gap-3.5 rounded-xl border border-border/70 p-3.5 transition-colors hover:bg-muted/35',
                            selected && 'border-primary/40 bg-blue-50/40 dark:bg-blue-950/20'
                          )}
                        >
                          <div className="flex flex-col items-center gap-1 pt-0.5">
                            <span
                              className={cn(
                                'grid size-8 place-items-center rounded-lg border text-sm font-bold',
                                tierBadgeStyles[item.tier]
                              )}
                            >
                              {item.tier}
                            </span>
                            <span
                              title="Индекс Artificial Analysis Intelligence"
                              className="text-[11px] font-medium text-muted-foreground tabular-nums"
                            >
                              AA {item.intelligenceIndex}
                            </span>
                          </div>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <a
                                className="inline-flex min-w-0 items-center gap-2 font-semibold hover:text-link"
                                href={'https://huggingface.co/' + item.hfId}
                                target="_blank"
                                rel="noreferrer"
                              >
                                <ModelLogo name={item.hfId} size={22} />
                                <span className="break-words">{item.displayName}</span>
                                <ArrowUpRight className="size-3.5 shrink-0 text-muted-foreground" />
                              </a>
                              {existing && (
                                <Badge
                                  variant="outline"
                                  className="h-5 border-emerald-200 bg-emerald-500/10 px-1.5 text-[11px] text-emerald-700 dark:border-emerald-800 dark:text-emerald-300"
                                >
                                  В каталоге
                                </Badge>
                              )}
                              {item.isMultimodal && (
                                <Badge variant="outline" className="h-5 px-1.5 text-[11px]">
                                  Vision
                                </Badge>
                              )}
                              {item.hasTools && (
                                <Badge variant="outline" className="h-5 px-1.5 text-[11px]">
                                  Tools
                                </Badge>
                              )}
                              <Popover>
                                <PopoverTrigger asChild>
                                  <button
                                    type="button"
                                    aria-label={
                                      'Почему ранг ' + item.tier + ' у ' + item.displayName
                                    }
                                    className="grid size-6 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-link focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:bg-muted data-[state=open]:text-link"
                                  >
                                    <CircleHelp className="size-4" aria-hidden />
                                  </button>
                                </PopoverTrigger>
                                <PopoverContent
                                  align="end"
                                  collisionPadding={14}
                                  aria-label={'Обоснование для ' + item.displayName}
                                  className="max-h-[var(--radix-popover-content-available-height)] w-[min(22rem,calc(100vw-2rem))] overflow-auto text-xs leading-5"
                                >
                                  <h4 className="text-sm font-semibold">
                                    {taskLabels[task]} · Тир {item.tier} ({item.score}/100)
                                  </h4>
                                  <ul className="mt-2 list-disc space-y-1 pl-4 text-muted-foreground">
                                    {item.factors.map((factor) => (
                                      <li key={factor}>{factor}</li>
                                    ))}
                                  </ul>
                                  <p className="mt-2.5 border-t pt-2 text-[11px] text-muted-foreground">
                                    HF: <span className="font-mono">{item.hfId}</span>
                                  </p>
                                </PopoverContent>
                              </Popover>
                            </div>

                            <p className="mt-1 text-xs leading-5 text-muted-foreground">
                              {item.summary}
                            </p>

                            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground tabular-nums">
                                {item.paramsHintB != null && (
                                  <span className="rounded-md bg-muted/70 px-1.5 py-0.5">
                                    {numberFormat.format(item.paramsHintB)}B
                                    {item.activeHintB != null
                                      ? ` · акт. ${numberFormat.format(item.activeHintB)}B`
                                      : ''}
                                  </span>
                                )}
                                {item.contextLength != null && (
                                  <span className="rounded-md bg-muted/70 px-1.5 py-0.5">
                                    {intFormat.format(item.contextLength / 1024)}K ток.
                                  </span>
                                )}
                                {item.pricePerMOutputUsd != null && (
                                  <span className="rounded-md bg-muted/70 px-1.5 py-0.5">
                                    ~${numberFormat.format(item.pricePerMOutputUsd)}/1M вых.
                                  </span>
                                )}
                              </div>

                              <Button
                                type="button"
                                variant={selected ? 'secondary' : 'outline'}
                                size="sm"
                                disabled={short || !!addingHfId}
                                onClick={() => void chooseGlobalModel(item.hfId, existing)}
                              >
                                {short ? (
                                  'Малый контекст'
                                ) : addingHfId === item.hfId ? (
                                  'Добавляем…'
                                ) : selected ? (
                                  <>
                                    <Check />
                                    Выбрана
                                  </>
                                ) : existing ? (
                                  'Выбрать'
                                ) : (
                                  'Добавить и выбрать'
                                )}
                              </Button>
                            </div>
                          </div>
                        </li>
                      );
                    })}
                  </ol>
                  <PaginationBar
                    page={page}
                    pageSize={PAGE}
                    total={visibleGlobal.length}
                    onPageChange={setPage}
                  />
                </>
              )
            ) : !models.length ? (
              <p className="py-10 text-center text-sm text-muted-foreground">
                В каталоге пока нет моделей.
              </p>
            ) : !visibleCatalog.length ? (
              <p className="py-10 text-center text-sm text-muted-foreground">
                Ни одна модель не подходит под текущий фильтр.{' '}
                {onlyFitsVram && (
                  <button
                    type="button"
                    className="font-medium text-link underline"
                    onClick={() => setOnlyFitsVram(false)}
                  >
                    Показать все
                  </button>
                )}
              </p>
            ) : (
              <>
                <ol className="space-y-2">
                  {pageOf(visibleCatalog).map((item) => {
                    const { model, tier, score, summary, factors } = item;
                    const selected = String(model.id) === currentModel;
                    const short = !item.contextFits;
                    return (
                      <li
                        key={model.id}
                        className={cn(
                          'grid grid-cols-[auto_1fr] items-start gap-3.5 rounded-xl border border-border/70 p-3.5 transition-colors hover:bg-muted/35',
                          selected && 'border-primary/40 bg-blue-50/40 dark:bg-blue-950/20'
                        )}
                      >
                        <div className="flex flex-col items-center gap-1 pt-0.5">
                          <span
                            className={cn(
                              'grid size-8 place-items-center rounded-lg border text-sm font-bold',
                              tierBadgeStyles[tier]
                            )}
                          >
                            {tier}
                          </span>
                          <span className="text-[11px] font-medium text-muted-foreground tabular-nums">
                            {score}/100
                          </span>
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="inline-flex min-w-0 items-center gap-2 font-semibold">
                              <ModelLogo name={model.hfId ?? model.name} size={22} />
                              <span className="break-words">{model.name}</span>
                            </span>
                            {item.isMoE && (
                              <Badge variant="outline" className="h-5 px-1.5 text-[11px]">
                                MoE
                              </Badge>
                            )}
                            {item.isMultimodal && (
                              <Badge variant="outline" className="h-5 px-1.5 text-[11px]">
                                Vision
                              </Badge>
                            )}
                            <Popover>
                              <PopoverTrigger asChild>
                                <button
                                  type="button"
                                  aria-label={'Почему ранг ' + tier + ' у ' + model.name}
                                  className="grid size-6 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-link focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:bg-muted data-[state=open]:text-link"
                                >
                                  <CircleHelp className="size-4" aria-hidden />
                                </button>
                              </PopoverTrigger>
                              <PopoverContent
                                align="end"
                                collisionPadding={14}
                                aria-label={'Обоснование для ' + model.name}
                                className="max-h-[var(--radix-popover-content-available-height)] w-[min(22rem,calc(100vw-2rem))] overflow-auto text-xs leading-5"
                              >
                                <h4 className="text-sm font-semibold">
                                  {taskLabels[task]} · Тир {tier} ({score}/100)
                                </h4>
                                <ul className="mt-2 list-disc space-y-1 pl-4 text-muted-foreground">
                                  {factors.map((factor) => (
                                    <li key={factor}>{factor}</li>
                                  ))}
                                </ul>
                                {model.source && (
                                  <a
                                    className="mt-3 inline-flex items-center gap-1 font-medium text-link hover:underline"
                                    href={model.source}
                                    target="_blank"
                                    rel="noreferrer"
                                  >
                                    Источник в каталоге
                                  </a>
                                )}
                              </PopoverContent>
                            </Popover>
                          </div>

                          <p className="mt-1 text-xs leading-5 text-muted-foreground">{summary}</p>

                          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground tabular-nums">
                              {model.paramsMrd != null && (
                                <span className="rounded-md bg-muted/70 px-1.5 py-0.5">
                                  {numberFormat.format(model.paramsMrd)}B
                                  {item.isMoE && model.activeParamsMrd != null
                                    ? ` · акт. ${numberFormat.format(model.activeParamsMrd)}B`
                                    : ''}
                                </span>
                              )}
                              {model.maxContextTokens != null && (
                                <span className="rounded-md bg-muted/70 px-1.5 py-0.5">
                                  {intFormat.format(model.maxContextTokens / 1024)}K ток.
                                </span>
                              )}
                              {item.estimatedMinVramGb != null && (
                                <span
                                  className={cn(
                                    'rounded-md px-1.5 py-0.5',
                                    item.fitsVram === true
                                      ? 'bg-emerald-500/10 font-medium text-emerald-700 dark:text-emerald-300'
                                      : item.fitsVram === false
                                        ? 'bg-rose-500/10 text-rose-700 dark:text-rose-300'
                                        : 'bg-muted/70'
                                  )}
                                >
                                  от ~{numberFormat.format(item.estimatedMinVramGb)} ГБ (
                                  {item.bestPrecision})
                                </span>
                              )}
                            </div>

                            <Button
                              type="button"
                              variant={selected ? 'secondary' : 'outline'}
                              size="sm"
                              disabled={short}
                              onClick={() => chooseCatalogModel(model)}
                            >
                              {short ? (
                                'Малый контекст'
                              ) : selected ? (
                                <>
                                  <Check />
                                  Выбрана
                                </>
                              ) : (
                                'Выбрать'
                              )}
                            </Button>
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ol>
                <PaginationBar
                  page={page}
                  pageSize={PAGE}
                  total={visibleCatalog.length}
                  onPageChange={setPage}
                />
              </>
            )}
          </section>
        </Primitive.Content>
      </DialogPortal>
    </Dialog>
  );
}
