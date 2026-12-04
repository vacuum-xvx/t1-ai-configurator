// Экран «Каталог»:
// - В колонке «Тесты» у GPU — лаконично «есть» (ведёт на экран тестов с фильтром по этой GPU!) или серым «нет»
// - В колонке «Источник» просроченная дата выровнена в одну линию и при клике открывает диалог:
//   «Доверять данным», «Продлить на 30 дней» или «Свой срок»
// - В модалке добавления/редактирования: закрытые списки (Точности, Форм-фактор, FP8, NVLink, Тип) оформлены выпадающими списками,
//   а обязательные поля помечены звёздочкой * (необязательные цена/источник/тесты — без неё)
import { useState } from 'react';
import { Icon } from '@iconify/react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Field, FieldLabel } from '@/components/ui/field';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Choice } from '../components/Fields';
import { Hint } from '../components/Hint';
import { ModelLogo } from '../components/ModelLogo';
import { GpuVendorLogo } from '../components/VendorLogo';
import { FavoriteStar } from '../components/FavoriteStar';
import { PaginationBar } from '../components/PaginationBar';
import { CatalogApiDialog } from '../components/CatalogApiDialog';
import { GpuCapabilitiesSheet } from '../components/GpuCapabilitiesSheet';
import { catalogSchemas } from '../data/catalog';
import { summarizeGpuCapabilities } from '../engine';
import { useMockup } from '../store/MockupContext';
import { go } from '../useHashRoute';
import { daysOld } from '../format';

const ALL = 'Все';
const head = 'text-xs font-semibold text-muted-foreground py-3 px-3';

const ENUM_FIELD_OPTIONS = {
  precisions: ['BF16, FP8, INT4', 'BF16, FP8', 'BF16, FP8, INT8', 'FP8, INT4', 'BF16'],
  fp8: ['да', 'нет'],
  nvlink: ['да', 'нет'],
  form: ['SXM', 'PCIe', 'OAM', 'MetaX'],
  type: ['сборка', 'пресет'],
};

// Подписи «все» для фильтров: сразу видно, по какому полю фильтр
const ALL_LABELS = {
  form: 'Любой форм-фактор',
  fp8: 'FP8: любая поддержка',
  nvlink: 'NVLink: не важно',
  type: 'Сборки и пресеты',
  gpu: 'Любой GPU',
  precisions: 'Любая точность',
};

// Иконка у пункта фильтра: логотип вендора для GPU, форм-фактор, да / нет, тип записи
const FORM_ICONS = {
  SXM: 'solar:cpu-bolt-linear',
  PCIe: 'solar:sd-card-linear',
  OAM: 'solar:cpu-bolt-linear',
};

function FilterIcon({ field, label, allLabel }) {
  const box = 'size-5 inline-grid place-items-center shrink-0';
  if (!label || label === allLabel) {
    return (
      <span className={box}>
        <Icon icon="solar:filter-linear" className="text-base text-slate-400" />
      </span>
    );
  }
  if (field === 'gpu' || (field === 'form' && /metax|mx/i.test(label))) {
    return <GpuVendorLogo vendorOrName={label} size={20} />;
  }
  if (/: да$/.test(label) || label === 'да') {
    return (
      <span className={box}>
        <Icon icon="solar:check-circle-linear" className="text-base text-emerald-600" />
      </span>
    );
  }
  if (/: (нет|нет данных)$/.test(label) || label === 'нет') {
    return (
      <span className={box}>
        <Icon icon="solar:close-circle-linear" className="text-base text-slate-400" />
      </span>
    );
  }
  const icon =
    field === 'form'
      ? FORM_ICONS[label] || 'solar:cpu-linear'
      : field === 'type'
        ? label === 'пресет'
          ? 'solar:bookmark-linear'
          : 'solar:server-square-linear'
        : field === 'precisions'
          ? 'solar:hashtag-square-linear'
          : 'solar:widget-linear';
  return (
    <span className={box}>
      <Icon icon={icon} className="text-base text-sky-600" />
    </span>
  );
}

function ColumnFilter({ title, rows, field, value, onChange }) {
  const values = [
    ...new Set(rows.flatMap((r) => String(r[field] ?? 'нет данных').split(', '))),
  ].sort();
  const allLabel = ALL_LABELS[field] || `${title}: все`;
  // Голые «да» / «нет» без названия поля непонятны — добавляем его
  const fmt = (v) => (['да', 'нет', 'нет данных'].includes(v) ? `${title}: ${v}` : v);
  return (
    <div className="w-60">
      <Choice
        id={`col-f-${field}`}
        options={[allLabel, ...values.map(fmt)]}
        value={value === ALL ? allLabel : fmt(value)}
        placeholder={allLabel}
        renderPrefix={(v) => <FilterIcon field={field} label={v} allLabel={allLabel} />}
        onChange={(v) => onChange(v === allLabel ? ALL : (values.find((x) => fmt(x) === v) ?? ALL))}
      />
    </div>
  );
}

// Модальное окно продления срока актуальности данных (> 90 дней): 7 дней, 15 дней или свой срок (без «Доверять» и без API для прайсов)
function StaleDataDialog({ record, onClose, onConfirm }) {
  const [choice, setChoice] = useState('7'); // '7' | '15' | 'custom'
  const [customDays, setCustomDays] = useState(30);

  if (!record) return null;

  const age = daysOld(record.source);

  const handleApply = () => {
    const days = choice === '7' ? 7 : choice === '15' ? 15 : Math.max(1, Number(customDays) || 30);
    onConfirm(record.name, days);
    onClose();
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        onOpenAutoFocus={(e) => e.preventDefault()}
        className="sm:max-w-[500px] rounded-2xl p-6 gap-4"
      >
        <DialogHeader className="gap-1">
          <DialogTitle className="text-lg font-bold">
            Продлить актуальность · {record.name}
          </DialogTitle>
          <p className="text-xs text-muted-foreground">
            Источник «{record.source}» ({age} дн. назад, порог проверки — 90 дн.)
          </p>
        </DialogHeader>

        <div className="flex flex-col gap-2">
          {[
            ['7', 'Продлить срок на 7 дней'],
            ['15', 'Продлить срок на 15 дней'],
            ['custom', 'Свой срок продления'],
          ].map(([id, title]) => (
            <button
              key={id}
              type="button"
              onClick={() => setChoice(id)}
              className={`flex items-center justify-between rounded-xl border px-4 py-3 text-sm font-medium text-left transition-colors ${
                choice === id
                  ? 'border-foreground bg-background text-foreground font-semibold'
                  : 'border-border bg-background text-foreground hover:border-foreground/40'
              }`}
            >
              <span>{title}</span>
              {choice === id && (
                <Icon icon="solar:check-read-linear" className="text-emerald-600 text-sm" />
              )}
            </button>
          ))}
        </div>

        {choice === 'custom' && (
          <div className="flex items-center gap-2 pt-0.5">
            <Input
              type="number"
              min={1}
              max={365}
              value={customDays}
              onChange={(e) => setCustomDays(e.target.value)}
              className="h-9 rounded-lg tabular focus-visible:ring-0 focus-visible:border-foreground"
            />
            <span className="text-sm text-muted-foreground shrink-0">дней</span>
          </div>
        )}

        <DialogFooter className="pt-1">
          <Button variant="outline" className="rounded-lg" onClick={onClose}>
            Отмена
          </Button>
          <Button className="rounded-lg" onClick={handleApply}>
            Продлить
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function RecordDialog({ schema, row, catalogData, canDelete, onClose, onSave, onDelete }) {
  const [confirm, setConfirm] = useState(false);
  const editableCols = schema.columns.filter(([key]) => key !== 'capabilities' && key !== 'tested');
  const requiredSet = new Set(schema.required || ['name']);

  const [formState, setFormState] = useState(() =>
    Object.fromEntries(
      editableCols.map(([key]) => [key, row?.[key] ?? ENUM_FIELD_OPTIONS[key]?.[0] ?? ''])
    )
  );

  const setField = (k, val) => setFormState((prev) => ({ ...prev, [k]: val }));

  const getDropdownOptions = (key) => {
    if (schema.id === 'builds' && key === 'gpu') {
      const selPlat = catalogData.platforms.find((p) => p.name === formState.platform);
      return [...catalogData.gpus]
        .map((g) => {
          const mismatch = Boolean(selPlat?.form && g.form && selPlat.form !== g.form);
          return {
            value: g.name,
            note: mismatch ? `${g.form} (не под ${selPlat.form})` : `${g.memory} ГБ · ${g.form}`,
            disabled: mismatch,
          };
        })
        .sort((a, b) => Number(a.disabled) - Number(b.disabled));
    }
    if (schema.id === 'builds' && key === 'platform') {
      const selGpu = catalogData.gpus.find((g) => g.name === formState.gpu);
      return [...catalogData.platforms]
        .map((p) => {
          const mismatch = Boolean(selGpu?.form && p.form && selGpu.form !== p.form);
          return {
            value: p.name,
            note: mismatch ? `${p.form} (не под ${selGpu.form})` : p.form,
            disabled: mismatch,
          };
        })
        .sort((a, b) => Number(a.disabled) - Number(b.disabled));
    }
    return ENUM_FIELD_OPTIONS[key] || null;
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        onOpenAutoFocus={(e) => e.preventDefault()}
        className="sm:max-w-[640px] rounded-2xl p-6 gap-4"
      >
        <DialogHeader>
          <DialogTitle>{row ? row.name : `Новая запись · ${schema.title}`}</DialogTitle>
        </DialogHeader>
        <form
          id="catalog-record-form"
          className="grid grid-cols-2 gap-3.5"
          onSubmit={(e) => {
            e.preventDefault();
            onSave(formState);
          }}
        >
          {editableCols.map(([key, title]) => {
            const isReq = requiredSet.has(key);
            const dropdownOpts = getDropdownOptions(key);

            if (dropdownOpts) {
              return (
                <Choice
                  key={key}
                  id={`f-${key}`}
                  label={title}
                  required={isReq}
                  iconKind={key === 'gpu' ? 'gpu' : key === 'platform' ? 'platform' : undefined}
                  options={dropdownOpts}
                  value={String(formState[key] || dropdownOpts[0]?.value || dropdownOpts[0])}
                  onChange={(v) => setField(key, v)}
                  className={key === 'name' || key === 'precisions' ? 'col-span-2' : ''}
                />
              );
            }

            return (
              <Field key={key} className={key === 'name' ? 'col-span-2' : ''}>
                <FieldLabel htmlFor={`f-${key}`}>
                  {title}
                  {isReq && <span className="text-rose-600 ml-0.5">*</span>}
                </FieldLabel>
                <Input
                  id={`f-${key}`}
                  name={key}
                  spellCheck={false}
                  value={formState[key]}
                  onChange={(e) => setField(key, e.target.value)}
                  placeholder={isReq ? '' : 'необязательно'}
                  required={isReq}
                  className="rounded-lg focus-visible:ring-0 focus-visible:border-foreground"
                />
              </Field>
            );
          })}
        </form>
        <DialogFooter className="sm:justify-between">
          {row && canDelete ? (
            confirm ? (
              <span className="flex items-center gap-2 text-sm">
                Удалить?
                <Button variant="destructive" size="sm" onClick={onDelete}>
                  Да
                </Button>
                <Button variant="outline" size="sm" onClick={() => setConfirm(false)}>
                  Нет
                </Button>
              </span>
            ) : (
              <Button variant="ghost" onClick={() => setConfirm(true)}>
                <Icon icon="solar:trash-bin-trash-linear" />
                Удалить
              </Button>
            )
          ) : (
            <span />
          )}
          <Button type="submit" form="catalog-record-form" className="rounded-lg">
            Сохранить
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// Ссылка #/catalog/<вкладка>~<поиск> открывает вкладку с подставленным поиском (из быстрого поиска, профиля)
function parseParam(param) {
  const [tab, q = ''] = String(param || '').split('~');
  const tabs = ['models', 'gpus', 'platforms', 'builds'];
  let text;
  try {
    text = decodeURIComponent(q);
  } catch {
    text = q;
  }
  return { tab: tabs.includes(tab) ? tab : 'gpus', query: text };
}

export default function CatalogScreen({ param }) {
  const {
    catalogData,
    setCatalogData,
    can,
    snoozedPrices,
    snoozePrice,
    setTestsGpuPreFilter,
    pushNotification,
    logAction,
  } = useMockup();

  const [active, setActive] = useState(() => parseParam(param).tab);
  const [query, setQuery] = useState(() => parseParam(param).query);
  const [pickedFilters, setPickedFilters] = useState({});
  const [onlyTestedGpus, setOnlyTestedGpus] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(6);

  const [editing, setEditing] = useState(null);
  const [apiOpen, setApiOpen] = useState(false);
  const [inspectingGpu, setInspectingGpu] = useState(null);
  const [staleRecord, setStaleRecord] = useState(null);

  const canCreate = can('catalog.create');
  const canEdit = can('catalog.edit');
  const canDelete = can('catalog.delete');
  const canImport = can('catalog.import');

  const schema = catalogSchemas[active];
  const allRows = catalogData[active] || [];

  const filteredRows = allRows.filter((r) => {
    const q = query.trim().toLowerCase();
    const matchesSearch =
      !q ||
      Object.values(r).some((val) =>
        String(val ?? '')
          .toLowerCase()
          .includes(q)
      );
    if (!matchesSearch) return false;

    if (active === 'gpus' && onlyTestedGpus) {
      if (!r.tested || r.tested === 'none') return false;
    }

    return (schema.filters || []).every((f) => {
      const chosen = pickedFilters[`${active}:${f}`];
      if (!chosen || chosen === ALL) return true;
      return String(r[f] ?? 'нет данных')
        .split(', ')
        .includes(chosen);
    });
  });

  const safePage = Math.min(page, Math.max(1, Math.ceil(filteredRows.length / pageSize)));
  const pagedRows = filteredRows.slice((safePage - 1) * pageSize, safePage * pageSize);

  const saveRecord = (data) => {
    setCatalogData((prev) => ({
      ...prev,
      [active]: editing.row
        ? prev[active].map((r) => (r === editing.row ? { ...r, ...data } : r))
        : [{ ...data, tested: active === 'gpus' ? 'none' : undefined }, ...prev[active]],
    }));
    logAction(
      'Каталог',
      editing.row ? 'Изменил запись' : 'Добавил запись',
      `${schema.title} · ${data.name}`
    );
    pushNotification({
      title: editing.row ? 'Запись обновлена' : 'Добавлена запись',
      body: `${data.name} (${schema.title})`,
      kind: 'success',
    });
    setEditing(null);
  };

  const deleteRecord = () => {
    const targetName = editing.row?.name;
    setCatalogData((prev) => ({
      ...prev,
      [active]: prev[active].filter((r) => r !== editing.row),
    }));
    logAction('Каталог', 'Удалил запись', `${schema.title} · ${targetName}`);
    pushNotification({
      title: 'Запись удалена',
      body: targetName,
      kind: 'info',
    });
    setEditing(null);
  };

  const openGpuTests = (gpuName) => {
    setTestsGpuPreFilter(gpuName);
    go('tests');
  };

  return (
    <div className="mockup-fade-up flex flex-col gap-4">
      <Tabs
        value={active}
        onValueChange={(v) => {
          setActive(v);
          setPage(1);
        }}
        className="flex flex-col gap-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <TabsList>
            {Object.values(catalogSchemas).map((t) => (
              <TabsTrigger key={t.id} value={t.id}>
                {t.title}
                <span className="ml-1 text-xs text-muted-foreground tabular">
                  {catalogData[t.id]?.length ?? 0}
                </span>
              </TabsTrigger>
            ))}
          </TabsList>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-56">
              <Icon
                icon="solar:magnifer-linear"
                className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                placeholder="Поиск по каталогу…"
                aria-label="Поиск по каталогу"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setPage(1);
                }}
                className="pl-9 pr-8 h-9 text-sm rounded-lg focus-visible:ring-0 focus-visible:border-foreground"
              />
              {query && (
                <button
                  type="button"
                  aria-label="Очистить поиск"
                  onClick={() => {
                    setQuery('');
                    setPage(1);
                  }}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  <Icon icon="solar:close-circle-linear" />
                </button>
              )}
            </div>

            {canImport ? (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-9 rounded-lg"
                  onClick={() => setApiOpen(true)}
                >
                  <Icon icon="solar:refresh-linear" />
                  Импорт по API
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-9 rounded-lg"
                  onClick={() =>
                    pushNotification({
                      title: `Импорт ${active}.csv выполнен`,
                      body: `Проверено ${allRows.length + 2} строк`,
                      kind: 'success',
                    })
                  }
                >
                  <Icon icon="solar:upload-linear" />
                  CSV
                </Button>
              </>
            ) : (
              <span className="inline-flex items-center gap-1 text-xs text-muted-foreground px-2">
                Чтение <Hint>Добавление, правка и импорт доступны роли Admin</Hint>
              </span>
            )}

            {canCreate && (
              <Button
                size="sm"
                className="h-9 rounded-lg"
                onClick={() => setEditing({ row: null })}
              >
                <Icon icon="solar:add-circle-linear" />
                Добавить
              </Button>
            )}
          </div>
        </div>

        {/* Строка фильтров */}
        <div className="flex flex-wrap items-center gap-2">
          {(schema.filters || []).map((f) => {
            const colTitle = schema.columns.find(([k]) => k === f)?.[1]?.split(',')[0] || f;
            return (
              <ColumnFilter
                key={`${active}-${f}`}
                title={colTitle}
                rows={allRows}
                field={f}
                value={pickedFilters[`${active}:${f}`] ?? ALL}
                onChange={(val) => {
                  setPickedFilters((prev) => ({ ...prev, [`${active}:${f}`]: val }));
                  setPage(1);
                }}
              />
            );
          })}

          {active === 'gpus' && (
            <span className="inline-flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setOnlyTestedGpus((v) => !v);
                  setPage(1);
                }}
                className={`h-10 px-3 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
                  onlyTestedGpus
                    ? 'border-foreground bg-background text-foreground font-semibold'
                    : 'border-border bg-background text-muted-foreground hover:text-foreground hover:border-foreground/40'
                }`}
              >
                <Icon
                  icon="solar:check-circle-bold"
                  className={`text-sm ${onlyTestedGpus ? 'text-emerald-600' : 'text-slate-400'}`}
                />
                Только проверенные тестом
              </button>
              <Hint>GPU, для которых в «Тестах скорости» есть хотя бы один замер.</Hint>
            </span>
          )}
        </div>

        <TabsContent value={active} className="mt-0 flex flex-col gap-2">
          <div className="border border-border rounded-2xl overflow-x-auto bg-background">
            <Table>
              <TableHeader>
                <TableRow className="bg-slate-50 hover:bg-slate-50 border-b border-border">
                  {schema.columns.map(([key, title, kind]) => (
                    <TableHead
                      key={key}
                      className={`${head} ${kind === 'num' ? 'text-right' : ''}`}
                    >
                      {title}
                    </TableHead>
                  ))}
                  <TableHead className="px-3 text-right text-xs font-semibold text-muted-foreground">
                    {active === 'gpus' || canEdit ? 'Действия' : ''}
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pagedRows.length === 0 && (
                  <TableRow>
                    <TableCell
                      colSpan={schema.columns.length + 1}
                      className="py-10 text-center text-muted-foreground"
                    >
                      Ничего не найдено
                    </TableCell>
                  </TableRow>
                )}

                {pagedRows.map((r) => {
                  const gpuSummary =
                    active === 'gpus' ? summarizeGpuCapabilities(r, catalogData.models) : null;
                  const isStalePrice = daysOld(r.source) > 90 && !snoozedPrices.includes(r.name);

                  return (
                    <TableRow key={r.name} className="hover:bg-slate-50/60">
                      {schema.columns.map(([key, , kind]) => {
                        // Название: звёздочка «в избранное», логотип и имя — одинаково на всех вкладках
                        if (key === 'name') {
                          return (
                            <TableCell key={key} className="px-3 py-3">
                              <div className="flex items-center gap-1.5">
                                <FavoriteStar kind={active} id={r.name} label={r.name} />
                                {active === 'models' && <ModelLogo name={r.name} size={28} />}
                                {active === 'gpus' && (
                                  <GpuVendorLogo
                                    vendorOrName={`${r.vendor || ''} ${r.name}`}
                                    size={28}
                                  />
                                )}
                                <span className="font-semibold ml-1">{r.name}</span>
                              </div>
                            </TableCell>
                          );
                        }

                        // Лаконичный статус тестов: «есть» (ссылка с фильтром по этой GPU) или серым «нет»
                        if (key === 'tested' && active === 'gpus') {
                          const hasTests = r.tested === 'verified' || r.tested === 'sim';
                          return (
                            <TableCell key={key} className="px-3 py-3 whitespace-nowrap">
                              {hasTests ? (
                                <button
                                  type="button"
                                  onClick={() => openGpuTests(r.name)}
                                  className="text-sm font-semibold text-emerald-700 hover:underline underline-offset-4 cursor-pointer"
                                >
                                  есть
                                </button>
                              ) : (
                                <span className="text-sm text-slate-400">нет</span>
                              )}
                            </TableCell>
                          );
                        }

                        if (key === 'capabilities' && active === 'gpus' && gpuSummary) {
                          const topHighlight = gpuSummary.highlights[0];
                          return (
                            <TableCell key={key} className="px-3 py-3 whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => setInspectingGpu(r)}
                                className="inline-flex items-center gap-1.5 text-left group cursor-pointer"
                              >
                                {topHighlight && (
                                  <span className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background group-hover:border-foreground/50 px-2 py-0.5 text-xs font-medium transition-colors">
                                    <ModelLogo name={topHighlight.model} size={14} />
                                    <span>{topHighlight.shortName}</span>
                                    <b className="text-foreground tabular">{topHighlight.tp}×</b>
                                  </span>
                                )}
                                {gpuSummary.runnableCount > 1 && (
                                  <span className="text-xs text-muted-foreground group-hover:text-foreground tabular">
                                    ещё {gpuSummary.runnableCount - 1}
                                  </span>
                                )}
                              </button>
                            </TableCell>
                          );
                        }

                        return (
                          <TableCell
                            key={key}
                            className={`px-3 py-3 ${kind === 'num' ? 'text-right tabular' : ''} ${
                              key === 'name' ? 'font-semibold' : ''
                            } ${key === 'source' ? 'text-muted-foreground text-xs whitespace-nowrap' : ''}`}
                          >
                            {key === 'source' ? (
                              <div className="inline-flex items-center gap-2 align-middle">
                                <span>{r[key] ?? '—'}</span>
                                {isStalePrice && (
                                  <button
                                    type="button"
                                    onClick={() => setStaleRecord(r)}
                                    className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2 py-0.5 text-[11px] font-medium text-rose-700 hover:bg-rose-100/70 transition-colors cursor-pointer"
                                  >
                                    <Icon
                                      icon="solar:history-linear"
                                      className="text-xs shrink-0"
                                    />
                                    <span>&gt; 90 дн.</span>
                                  </button>
                                )}
                              </div>
                            ) : (
                              (r[key] ?? <span className="text-muted-foreground">—</span>)
                            )}
                          </TableCell>
                        );
                      })}

                      <TableCell className="px-3 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          {canEdit && (
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              className="size-8 rounded-lg"
                              aria-label={`Изменить ${r.name}`}
                              onClick={() => setEditing({ row: r })}
                            >
                              <Icon icon="solar:pen-linear" />
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>

          <PaginationBar
            page={safePage}
            pageSize={pageSize}
            total={filteredRows.length}
            onPageChange={setPage}
            onPageSizeChange={setPageSize}
            pageSizes={[6, 10, 20]}
          />
        </TabsContent>
      </Tabs>

      {editing && (
        <RecordDialog
          schema={schema}
          row={editing.row}
          catalogData={catalogData}
          canDelete={canDelete}
          onClose={() => setEditing(null)}
          onSave={saveRecord}
          onDelete={deleteRecord}
        />
      )}

      <StaleDataDialog
        record={staleRecord}
        onClose={() => setStaleRecord(null)}
        onConfirm={snoozePrice}
      />

      {apiOpen && (
        <CatalogApiDialog
          onClose={() => setApiOpen(false)}
          onSwitchTab={(cat) => {
            setActive(cat);
            setPage(1);
          }}
        />
      )}

      {inspectingGpu && (
        <GpuCapabilitiesSheet gpu={inspectingGpu} onClose={() => setInspectingGpu(null)} />
      )}
    </div>
  );
}
